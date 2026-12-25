/**
 * Listening on Riftn
 * ==================
 * While someone plays a song post, a music video post or a radio station on
 * Riftn, their profile shows a "Listening on Riftn" card (cover, title,
 * artist, live progress bar, "Listen along"). On by default; Privacy >
 * "Show what I'm listening to" turns it off (`customs.showListening`, same key
 * as web's src/lib/now-playing.ts). The API checks the switch, blocks and
 * private accounts before it hands a card out.
 *
 * This is the reporting half. Players tell it when a track starts, pauses,
 * resumes, jumps or stops; it sends that to the API, plus a heartbeat every
 * minute while playing, so a card goes away by itself once the app is closed.
 * Only one thing plays at a time, so there is one current entry: a new start
 * replaces it, and a stop from anyone but its owner is ignored.
 *
 * @module libs/now-playing
 */
import { useQuery } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

import { apiClient } from "./api.client";
import { getAuthToken } from "./auth.utils";

export const SHOW_LISTENING_CUSTOMS_KEY = "showListening";

export type ListenKind = "song" | "video" | "radio";

export interface ListenItem {
  kind: ListenKind;
  /** Post tokenId (song/video) or radio-browser station uuid. */
  id: string;
  title?: string;
  artist?: string;
  artwork?: string | null;
}

export interface NowPlayingCard {
  kind: ListenKind;
  id: string;
  title: string;
  artist: string;
  artistAddress?: string;
  /** Post: stored image path. Radio: full URL. */
  artwork?: string;
  audioUrl?: string;
  position: number;
  duration: number;
  paused: boolean;
  at: string;
}

export const HEARTBEAT_MS = 60_000;
const SEEK_JUMP_S = 4;
const SEND_DELAY_MS = 600;

export function getShowListening(customs: Record<string, unknown> | null | undefined): boolean {
  const v = customs?.[SHOW_LISTENING_CUSTOMS_KEY];
  return !(v === "off" || v === false);
}

interface Current {
  owner: string;
  item: ListenItem;
  paused: boolean;
  pos: number;
  posAt: number;
  duration: number;
}

export interface LocalListening extends ListenItem {
  position: number;
  duration: number;
  paused: boolean;
  /** When `position` was read (ms). */
  at: number;
}

let current: Current | null = null;
let snapshot: LocalListening | null = null;
let sent: { key: string; paused: boolean } | null = null;
let sendTimer: ReturnType<typeof setTimeout> | null = null;
let heartbeat: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

const keyOf = (item: ListenItem) => `${item.kind}:${item.id}`;
const finite = (n: unknown) => (typeof n === "number" && Number.isFinite(n) && n > 0 ? n : 0);
const playheadNow = (c: Current, now = Date.now()) => (c.paused ? c.pos : c.pos + (now - c.posAt) / 1000);

function notify() {
  const c = current;
  snapshot = c ? { ...c.item, position: playheadNow(c), duration: c.duration, paused: c.paused, at: Date.now() } : null;
  for (const fn of listeners) fn();
}

function body(c: Current | null) {
  if (!c) return { stop: true };
  return {
    kind: c.item.kind,
    id: c.item.id,
    position: Math.round(playheadNow(c)),
    duration: Math.round(c.duration),
    paused: c.paused,
    ...(c.item.kind === "radio" ? { title: c.item.title, artist: c.item.artist, artwork: c.item.artwork || undefined } : {}),
  };
}

async function sendNow() {
  if (sendTimer) { clearTimeout(sendTimer); sendTimer = null; }
  const c = current;
  if (!c && !sent) return;
  try {
    if (!(await getAuthToken())) return;
    sent = c ? { key: keyOf(c.item), paused: c.paused } : null;
    await apiClient.post("/users/now_playing", body(c), { quiet: true });
  } catch {
    // Best effort: the next change or heartbeat tries again.
  }
}

function scheduleSend() {
  if (sendTimer) clearTimeout(sendTimer);
  sendTimer = setTimeout(() => void sendNow(), SEND_DELAY_MS);
}

function syncHeartbeat() {
  const want = !!current && !current.paused;
  if (want && !heartbeat) heartbeat = setInterval(() => void sendNow(), HEARTBEAT_MS);
  if (!want && heartbeat) { clearInterval(heartbeat); heartbeat = null; }
}

