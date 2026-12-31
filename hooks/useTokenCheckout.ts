import { useAppTokens, useAppTokensConfig, useAppTokensEnabled } from "./useAppTokens";

/**
 * Whether this kind of purchase is paid from the in-app token balance, and whether
 * the balance covers `amount`. `short` stays false until the balance is known,
 * so nobody is told to buy tokens on a slow connection; the server decides.
 */
export function useTokenCheckout(amount: number, open: boolean, kind: "subscriptions" | "markets" = "subscriptions") {
  const enabled = useAppTokensEnabled();
  const { data: config, isError, isPlaceholderData } = useAppTokensConfig();
  const unavailable = isError || isPlaceholderData || typeof config?.enabled !== "boolean" ||
    (config.enabled && typeof config[kind] !== "boolean");
  const on = enabled && config?.[kind] === true;
  const { data: account } = useAppTokens(on && open);
  const balance = account ? Number(account.balance) : null;
  return { on, unavailable, balance, short: on && balance !== null && balance < amount };
}

const REFUSED: Record<string, string> = {
  INSUFFICIENT: "appTokens.errorInsufficient",
  RATE_LIMIT: "appTokens.errorRateLimit",
  PRICE_CHANGED: "subscriptions.priceChanged",
};

/** The words for a refused payment from the token balance, as a locale key, or null for the usual error. */
export const tokenPayErrorKey = (error: any): string | null => REFUSED[error?.code] ?? null;
