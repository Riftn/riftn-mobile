import * as Crypto from 'expo-crypto';
import { apiClient, ApiError } from '../lib/api.client';
import { createLogger } from '../lib/logger';

const log = createLogger('tvTip');

/**
 * Tips sent straight from this television, with no phone.
 *
 * Tokens sit in the account, so nothing needs signing. The server keeps the
 * daily limit and the owner's off switch, and works out who is paid from the
 * post. Anything it will not send straight through goes to the phone instead.
 */
export interface TvTipRoom {
  /** False when the owner switched it off, or the server doesn't offer it. */
  direct: boolean;
  /** Tokens still free to tip from this TV today. */
  left: number;
  balance: number;
}

const NO_ROOM: TvTipRoom = { direct: false, left: 0, balance: 0 };

export async function tvTipRoom(): Promise<TvTipRoom> {
  try {
    const res = await apiClient.get<{ direct?: boolean; left?: string; balance?: string }>('/tv/tip');
    return { direct: res?.direct === true, left: Number(res?.left) || 0, balance: Number(res?.balance) || 0 };
  } catch (error) {
    log.warn('room failed', error);
    return NO_ROOM;
  }
}

/** One key per decision to tip: sending it again can never pay twice. */
export function newTipKey(): string {
  return Crypto.randomUUID();
}

export type TvTipResult =
  | { ok: true; balance: number }
  /** The server wants the owner's phone for this one. */
  | { ok: false; askPhone: true }
  /** `unsure`: no clear answer, so only the same key is safe to send again. */
  | { ok: false; askPhone: false; unsure: boolean; message: string };

const MESSAGES: Record<string, string> = {
  INSUFFICIENT: 'Not enough tokens. Buy more in the Riftn app or on riftn.com.',
  SELF: 'You cannot tip your own post.',
  TIPS_OFF: 'This creator has tips turned off.',
  RATE_LIMIT: 'Too many tips in the last hour. Try again later.',
};

export async function sendTvTip(tokenId: number | string, amount: number, key: string): Promise<TvTipResult> {
  try {
    const res = await apiClient.post<{ balance?: string }>('/tv/tip', {
      tokenId: Number(tokenId),
      amount: String(amount),
      key,
    });
    return { ok: true, balance: Number(res?.balance) || 0 };
  } catch (error) {
    if (error instanceof ApiError && error.status < 500) {
      const code = errorCode(error.message);
      if (code === 'TV_LIMIT' || code === 'TV_TIPS_OFF') return { ok: false, askPhone: true };
      return { ok: false, askPhone: false, unsure: false, message: MESSAGES[code] ?? 'That tip could not be sent.' };
    }
    // No clear answer. The tip may have gone through, and trying again with
    // the same key finds out without paying a second time.
    log.warn('sendTvTip failed', error);
    return {
      ok: false,
      askPhone: false,
      unsure: true,
      message: 'Could not reach Riftn. Try again: you will not pay twice.',
    };
  }
}

function errorCode(text: string): string {
  try {
    return String(JSON.parse(text)?.code ?? '');
  } catch {
    return '';
  }
}
