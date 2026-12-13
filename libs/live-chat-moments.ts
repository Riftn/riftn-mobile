import { StreamActivityType } from "../services/enums/livestream.enum";
import { LIVE_REACTION_EMOJI, liveReactionType } from "./live-reaction-flow";

type Row = { status: string; address?: string; createdAt?: number; meta?: Record<string, any> };

export function appendReaction<T extends Row>(rows: T[], event: any, now = Date.now()) {
  const type = liveReactionType(event.reactionType);
  const address = String(event.user?.address || "").toLowerCase();
  if (!type || !address) return rows;
  const previous = rows.slice().reverse().find(row =>
    row.status === StreamActivityType.REACTION && row.address === address &&
    row.meta?.reactionType === type && now - (row.createdAt ?? 0) <= 3000);
  const taps = (previous?.meta?.taps ?? 0) + (event.taps ?? 1);
  return [...rows.filter(row => row !== previous), {
    status: StreamActivityType.REACTION, address, createdAt: now, user: event.user,
    meta: { reactionType: type, taps, emoji: LIVE_REACTION_EMOJI[type] },
  }].slice(-400);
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
    status: StreamActivityType.TIP, address: event.address, user: event.user, createdAt: now,
    meta: { transactionHash: hash, amount, message: event.message },
  }].slice(-400);
}
