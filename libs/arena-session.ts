/**
 * The host half of the arcade's online play (native): the Riftoff shooter and
 * Street Slayer co-op.
 *
 * The game is a web page in a WebView and holds no session of its own. This
 * side signs a socket in as the player, takes a seat in a room, and carries the
 * room's messages to the page and the page's back, each through a fixed list of
 * names. The player's token never enters the page. Mirrors the web app's
 * `src/lib/arena/arena-session.ts`.
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import type { WebView } from 'react-native-webview';
import { io, type Socket } from 'socket.io-client';
import env from '../config/env';
import { getAuthToken } from './auth.utils';
import { gameVoice, type VoiceRoster, type VoiceVolumes } from './game-voice';

export type ArenaChoice = { mode: 'quick' } | { mode: 'private'; code?: string };

export interface ArenaRoomInfo {
  code: string;
  private: boolean;
  seed: number;
  players: number;
  max: number;
}

export type ArenaStatus = 'idle' | 'connecting' | 'seated' | 'error';
export type ArenaError = '' | 'full' | 'signin' | 'failed';

export interface ArenaBoardRow {
  rank: number | null;
  username: string | null;
  name: string;
  kills: number;
}

export interface ArenaBoard {
  top: ArenaBoardRow[];
  me: ArenaBoardRow | null;
  online: { players: number; rooms: number; max: number };
}

/**
 * One online game's wiring: the socket it talks to, the names its page and
 * this screen sign their messages with, which messages may pass each way, and
 * the page path that may speak for the player. Mirrors the web app's.
 */
export interface OnlineLink {
  namespace: string;
  gameSource: string;
  hostSource: string;
  path: string;
  toGame: readonly string[];
  toRoom: ReadonlySet<string>;
}

/** Riftoff: free for all, up to 8. */
export const ARENA_LINK: OnlineLink = {
  namespace: '/arena',
  gameSource: 'war-game',
  hostSource: 'war-host',
  path: '/war-game/',
  toGame: ['welcome', 'snap', 'join', 'left', 'fire', 'dmg', 'kill', 'spawn', 'end', 'start', 'closed'],
  toRoom: new Set(['ready', 's', 'fire', 'hit', 'self']),
};

/** Street Slayer: two players walk the street together. */
export const BRAWL_LINK: OnlineLink = {
  namespace: '/brawl',
  gameSource: 'street-slayer',
  hostSource: 'street-slayer-host',
  path: '/street-slayer-game/',
  toGame: ['welcome', 'join', 'left', 'hi', 'in', 's', 'ev', 'closed'],
  toRoom: new Set(['ready', 'hi', 'in', 's', 'ev']),
};

export function onlineLink(kind: 'arena' | 'coop' | undefined): OnlineLink {
  return kind === 'coop' ? BRAWL_LINK : ARENA_LINK;
}

/** Sources this screen posts into a game page, which the page must not echo back. */
export const HOST_SOURCES = [ARENA_LINK.hostSource, BRAWL_LINK.hostSource];

const API_ORIGIN = (env.WEBSOCKET_URL || 'https://api.dehub.io').replace(/\/socket\.io\/?$/i, '').replace(/\/api\/?$/i, '');
const GONE = { reason: 'Leave and rejoin to get back in' };

export function cleanRoomCode(input: unknown): string | null {
  const code = String(input ?? '').trim().toUpperCase();
  return /^[A-Z0-9]{4,8}$/.test(code) ? code : null;
}

export function arenaInviteLink(slug: string, code: string): string {
  return `https://riftn.com/arcade/${slug}?room=${encodeURIComponent(code)}`;
}

