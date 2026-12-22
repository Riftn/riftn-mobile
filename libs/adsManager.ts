/** What Ads Manager works out from campaigns, ads and their daily numbers. */
import { canonicalTierName } from './misc';
import type { AdCampaign, AdCreative, AdDailyStat, CreativeKind } from '../hooks/useAds';
import type { Rate } from './adPlan';

/** A token is worth $0.001 everywhere on Riftn. */
export const TOKENS_PER_USD = 1000;
export const AB_TEST_DAYS = 3;
export const DAILY_BUDGETS = [5, 10, 25, 50, 100, 250] as const;
export const RUN_DAYS = [3, 7, 14, 30] as const;
/** The smallest amount that can be added to an ads balance. */
export const MIN_PAY_USD = 5;

const DAY = 86_400_000;

export interface AdTotals { spend: number; views: number; clicks: number }

export function adTotals(rows: readonly Pick<AdDailyStat, 'spend_usd' | 'impressions' | 'clicks'>[]): AdTotals {
  return rows.reduce<AdTotals>((sum, row) => ({
    spend: sum.spend + Number(row.spend_usd),
    views: sum.views + row.impressions,
    clicks: sum.clicks + row.clicks,
  }), { spend: 0, views: 0, clicks: 0 });
}

export function ctrText({ views, clicks }: AdTotals): string {
  return views ? `${((clicks / views) * 100).toFixed(1)}%` : '0%';
}

export function sinceDay(days: number, now = Date.now()): string {
  return new Date(now - (days - 1) * DAY).toISOString().slice(0, 10);
}

/** One number a day for the last `days`, with the empty days as 0. */
export function perDay(rows: readonly AdDailyStat[], days: number, pick: (row: AdDailyStat) => number, now = Date.now()) {
  const byDay = new Map<string, number>();
  for (const row of rows) byDay.set(row.day, (byDay.get(row.day) ?? 0) + pick(row));
  return Array.from({ length: days }, (_, index) => {
    const day = new Date(now - (days - 1 - index) * DAY).toISOString().slice(0, 10);
    return { day, value: byDay.get(day) ?? 0 };
  });
}

/** Whole days until the campaign's end date, or null when it has none. */
export function daysLeft(campaign: Pick<AdCampaign, 'end_at'>, now = Date.now()): number | null {
  if (!campaign.end_at) return null;
  return Math.max(0, Math.ceil((Date.parse(campaign.end_at) - now) / DAY));
}

/**
 * How many views a budget buys, as a range. Uses the mix of badges in the
 * audience. Crocodile and up get Premium and never see feed ads.
 */
export function viewRange(budgetUsd: number, audienceByTier: Record<string, number>, feedRates: readonly Rate[]): [number, number] | null {
  if (!feedRates.length || budgetUsd <= 0) return null;
  let people = 0;
  let cost = 0;
  for (const [tier, count] of Object.entries(audienceByTier)) {
    const name = tier === 'none' ? tier : canonicalTierName(tier);
    const rate = feedRates.find((row) => row.name === name);
    if (!rate) continue;
    people += count;
    cost += count * rate.cpmUsd;
  }
  const cpm = people ? cost / people : feedRates[0].cpmUsd;
  const views = (budgetUsd * 1000) / cpm;
  return [Math.max(1, Math.floor(views * 0.8)), Math.max(1, Math.ceil(views * 1.2))];
}

export type AbState =
  | { step: 'off' }
  | { step: 'waiting' }
  | { step: 'running'; day: number }
  | { step: 'won'; winner: 0 | 1 };

/** The two ads a test compares: the first two made, as the ad server picks them. */
export function abPair(creatives: readonly AdCreative[]): [AdCreative, AdCreative] | null {
  const usable = creatives.filter((creative) => creative.status !== 'rejected')
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  return usable.length >= 2 ? [usable[0], usable[1]] : null;
}

export function abState(campaign: AdCampaign, pair: readonly AdCreative[] | null, now = Date.now()): AbState {
  if (!campaign.ab_test || !pair) return { step: 'off' };
  const winner = pair.findIndex((creative) => creative.id === campaign.ab_winner_id);
  if (winner >= 0) return { step: 'won', winner: winner as 0 | 1 };
  if (!campaign.ab_started_at) return { step: 'waiting' };
  return { step: 'running', day: Math.min(AB_TEST_DAYS, Math.floor((now - Date.parse(campaign.ab_started_at)) / DAY) + 1) };
}

export interface PostAd { kind: CreativeKind; media_url: string | null; headline: string }

/** A post turned into an ad: its picture and its title. */
export function postAd(post: { title?: string; name?: string; description?: string }, image: string | undefined): PostAd {
  const words = (post.title || post.name || post.description || '').replace(/\s+/g, ' ').trim();
  return {
    kind: image ? 'image' : 'text',
    media_url: image ?? null,
    headline: words.length > 90 ? `${words.slice(0, 89).trimEnd()}…` : words,
  };
}

const cell = (value: unknown) => {
  // A leading =, +, - or @ would run as a formula in a spreadsheet.
  const text = String(value ?? '').replace(/^([=+\-@\t\r])/, "'$1");
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

/** Every day of every ad, for a spreadsheet. */
export function reportCsv(campaigns: readonly AdCampaign[], creatives: readonly AdCreative[], stats: readonly AdDailyStat[]): string {
  const names = new Map(campaigns.map((campaign) => [campaign.id, campaign.name]));
  const ads = new Map(creatives.map((creative) => [creative.id, creative.headline]));
  const lines = [...stats].sort((a, b) => a.day.localeCompare(b.day)).map((row) => [
    row.day, names.get(row.campaign_id) ?? row.campaign_id, ads.get(row.creative_id) ?? row.creative_id,
    Number(row.spend_usd).toFixed(4), row.impressions, row.clicks, ctrText(adTotals([row])),
  ]);
  return [['Day', 'Campaign', 'Ad', 'Spent (USD)', 'Views', 'Clicks', 'CTR'], ...lines]
    .map((line) => line.map(cell).join(',')).join('\r\n');
}
