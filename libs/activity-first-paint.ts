/**
 * How Home's activity row first appears.
 *
 * The row is put together from many lists (lives, stages, lobbies, Stories,
 * mints, events, TV) and each used to add its tiles the moment it
 * answered, so every tile moved several times while Home loaded. Now the row
 * waits for all of them and appears once. A return visit starts from the row
 * that was there last time, and changes once. Same rules as the website.
 */
import { useEffect, useReducer, useRef, useState } from "react";
import { AppState } from "react-native";
import { storage } from "./storage";
import type { LiveNowItem } from "../components/Home/LiveNowBar";
import type { Extra } from "../components/Stories/activity";
import type { GameLobby } from "../hooks/useGameLobbies";
import type { SquareNow } from "../hooks/useSquareNow";
import type { getStoryShelf } from "../services/stories.service";
import type { ShelfTv } from "./shelf-tv";

export type ShelfData = Awaited<ReturnType<typeof getStoryShelf>> & { askedHosts?: string };

/** Everything the row is drawn from. */
export interface ActivityRow {
  live: LiveNowItem[];
  rooms: GameLobby[];
  extras: Extra[];
  tv: ShelfTv | null;
  /** Missing from a row kept by an older version. */
  square?: SquareNow | null;
  storiesEnabled: boolean;
  data?: ShelfData;
}

const ROW_KEY = "activity-row";
const LOOK_KEY = "activity-row-look";
/** Older than this, too much has changed to show it again: empty seats instead. */
const FRESH_MS = 30 * 60_000;
/** A list that has not answered by now joins later, all late ones in one go. */
export const LATE_MS = 4000;
export const GIVE_UP_MS = 12_000;

/** Whose row it is, so an account switch never shows the other person's. */
export const rowOwner = (wallet: string, mature: boolean) => `${wallet.toLowerCase()}|${mature ? 1 : 0}`;

export function saveActivityRow(owner: string, row: ActivityRow, now = Date.now()) {
  try { storage.set(ROW_KEY, JSON.stringify({ owner, at: now, row })); } catch { /* the next launch waits for the lists */ }
}

export function savedActivityRow(owner: string, now = Date.now()): ActivityRow | null {
  try {
    const saved = JSON.parse(storage.getString(ROW_KEY) ?? "null");
    const row = saved?.row;
    if (saved?.owner !== owner || !(now - saved.at < FRESH_MS) || ![row?.live, row?.rooms, row?.extras].every(Array.isArray)) return null;
    return row;
  } catch {
    return null;
  }
}

/** Faces or full pills, and how many, so the empty seats match what lands in them. */
export interface RowLook { faces: boolean; count: number; /** Your story leads the row, with the + on it. */ own: boolean }

export function rememberRowLook({ faces, count, own }: RowLook) {
  try { storage.set(LOOK_KEY, `${faces ? "faces" : "pills"}:${count}:${own ? 1 : 0}`); } catch { /* the usual look is assumed */ }
}

export function expectedRowLook(): RowLook {
  let saved = "";
  try { saved = storage.getString(LOOK_KEY) ?? ""; } catch { /* the usual look is assumed */ }
  const [look, count, own] = saved.split(":");
  const faces = look !== "pills";
  return { faces, own: faces && own === "1", count: Math.min(Math.max(Number(count) || (faces ? 7 : 4), 1), faces ? 16 : 6) };
}

/** Live TV is always there, so on its own it says nothing about the rest. */
const anythingIn = (row: ActivityRow) =>
  row.live.length + row.rooms.length + row.extras.length + (row.data?.shelf.length ?? 0) > 0;

/**
 * The row to draw: null while there is nothing to show yet, then the saved row
 * or what has answered in time, and from the first complete answer on, `now`.
 */
export function useSteadyRow(now: ActivityRow, ready: boolean, owner: string, saved: ActivityRow | null): ActivityRow | null {
  const seat = useRef<{ owner: string; open: boolean; held: ActivityRow | null } | null>(null);
  if (seat.current?.owner !== owner) {
    // Signing in or out: the row stays up, minus a day that was someone else's.
    const before = seat.current?.open ? now : seat.current?.held;
    seat.current = { owner, open: false, held: saved ?? (before ? { ...before, data: before.data && { ...before.data, shelf: before.data.shelf.filter((entry) => !entry.own) } } : null) };
  }
  const [waited, setWaited] = useState({ owner, step: 0 });
  useEffect(() => {
    const timers = [LATE_MS, GIVE_UP_MS].map((ms, i) => setTimeout(() => {
      // Nothing left to wait for once the row is open, so no redraw either.
      if (!seat.current?.open) setWaited({ owner, step: i + 1 });
    }, ms));
    return () => timers.forEach(clearTimeout);
  }, [owner]);
  const step = waited.owner === owner ? waited.step : 0;
  const current = seat.current;
  if (!current.open) {
    if (ready || step === 2) current.open = true;
    else if (!current.held && step === 1 && anythingIn(now)) current.held = now;
  }
  return current.open ? now : current.held;
}

/**
 * Faces or pills, settled when the row appears. One tile more or less used to
 * turn the whole row from the one into the other while someone looked at it,
 * which moved every tile and the feed below. The count decides again while the
 * app is in the background, and for another account.
 */
export function useSteadyLook(owner: string): (faces: boolean) => boolean {
  const held = useRef<{ owner: string; faces: boolean } | null>(null);
  const [, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const sub = AppState.addEventListener("change", state => {
      if (state !== "background") return;
      held.current = null;
      redraw();
    });
    return () => sub.remove();
  }, []);
  return faces => {
    if (held.current?.owner !== owner) held.current = { owner, faces };
    return held.current.faces;
  };
}