export async function fetchArenaBoard(signal?: AbortSignal): Promise<ArenaBoard> {
  const token = await getAuthToken();
  const res = await fetch(`${API_ORIGIN}/api/games/arena/leaderboard`, {
    signal,
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!res.ok) throw new Error(`arena board ${res.status}`);
  return res.json();
}

export function useArenaSession(webRef: RefObject<WebView | null>, choice: ArenaChoice | null, link: OnlineLink = ARENA_LINK) {
  const [room, setRoom] = useState<ArenaRoomInfo | null>(null);
  const [status, setStatus] = useState<ArenaStatus>('idle');
  const [error, setError] = useState<ArenaError>('');
  const mode = choice?.mode ?? null;
  const code = choice?.mode === 'private' ? choice.code ?? '' : '';
  const socketRef = useRef<Socket | null>(null);
  const gameReady = useRef(false);

  useEffect(() => {
    if (!mode) {
      setRoom(null);
      setStatus('idle');
      setError('');
      return;
    }
    let cancelled = false;
    let socket: Socket | null = null;
    let seat: ArenaRoomInfo | null = null;
    gameReady.current = false;
    setStatus('connecting');
    setError('');

    const toGame = (ev: string, data: unknown) => {
      // JSON is a subset of JS once the two line separators it allows raw are
      // escaped, so the payload can be written straight into the call.
      const payload = JSON.stringify({ source: link.hostSource, type: 'net', ev, data })
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
      webRef.current?.injectJavaScript(`window.postMessage(${payload}, '*'); true;`);
    };

    // An unreadable token counts as signed out: the way back in is the same.
    void getAuthToken().catch(() => null).then((token) => {
      if (cancelled) return;
      if (!token) {
        setStatus('error');
        setError('signin');
        return;
      }
      socket = io(`${API_ORIGIN}${link.namespace}`, {
        // Read at every handshake: logins rotate, and a reconnect must not
        // offer the token this socket was built with.
        auth: (cb) => {
          void getAuthToken().catch(() => null).then((fresh) => cb({ token: fresh || token }));
        },
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: 8,
        reconnectionDelay: 1000,
        timeout: 20000,
      });
      socketRef.current = socket;
      socket.on('connect', () => {
        // The line dropped mid-match, which a phone does every time it changes
        // network. The game is standing in a level built for that room, so ask
        // for the same one back rather than a new seat.
        if (seat) socket?.emit('join', { mode: 'rejoin', code: seat.code, seed: seat.seed });
        else socket?.emit('join', { mode, code: code || undefined });
      });
      socket.on('room', (info: ArenaRoomInfo) => {
        if (cancelled) return;
        const back = seat !== null;
        seat = info;
        setRoom((prev) => (prev && prev.code === info.code && prev.seed === info.seed ? prev : info));
        setStatus('seated');
        // The game announced itself to the old connection; repeat it so the
        // room sends the standings again.
        if (back && gameReady.current) socket?.emit('ready');
      });
      socket.on('arena:error', (e: { code?: string }) => {
        if (cancelled) return;
        if (seat) {
          toGame('closed', GONE);
          return;
        }
        setStatus('error');
        setError(e?.code === 'UNAUTHENTICATED' ? 'signin' : e?.code === 'FULL' ? 'full' : 'failed');
      });
      socket.on('connect_error', () => {
        if (cancelled || seat) return;
        setStatus('error');
        setError('failed');
      });
      socket.io.on('reconnect_failed', () => {
        if (seat) toGame('closed', GONE);
      });
      for (const ev of link.toGame) socket.on(ev, (data: unknown) => toGame(ev, data));
      // Voice is this screen's business, not the game's: who is in the room and
      // how loud each of them is for this player (libs/game-voice).
      socket.on('voice', (data: VoiceRoster) => gameVoice.roster(data));
      socket.on('vol', (data: VoiceVolumes) => gameVoice.volumes(data));
    });

    return () => {
      cancelled = true;
      socket?.emit('leave');
      socket?.disconnect();
      socketRef.current = null;
      gameVoice.roster(null);
    };
  }, [mode, code, webRef, link]);

  /** A message the game page posted, already checked to come from the game. */
  const fromGame = useCallback((m: { source?: string; type?: string; ev?: unknown; data?: unknown }) => {
    if (m.source !== link.gameSource || m.type !== 'net' || typeof m.ev !== 'string') return;
    if (!link.toRoom.has(m.ev)) return;
    if (m.ev === 'ready') gameReady.current = true;
    socketRef.current?.emit(m.ev, m.data);
  }, [link]);

  return { room, status, error, fromGame };
}
