import i18n from "i18next";
import { newAppTokenKey } from "../services/app-tokens.service";

/**
 * Buying one thing from the Tokens balance, safely over a bad connection.
 *
 * The server takes one payment per key, so a request whose answer got lost is
 * sent again with the SAME key and answers with the first result. A clear
 * refusal means nothing was kept, so the next try starts with a new key.
 * Mirrors web src/lib/token-purchase.ts.
 */

const keys = new Map<string, string>();
const TRIES = 20;
const WAIT_MS = 2500;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** The server said no, as opposed to not being reached or falling over. */
function refused(error: any): boolean {
  const status = Number(error?.status);
  return status >= 400 && status < 500 && ![408, 425, 429].includes(status);
}

export async function buyWithTokens<T extends { pending: boolean }>(
  item: string,
  send: (key: string) => Promise<T>,
  wait: (ms: number) => Promise<unknown> = sleep,
): Promise<Extract<T, { pending: false }>> {
  const key = keys.get(item) ?? newAppTokenKey();
  keys.set(item, key);
  for (let attempt = 0; attempt < TRIES; attempt++) {
    if (attempt) await wait(WAIT_MS);
    try {
      const result = await send(key);
      if (result?.pending !== false) continue;
      if (keys.get(item) === key) keys.delete(item);
      return result as Extract<T, { pending: false }>;
    } catch (error) {
      // Respect rate limiting and retain the key for the next manual attempt.
      if (Number((error as { status?: number } | null)?.status) === 429) throw error;
      if (!refused(error)) continue;
      if (keys.get(item) === key) keys.delete(item);
      throw error;
    }
  }
  throw new Error(i18n.t("tokenHold.slow"));
}
