import type { AdCampaign, AdCreative, AdDailyStat } from '../../hooks/useAds';
import { abPair, abState, adTotals, ctrText, daysLeft, perDay, postAd, reportCsv, stillOwed } from '../../libs/adsManager';

const NOW = Date.parse('2026-12-22T12:00:00Z');
const stat = (day: string, over: Partial<AdDailyStat> = {}): AdDailyStat => ({
  campaign_id: 'c', creative_id: 'a', day, impressions: 100, clicks: 3, spend_usd: 1, viewer_share_usd: 0, by_tier: {}, ...over,
});
const ad = (id: string, over: Partial<AdCreative> = {}) => ({ id, status: 'approved', created_at: `2026-12-0${id}`, headline: id, ...over }) as AdCreative;
const campaign = (over: Partial<AdCampaign> = {}) => ({ id: 'c', name: 'Winter drop', end_at: null, ab_test: true, ...over }) as AdCampaign;

describe('Ads Manager numbers', () => {
  it('adds days up and keeps empty days as 0', () => {
    const rows = [stat('2026-12-20'), stat('2026-12-22', { spend_usd: '2.5' as unknown as number })];
    expect(adTotals(rows)).toEqual({ spend: 3.5, views: 200, clicks: 6 });
    expect(ctrText(adTotals(rows))).toBe('3.0%');
    expect(ctrText(adTotals([]))).toBe('0%');
    expect(perDay(rows, 3, (row) => row.impressions, NOW).map((point) => point.value)).toEqual([100, 0, 100]);
  });

  it('counts the days left and never goes below 0', () => {
    expect(daysLeft({ end_at: '2026-12-25T11:00:00Z' }, NOW)).toBe(3);
    expect(daysLeft({ end_at: '2026-12-01T00:00:00Z' }, NOW)).toBe(0);
    expect(daysLeft({ end_at: null }, NOW)).toBeNull();
  });

  it('asks for what an ad still needs', () => {
    expect(stillOwed({ total_budget_usd: 70, spent_usd: 0 }, 0)).toBe(70);
    expect(stillOwed({ total_budget_usd: 70, spent_usd: 20 }, 12.4)).toBe(38);
    expect(stillOwed({ total_budget_usd: 6, spent_usd: 0 }, 5)).toBe(5);
  });

  it('follows a test from waiting to won', () => {
    const pair = abPair([ad('2'), ad('1'), ad('0', { status: 'rejected' })])!;
    expect(pair.map((creative) => creative.id)).toEqual(['1', '2']);
    expect(abPair([ad('1')])).toBeNull();
    expect(abState(campaign({ ab_test: false }), pair, NOW)).toEqual({ step: 'off' });
    expect(abState(campaign(), pair, NOW)).toEqual({ step: 'waiting' });
    expect(abState(campaign({ ab_started_at: '2026-12-21T00:00:00Z' }), pair, NOW)).toEqual({ step: 'running', day: 2 });
    expect(abState(campaign({ ab_started_at: '2026-12-01T00:00:00Z' }), pair, NOW)).toEqual({ step: 'running', day: 3 });
    expect(abState(campaign({ ab_winner_id: '2' }), pair, NOW)).toEqual({ step: 'won', winner: 1 });
  });

  it('turns a post into an ad that fits', () => {
    expect(postAd({ title: 'Night ride' }, 'https://x/a.jpg')).toMatchObject({ kind: 'image', media_url: 'https://x/a.jpg', headline: 'Night ride' });
    expect(postAd({ title: 'Clip', postType: 'video', videoInfo: { w: 1080, h: 1920 }, videoDuration: 12 }, 'https://x/a.jpg', 'https://x/a.mp4'))
      .toEqual({ kind: 'video', media_url: 'https://x/a.mp4', thumbnail_url: 'https://x/a.jpg', width: 1080, height: 1920, duration_seconds: 12, headline: 'Clip' });
    const long = postAd({ description: 'word '.repeat(40) }, undefined);
    expect(long.kind).toBe('text');
    expect(long.headline.length).toBeLessThanOrEqual(90);
  });

  it('writes a report a spreadsheet can open safely', () => {
    const csv = reportCsv([campaign({ name: '=SUM(A1), "x"' })], [ad('a')], [stat('2026-12-22'), stat('2026-12-20')]);
    const lines = csv.split('\r\n');
    expect(lines).toHaveLength(3);
    expect(lines[1]).toBe('2026-12-20,"\'=SUM(A1), ""x""",a,1.0000,100,3,3.0%');
  });
});
