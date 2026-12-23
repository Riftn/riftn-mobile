/**
 * Who is typing in a group or community chat (Requests 627a12c9).
 *
 * Group chats showed nobody typing. Each open chat now shares one realtime
 * broadcast channel per room: the composer says "typing" at most every few
 * seconds while you type and "stop" when you send or clear the box, and
 * everyone else shows "Araf is typing…" under the chat's name. Nothing is
 * stored. A typer nobody hears from for a few seconds drops off by itself.
 * Public Chat never uses this (too many people at once).
 */

import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from '../services/supabase';

/** A typer we have not heard from in this long is gone. */
export const TYPING_TTL_MS = 6000;
/** Say "typing" again at most this often while the person keeps typing. */
export const TYPING_RESEND_MS = 3000;

export interface TypingEvent {
  address: string;
  name: string;
  typing: boolean;
}

/** Names of whoever is typing, oldest first, without me. */
export function liveTypers(
  typers: Map<string, { name: string; at: number }>,
  me: string | null | undefined,
  now = Date.now(),
): string[] {
  const mine = (me || '').toLowerCase();
  return [...typers.entries()]
    .filter(([address, v]) => address !== mine && now - v.at < TYPING_TTL_MS)
    .sort((a, b) => a[1].at - b[1].at)
    .map(([, v]) => v.name);
}

type Translate = (key: string, opts: Record<string, unknown>) => string;

/** "Araf is typing…", "Araf and Mo are typing…", "Araf and 2 others are typing…". */
export function typingLine(names: string[], t: Translate): string | null {
  if (!names.length) return null;
  if (names.length === 1) return t('chat.groupTyping.one', { defaultValue: '{{name}} is typing…', name: names[0] });
  if (names.length === 2) {
    return t('chat.groupTyping.two', { defaultValue: '{{first}} and {{second}} are typing…', first: names[0], second: names[1] });
  }
  return t('chat.groupTyping.many', {
    defaultValue: '{{name}} and {{others}} others are typing…',
    name: names[0],
    others: String(names.length - 1),
  });
}

// ── Live rooms (one channel per open chat, shared by every reader) ──────────


interface Room {
  channel: RealtimeChannel;
  typers: Map<string, { name: string; at: number }>;
  listeners: Set<() => void>;
  refs: number;
  sweep: ReturnType<typeof setInterval> | null;
  snapshot: string[];
  me: string | null;
}

const rooms = new Map<string, Room>();
const EMPTY: string[] = [];

function refresh(room: Room) {
  const next = liveTypers(room.typers, room.me);
  const same = next.length === room.snapshot.length && next.every((n, i) => n === room.snapshot[i]);
  if (!same) {
    room.snapshot = next.length ? next : EMPTY;
    room.listeners.forEach((l) => l());
  }
  if (!room.typers.size && room.sweep) {
    clearInterval(room.sweep);
    room.sweep = null;
  }
}

function openRoom(roomId: string): Room {
  const existing = rooms.get(roomId);
  if (existing) {
    existing.refs += 1;
    return existing;
  }
  const channel = supabase.channel(`room-typing-${roomId}`, { config: { broadcast: { self: false } } });
  const room: Room = { channel, typers: new Map(), listeners: new Set(), refs: 1, sweep: null, snapshot: EMPTY, me: null };
  channel
    .on('broadcast', { event: 'typing' }, ({ payload }) => {
      const e = payload as Partial<TypingEvent> | undefined;
      const address = typeof e?.address === 'string' ? e.address.toLowerCase() : '';
      if (!address) return;
      if (e?.typing) {
        room.typers.set(address, { name: String(e.name || '').slice(0, 40) || address.slice(0, 6), at: Date.now() });
        if (!room.sweep) room.sweep = setInterval(() => {
          const now = Date.now();
          room.typers.forEach((v, k) => { if (now - v.at >= TYPING_TTL_MS) room.typers.delete(k); });
          refresh(room);
        }, 1000);
      } else {
        room.typers.delete(address);
      }
      refresh(room);
    })
    .subscribe();
  rooms.set(roomId, room);
  return room;
}

function closeRoom(roomId: string) {
  const room = rooms.get(roomId);
  if (!room) return;
  room.refs -= 1;
  if (room.refs > 0) return;
  if (room.sweep) clearInterval(room.sweep);
  rooms.delete(roomId);
  void supabase.removeChannel(room.channel);
}

/** Names typing in this room right now (not me). */
export function useRoomTypers(roomId: string | null | undefined, me: string | null | undefined): string[] {
  useEffect(() => {
    if (!roomId) return;
    openRoom(roomId);
    return () => closeRoom(roomId);
  }, [roomId]);
  const room = roomId ? rooms.get(roomId) : undefined;
  if (room) room.me = me ? me.toLowerCase() : null;
  return useSyncExternalStore(
    (onChange) => {
      const r = roomId ? rooms.get(roomId) : undefined;
      if (!r) return () => undefined;
      r.listeners.add(onChange);
      return () => { r.listeners.delete(onChange); };
    },
    () => (roomId ? rooms.get(roomId)?.snapshot ?? EMPTY : EMPTY),
    () => EMPTY,
  );
}

/**
 * The composer's side: call `typing(text)` on every change and `stop()` on
 * send. Says "typing" at most every few seconds, and "stop" once the box is
 * empty or the chat closes.
 */
export function useAnnounceTyping(roomId: string | null | undefined, me: { address: string; name: string } | null) {
  const lastSent = useRef(0);
  const meRef = useRef(me);
  meRef.current = me;

  useEffect(() => {
    if (!roomId) return;
    openRoom(roomId);
    return () => {
      const who = meRef.current;
      const room = rooms.get(roomId);
      if (who && room && lastSent.current) {
        void room.channel.send({ type: 'broadcast', event: 'typing', payload: { address: who.address, name: who.name, typing: false } });
      }
      lastSent.current = 0;
      closeRoom(roomId);
    };
  }, [roomId]);

  const send = (typing: boolean) => {
    const who = meRef.current;
    const room = roomId ? rooms.get(roomId) : undefined;
    if (!who || !room) return;
    void room.channel.send({ type: 'broadcast', event: 'typing', payload: { address: who.address, name: who.name, typing } });
  };

  return {
    typing(text: string) {
      if (!text.trim()) {
        if (lastSent.current) { lastSent.current = 0; send(false); }
        return;
      }
      if (Date.now() - lastSent.current < TYPING_RESEND_MS) return;
      lastSent.current = Date.now();
      send(true);
    },
    stop() {
      if (!lastSent.current) return;
      lastSent.current = 0;
      send(false);
    },
  };
}
