import type { TFunction } from 'i18next';

/** Each part of the likes board and the i18n key of its name. */
export const metrics = {
  posts: 'leaderboard.metricPosts',
  live: 'leaderboard.metricLive',
  streams: 'leaderboard.metricStreams',
  viewers: 'leaderboard.metricViewers',
  watch: 'leaderboard.metricWatch',
  rising: 'leaderboard.metricRising',
  engagement: 'leaderboard.metricEngagement',
} as const;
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

/** The i18n key of the line that says what a part counts. */
export function explain(metric: Metric) {
  switch (metric) {
    case 'watch': return 'leaderboard.noteWatch';
    case 'viewers': return 'leaderboard.noteViewers';
    case 'rising': return 'leaderboard.noteRising';
    case 'engagement': return 'leaderboard.noteEngagement';
    case 'streams': case 'live': return 'leaderboard.noteLive';
    default: return 'leaderboard.notePosts';
  }
}

export function scoreText(metric: Metric, score: number) {
  if (metric === 'engagement') return (score / 100).toFixed(2) + '%';
  if (metric === 'watch') return [Math.floor(score / 3600), Math.floor(score / 60) % 60, score % 60]
    .map(n => String(n).padStart(2, '0')).join(':');
  return score.toLocaleString();
}

export function personal(rows: AudienceFields[], metric: Metric, t: TFunction) {
  const best = rows[0];
  if (!best || best.score == null) return '';
  const line = [t('leaderboard.yourRank', { rank: best.rank }), scoreText(metric, best.score)];
  if (best.gap == null) line.push(t('leaderboard.leading'));
  else if (best.gap === 0) line.push(t('leaderboard.levelWithNext'));
  else line.push(t('leaderboard.behindRank', { gap: scoreText(metric, best.gap), rank: (best.rank || 1) - 1 }));
  return line.join(' · ');
}
