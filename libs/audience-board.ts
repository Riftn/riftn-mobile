export const metrics = {
  posts: 'Post likes',
  live: 'Live likes',
  streams: 'Most liked streams',
  viewers: 'Unique viewers',
  watch: 'Watch time',
  rising: 'Fastest rising',
  engagement: 'Engagement rate',
};
export type Metric = keyof typeof metrics;
export interface AudienceFields {
  streamId?: string;
  tokenId?: number;
  title?: string;
  thumbnail?: string;
  detail?: string;
  movement?: number | null;
  gap?: number | null;
  score?: number;
  rank?: number;
}

export function explain(metric: Metric) {
  switch (metric) {
    case 'watch': return 'Most watched · completed signed-in viewing sessions, excluding overlaps.';
    case 'viewers': return 'Most watched · distinct signed-in viewers per stream.';
    case 'rising': return 'Last 7 UTC days · new followers plus new post likes still active.';
    case 'engagement': return 'Share of signed-in live viewers who reacted · minimum 20 viewers.';
    case 'streams': case 'live': return 'Recorded room taps and reactions. Older streams may have incomplete totals.';
    default: return 'Likes on public posts only. Live reactions are excluded.';
  }
}

export function scoreText(metric: Metric, score: number) {
  if (metric === 'engagement') return (score / 100).toFixed(2) + '%';
  if (metric === 'watch') return [Math.floor(score / 3600), Math.floor(score / 60) % 60, score % 60]
    .map(n => String(n).padStart(2, '0')).join(':');
  return score.toLocaleString();
}

export function personal(rows: AudienceFields[], metric: Metric) {
  const best = rows[0];
  if (!best || best.score == null) return '';
  const gap = best.gap;
  return 'Your rank #' + best.rank + ' · ' + scoreText(metric, best.score)
    + (gap == null ? ' · Leading' : gap === 0 ? ' · Level with next rank' :
      ' · ' + scoreText(metric, gap) + ' behind #' + ((best.rank || 1) - 1));
}