/** A player started (or changed track). Replaces whatever was playing. */
export function listenStart(owner: string, item: ListenItem, opts: { position?: number; duration?: number; paused?: boolean } = {}) {
  const prev = current;
  const same = !!prev && prev.owner === owner && keyOf(prev.item) === keyOf(item);
  if (same && prev && !opts.paused === !prev.paused && prev.item.title === item.title) {
    if (finite(opts.duration)) prev.duration = opts.duration as number;
    return;
  }
  current = {
    owner,
    item,
    paused: !!opts.paused,
    pos: finite(opts.position) || (same && prev ? playheadNow(prev) : 0),
    posAt: Date.now(),
    duration: finite(opts.duration) || (same && prev ? prev.duration : 0),
  };
  syncHeartbeat();
  notify();
  if (!sent || sent.key !== keyOf(item) || sent.paused !== current.paused) scheduleSend();
}

export function listenPlaying(owner: string, playing: boolean) {
  const c = current;
  if (!c || c.owner !== owner || c.paused === !playing) return;
  c.pos = playheadNow(c);
  c.posAt = Date.now();
  c.paused = !playing;
  syncHeartbeat();
  notify();
  scheduleSend();
}

/** The owner's playhead, as often as it likes: only real jumps go out. */
export function listenPosition(owner: string, position: number, duration?: number) {
  const c = current;
  if (!c || c.owner !== owner || !Number.isFinite(position) || position < 0) return;
  const expected = playheadNow(c);
  c.pos = position;
  c.posAt = Date.now();
  if (finite(duration)) c.duration = duration as number;
  if (Math.abs(position - expected) > SEEK_JUMP_S) {
    notify();
    scheduleSend();
  }
}

export function listenStop(owner: string) {
  if (!current || current.owner !== owner) return;
  current = null;
  syncHeartbeat();
  notify();
  scheduleSend();
}

/** The app went to the background with nothing playing, or signed out: drop the card now. */
export function flushListening() {
  void sendNow();
}

export function getLocalListening(): LocalListening | null {
  return snapshot;
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

/** What this phone is playing right now (own profile reads it instantly). */
export function useLocalListening(): LocalListening | null {
  return useSyncExternalStore(subscribe, getLocalListening, getLocalListening);
}

export async function fetchNowPlaying(address: string): Promise<NowPlayingCard | null> {
  const res = await apiClient.get<{ result?: NowPlayingCard | null }>(
    `/users/now_playing/${encodeURIComponent(address.toLowerCase())}`,
    { quiet: true },
  );
  return res?.result ?? null;
}

/** Someone's card; refreshed every 30 s while their profile is open. */
export function useNowPlaying(address: string | null | undefined, enabled = true) {
  return useQuery({
    queryKey: ["now-playing", address?.toLowerCase()],
    queryFn: () => fetchNowPlaying(address as string),
    enabled: enabled && !!address,
    staleTime: 20_000,
    refetchInterval: enabled ? 30_000 : false,
    retry: false,
  });
}

/* ── Bridges for the module-scope players ─────────────────────────────── */

const CORNER_OWNER = "audio-post-popout";
const RADIO_OWNER = "radio";

/** Called by libs/audio-post-playback on every published change. */
export function syncCornerListening(s: {
  tokenId: string | null;
  track: { tokenId: string; title: string; artist: string; artworkUrl?: string } | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
}) {
  if (!s.tokenId || !s.track || !/^\d+$/.test(s.track.tokenId)) {
    listenStop(CORNER_OWNER);
    return;
  }
  listenStart(
    CORNER_OWNER,
    { kind: "song", id: s.track.tokenId, title: s.track.title, artist: s.track.artist, artwork: s.track.artworkUrl || null },
    { position: s.currentTime, duration: s.duration, paused: !s.isPlaying },
  );
  listenPlaying(CORNER_OWNER, s.isPlaying);
  listenPosition(CORNER_OWNER, s.currentTime, s.duration);
}

/** Called by libs/radio-player on every published change. */
export function syncRadioListening(s: { station: { stationuuid?: string; name?: string; country?: string; favicon?: string } | null; isPlaying: boolean; isLoading: boolean }) {
  const st = s.station;
  if (!st?.stationuuid) {
    listenStop(RADIO_OWNER);
    return;
  }
  if (!s.isPlaying && !s.isLoading) {
    // A stream has no pause that keeps a place: stopped is stopped.
    listenStop(RADIO_OWNER);
    return;
  }
  listenStart(RADIO_OWNER, { kind: "radio", id: st.stationuuid, title: st.name, artist: st.country || undefined, artwork: st.favicon || null });
}

/** Test hook. */
export function _resetNowPlayingForTests() {
  current = null;
  snapshot = null;
  sent = null;
  if (sendTimer) clearTimeout(sendTimer);
  sendTimer = null;
  if (heartbeat) clearInterval(heartbeat);
  heartbeat = null;
  listeners.clear();
}
