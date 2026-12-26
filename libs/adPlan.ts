/** What 1,000 views cost, whoever sees the ad. The ad server charges the same. */
export const AD_CPM_USD = 10;

/** A campaign budget typed on Advertise: whole dollars, $1 to $9,999. */
export function budgetUsd(value: unknown) {
  return typeof value === 'string' && /^[1-9]\d{0,3}$/.test(value) ? Number(value) : null;
}

/** How many views a budget buys. */
export const viewsFor = (usd: number) => Math.floor((usd * 1000) / AD_CPM_USD);

/** A whole budget spread over up to 10 days, never under $1 a day. */
export function spreadBudget(budget: number) {
  const days = Math.min(10, budget);
  return { days, daily: budget / days };
}

/** The web address an ad opens: null when empty, false when it isn't one. */
export function adLink(value: string): string | null | false {
  const text = value.trim();
  if (!text) return null;
  const address = /^[a-z][a-z\d+.-]*:/i.test(text) ? text : `https://${text}`;
  return /^https?:\/\/[^\s/?#@]+\.[^\s/?#@.]+([/?#]\S*)?$/i.test(address) ? address : false;
}
