import { appLocale } from "./date.util";

/** A token is worth a tenth of a cent in the app. */
const USD_PER_TOKEN = 0.001;

/** What a bounty's tokens are worth in dollars. Nothing for one already priced in a dollar coin. */
export function jobUsd(amount: number, currency: string): string | null {
  const usd = (Number(amount) || 0) * USD_PER_TOKEN;
  if (currency !== "DHB" || usd < 0.01) return null;
  return usd.toLocaleString(appLocale(), {
    style: "currency", currency: "USD", minimumFractionDigits: Number.isInteger(usd) ? 0 : 2, maximumFractionDigits: 2,
  });
}
