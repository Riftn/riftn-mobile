import i18n from 'i18next';

export const reasons = {
  useful: 'Useful', irrelevant: 'Not for me', repeated: 'Seen too often', unclear: 'Unclear',
} as const;
export type Reaction = keyof typeof reasons;
export const choices = Object.keys(reasons) as Reaction[];
export interface ResponseNote {
  id: number;
  campaign: string;
  headline: string;
  placement: 'feed' | 'support';
  day: string;
  reaction: Reaction;
  note: string | null;
}
export interface Inbox {
  performance: Daily[];
  daily: { day: string; reaction: Reaction; responses: number }[];
  notes: ResponseNote[];
  more: boolean;
}
type Daily = { day: string; impressions: number; clicks: number; spend_usd: number };
export const metrics = ['Impressions', 'Clicks', 'Spend', 'Feedback'] as const;
export function showValue(index: number, value: number) {
  return index === 2 ? '$' + value.toFixed(2) : value.toLocaleString();
}

export function week(inbox: Inbox | undefined, now = Date.now()) {
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(now - (6 - index) * 86400000);
    return { day: date.toISOString().slice(0, 10), label: date.toLocaleDateString(i18n.language?.replace("_", "-") || undefined, {
      weekday: 'short', timeZone: 'UTC',
    }), values: [0, 0, 0, 0] };
  });
  const counts = { useful: 0, irrelevant: 0, repeated: 0, unclear: 0 };
  for (const row of inbox?.performance ?? []) {
    const target = days.find(d => d.day === row.day);
    if (!target) continue;
    target.values[0] += Number(row.impressions);
    target.values[1] += Number(row.clicks);
    target.values[2] += Number(row.spend_usd);
  }
  for (const row of inbox?.daily ?? []) {
    const target = days.find(d => d.day === row.day);
    if (!target) continue;
    target.values[3] += Number(row.responses);
    counts[row.reaction] += Number(row.responses);
  }
  const totals = metrics.map((_, i) => days.reduce((sum, d) => sum + d.values[i], 0));
  return { days, totals, counts };
}

export function submissionError(result: unknown) {
  if (result === 'sent' || result === 'duplicate') return '';
  if (result === 'unavailable') return 'unavailable';;
  return 'failed';;
}
