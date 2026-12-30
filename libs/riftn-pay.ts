import i18n from "i18next";
import { DIGITAL_PURCHASES_ENABLED } from "../config/storefront";
import { apiClient } from "./api.client";
import { storage } from "./storage";
import { toastWithAction } from "./toast";
import { appTokensToAiCredits, getAppTokensConfig, getMyAppTokens, newAppTokenKey, toTokenAmount } from "../services/app-tokens.service";

/**
 * Paying Riftn itself from the Tokens balance: texts, multi-posting, voices,
 * Stages read out in your language and channel moves. Mirrors web src/lib/riftn-pay.ts.
 *
 * The server answers with a receipt, which goes to the feature where a
 * transaction hash used to go (chain 0). The request key is saved before
 * anything is sent and kept until the feature has accepted the receipt, so a
 * retry, a restart or a lost answer gets the same receipt instead of a second
 * charge.
 */

export type RiftnPayPurpose = "social" | "voice-clone" | "dub" | "sms" | "migration";

/** Where a chain id would go. */
export const TOKEN_CHAIN_ID = 0;

export interface RiftnPayment {
  txHash: string;
  chainId: typeof TOKEN_CHAIN_ID;
  /** Call once the feature took the receipt. The next purchase then gets its own. */
  done: () => void;
}

/** The balance is too small. Nothing was charged. */
export class TokensShortError extends Error {
  constructor(readonly amount: number, readonly held: number) {
    super(i18n.t("tokenPayments.notEnough", { amount: amount.toLocaleString(), held: Math.floor(held).toLocaleString() }));
    this.name = "TokensShortError";
  }
}

const TRIES = 4;
const WAIT_MS = 1500;
const slotKey = (parts: Array<string | number>) => `riftn-pay:${parts.join("|")}`;

type Wait = (ms: number) => Promise<unknown>;

/** Send one payment with its saved key, asking again with the same key when the answer got lost. */
async function sendOnce<T>(
  slot: string,
  amount: number,
  check: () => Promise<boolean>,
  send: (key: string) => Promise<T>,
  wait: Wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
): Promise<T> {
  const saved = storage.getString(slot);
  if (!saved && !(await check())) throw new Error(`${i18n.t("stores.tokensSoon")}. ${i18n.t("stores.tokensSoonHint")}`);
  const key = saved ?? newAppTokenKey();
  if (!saved) storage.set(slot, key);

  for (let attempt = 1; ; attempt++) {
    try {
      return await send(key);
    } catch (error: any) {
      const status = Number(error?.status) || 0;
      if (error?.code === "INSUFFICIENT" || status === 402) {
        storage.delete(slot);
        const held = await getMyAppTokens().then((me) => Number(me.balance), () => 0);
        throw new TokensShortError(amount, held);
      }
      if (status === 401) throw error;
      // A clear no means nothing was kept. A busy or missing server might have taken it: same key again.
      if (status >= 400 && status < 500 && status !== 429) {
        storage.delete(slot);
        throw error;
      }
      if (attempt >= TRIES) throw error;
      await wait(WAIT_MS * attempt);
    }
  }
}

/** Pay `amount` Tokens to Riftn. `item` names the one thing being bought, so its retry finds the same payment. */
export async function payRiftn(input: {
  wallet: string;
  purpose: RiftnPayPurpose;
  item: string;
  amount: number;
  /** False when the feature cannot read a Tokens receipt yet. */
  ready?: boolean;
  wait?: Wait;
}): Promise<RiftnPayment> {
  const amount = Math.ceil(input.amount);
  const slot = slotKey([input.wallet.toLowerCase(), input.purpose, input.item, amount]);
  const paid = await sendOnce(slot, amount,
    async () => {
      if (input.ready === false) return false;
      const config = await getAppTokensConfig();
      return config.enabled && config.payRiftn === true;
    },
    (key) => apiClient.post<{ receipt: string }>("/app-tokens/pay", { amount: toTokenAmount(amount), purpose: input.purpose, key }),
    input.wait);
  return { txHash: paid.receipt, chainId: TOKEN_CHAIN_ID, done: () => storage.delete(slot) };
}

/** Move Tokens into the Studio balance, 1,000 to the dollar. Moves once, however often the answer gets lost. */
export async function topUpStudio(wallet: string, tokens: number, wait?: Wait): Promise<void> {
  const slot = slotKey([wallet.toLowerCase(), "studio", tokens]);
  await sendOnce(slot, tokens, async () => (await getAppTokensConfig()).enabled, (key) => appTokensToAiCredits(tokens, key), wait);
  storage.delete(slot);
}

/** Give Tokens to the DAO treasury. Given once, however often the answer gets lost. */
export async function contributeToDao(wallet: string, tokens: number, wait?: Wait): Promise<void> {
  const slot = slotKey([wallet.toLowerCase(), "dao", tokens]);
  await sendOnce(slot, tokens, async () => (await getAppTokensConfig()).dao === true,
    (key) => apiClient.post("/app-tokens/dao", { amount: toTokenAmount(tokens), key }), wait);
  storage.delete(slot);
}

/** For a short balance: say so with a way to buy more. False for any other error, which the caller words itself. */
export function toastTokensShort(error: unknown): boolean {
  if (!(error instanceof TokensShortError)) return false;
  toastWithAction("error", error.message, i18n.t("badgeShowcase.buyTokens"), openBuyTokens, { duration: 12000 });
  return true;
}

/** The feature says it was already paid: the saved key must not be offered to the next purchase. */
export function forgetRiftnPayment(input: { wallet: string; purpose: RiftnPayPurpose; item: string; amount: number }): void {
  storage.delete(slotKey([input.wallet.toLowerCase(), input.purpose, input.item, Math.ceil(input.amount)]));
}

/** Android's Buy tab takes any currency; the App Store build sells Tokens from the wallet. */
export function openBuyTokens(): void {
  const { navigationRef } = require("../App");
  const { ScreenNames } = require("../navigation/ScreenNames");
  if (navigationRef.isReady()) navigationRef.navigate(ScreenNames.Dpay, { initialTab: DIGITAL_PURCHASES_ENABLED ? "buy" : "wallet" });
}
