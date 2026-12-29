import i18n from "i18next";
import { setupAAProvider, type AAProviderLike } from "./smart-account";

/** Longer than any healthy setup, short enough that a dead connection gets an answer. */
export const SMART_ACCOUNT_WAIT_MS = 25_000;

/**
 * setupAAProvider with an end to the wait. Its network calls have no timeout of
 * their own, so a stalled connection left the sign-in sheet greyed out for good.
 *
 * Throws on a timeout instead of answering null: null means "this chain has no
 * smart account", and the caller would sign in as the bare key's address, which
 * is a different account. A setup that finishes late is kept for the next try.
 */
export async function setupSmartAccountInTime(
  address: string,
  privateKey: string,
  chainId: number,
): Promise<AAProviderLike | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      setupAAProvider(address, privateKey, chainId),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(i18n.t("walletSetup.couldNotFinishSignIn"))), SMART_ACCOUNT_WAIT_MS);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}
