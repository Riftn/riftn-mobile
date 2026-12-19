import { StreamActivityType } from "../services/enums/livestream.enum";
import { LIVE_REACTION_EMOJI, liveReactionType } from "./live-reaction-flow";

type Row = { rowKey?: string; status: string; address?: string; createdAt?: number; meta?: Record<string, any> };
type ReactionRow = {
  rowKey: string; status: StreamActivityType.REACTION; address: string; createdAt: number; user?: any; meta: Record<string, any>;
};

let localRows = 0;
/** A list key for a line made on this phone, never a message id. */
export function localRowId(kind: string) {
  localRows += 1;
  // exact-number: a list key, never shown
  return `${kind}:${Date.now().toString(36)}:${localRows}`;
}

export const CHAT_ROW_CAP = 400;

/** Trim without letting like bursts and leaves push arrivals and messages out: the oldest of those go first. */
export function capChatRows<T extends Row>(rows: T[], cap = CHAT_ROW_CAP): T[] {
  if (rows.length <= cap) return rows;
  let excess = rows.length - cap;
  const kept = rows.filter(row => {
    if (excess > 0 && (row.status === StreamActivityType.REACTION || row.status === StreamActivityType.LEFT)) {
      excess -= 1;
      return false;
    }
    return true;
  });
  return kept.length > cap ? kept.slice(-cap) : kept;
}

export function appendReaction<T extends Row>(rows: T[], event: any, now = Date.now()): (T | ReactionRow)[] {
  const type = liveReactionType(event.reactionType);
  const address = String(event.user?.address || "").toLowerCase();
  if (!type || !address) return rows;
  const previous = rows.slice().reverse().find(row =>
    row.status === StreamActivityType.REACTION && row.address === address &&
    row.meta?.reactionType === type && now - (row.meta?.lastAt ?? row.createdAt ?? 0) <= 3000);
  // A burst grows the line where it already is, so the lines around it never shift.
  if (previous) return rows.map(row => row === previous ? {
    ...row, meta: { ...row.meta, taps: (row.meta?.taps ?? 0) + (event.taps ?? 1), lastAt: now },
  } : row);
  return capChatRows<T | ReactionRow>([...rows, {
    rowKey: localRowId("reaction"), status: StreamActivityType.REACTION, address, createdAt: now, user: event.user,
    meta: { reactionType: type, taps: event.taps ?? 1, emoji: LIVE_REACTION_EMOJI[type], lastAt: now },
  }]);
}

export function confirmChatTip<T extends Row>(rows: T[], event: any, now = Date.now()) {
  const hash = String(event.transactionHash || "").toLowerCase();
  const amount = Number(event.paidAmount);
  if (!hash || !Number.isFinite(amount) || amount <= 0) return rows;
  const existing = rows.find(row => row.status === StreamActivityType.TIP &&
    String(row.meta?.transactionHash || "").toLowerCase() === hash);
  if (existing) return rows.map(row => row === existing ? {
    ...row, optimistic: false, meta: { ...row.meta, amount, message: event.message || row.meta?.message },
  } : row);
  return [...rows, {
    rowKey: localRowId("tip"), status: StreamActivityType.TIP, address: event.address, user: event.user, createdAt: now,
    meta: { transactionHash: hash, amount, message: event.message },
  }].slice(-400);
}

/**
 * Recorded like lines for someone opening (or coming back to) a live: each
 * recorded REACTION becomes the same growing "sent 10x ❤️" line it was live,
 * instead of vanishing. Rows must be oldest first; everything else passes through.
 */
export function replayReactionRows<T extends Row & { user?: any }>(rows: T[]): (T | ReactionRow)[] {
  return rows.reduce<(T | ReactionRow)[]>((out, row) => {
    if (row.status !== StreamActivityType.REACTION) return [...out, row];
    const address = row.address || row.user?.address;
    return appendReaction(out, {
      reactionType: row.meta?.reactionType,
      taps: Math.max(1, Math.floor(Number(row.meta?.taps)) || 1),
      user: { ...(row.user || {}), address },
    }, row.createdAt ?? Date.now());
  }, []);
}
