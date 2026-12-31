import { personName } from "./person-name";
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

// Read all projections before REST history collapses account and user into one.
export function isAnonymousTip(event: any): boolean {
  const gift = event?.gift;
  return [event, event?.user, event?.account, event?.meta, event?.message?.meta,
    gift, gift?.user, gift?.account, gift?.meta].some(source =>
      source?.anonymous === true || source?.isAnonymous === true);
}

/** Keep a handle for profile taps, separate from the name shown in chat. */
export function tipChatSender(event: any, previous?: Row & { user?: any }) {
  const gift = event.gift ?? event;
  const account = gift.user ?? gift.account ?? event.user;
  const meta = gift.meta;
  if (isAnonymousTip(event) || isAnonymousTip(previous)) {
    return { user: undefined, address: undefined, anonymous: true };
  }
  const displayName = personName({ displayName: account?.displayName }, "")
    || personName({ displayName: meta?.displayName }, "")
    || previous?.user?.displayName;
  const username = personName({ username: account?.username }, "")
    || personName({ username: meta?.username }, "") || previous?.user?.username;
  return {
    user: { ...previous?.user, ...account, displayName, username },
    address: account?.address || meta?.address || gift.address || previous?.address,
    anonymous: false,
  };
}

/**
 * A gift the room announced for `streamId`, as a player away from the live's own
 * screen draws it (its card in the feed). Nothing for another live's gift, for
 * one with no amount, or for one this phone sent: that one is already playing.
 */
export function roomGiftFor(event: any, streamId: string, sentFromHere: (receipt: string) => boolean) {
  if (String(event?.gift?.streamId ?? event?.streamId) !== String(streamId)) return null;
  const meta = event?.gift?.meta;
  const amount = Number(meta?.amount || 0);
  if (!(amount > 0)) return null;
  const receipt = String(meta?.transactionHash || "").toLowerCase();
  if (sentFromHere(receipt)) return null;
  const { user, address } = tipChatSender(event);
  return {
    receipt,
    gift: {
      amount,
      message: meta?.message as string | undefined,
      username: (user?.displayName || user?.username) as string | undefined,
      avatarImageUrl: user?.avatarImageUrl as string | undefined,
      address: address as string | undefined,
      selectedTier: meta?.selectedTier as string | undefined,
    },
  };
}

export function confirmChatTip<T extends Row>(rows: T[], event: any, now = Date.now()) {
  const hash = String(event.transactionHash || "").toLowerCase();
  const amount = Number(event.paidAmount);
  if (!hash || !Number.isFinite(amount) || amount <= 0) return rows;
  const existing = rows.find(row => row.status === StreamActivityType.TIP &&
    String(row.meta?.transactionHash || "").toLowerCase() === hash);
  const { user, address, anonymous } = tipChatSender(event, existing);
  if (existing) return rows.map(row => row === existing ? {
    ...row, user, address, optimistic: false,
    meta: {
      ...(anonymous ? {} : row.meta), transactionHash: hash, anonymous, amount,
      message: event.message || row.meta?.message,
    },
  } : row);
  return [...rows, {
    rowKey: localRowId("tip"), status: StreamActivityType.TIP, address, user, createdAt: now,
    meta: { transactionHash: hash, anonymous, amount, message: event.message },
  }].slice(-400);
}

/**
 * Recorded like lines for someone opening (or coming back to) a live: each
 * recorded REACTION becomes the same growing "sent 10x ❤️" line it was live,
 * instead of vanishing. Tips use the same sender rules as live events. Oldest first.
 */
export function replayReactionRows<T extends Row & { user?: any }>(rows: T[]): (T | ReactionRow)[] {
  return rows.reduce<(T | ReactionRow)[]>((out, row) => {
    if (row.status === StreamActivityType.TIP) {
      const { user, address, anonymous } = tipChatSender(row);
      const meta = anonymous ? { anonymous, amount: row.meta?.amount, message: row.meta?.message,
        transactionHash: row.meta?.transactionHash } : row.meta;
      return [...out, { ...row, user, address, meta }];
    }
    if (row.status !== StreamActivityType.REACTION) return [...out, row];
    const address = row.address || row.user?.address;
    return appendReaction(out, {
      reactionType: row.meta?.reactionType,
      taps: Math.max(1, Math.floor(Number(row.meta?.taps)) || 1),
      user: { ...(row.user || {}), address },
    }, row.createdAt ?? Date.now());
  }, []);
}
