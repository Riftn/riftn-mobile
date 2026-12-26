/**
 * Data for riftn.com/botcheck. The checker service reads an X account's recent
 * posts, labels the most liked replies and scores how well the likes on the
 * post are backed up by supporters in the replies. 0 is typical, 100 is
 * unusual. Likes per view is never part of the score: that is just strong
 * engagement. Same as web src/lib/botcheck.ts.
 */
import { useQuery } from '@tanstack/react-query';
import { formatCount } from './format-count';

const API = 'https://engagement-checker.dehub-bsc.workers.dev/api';

export type SignalKey = 'pl' | 'pr' | 'q' | 'rpl';
/** [how many replies, how many likes those replies got] */
export type MoodPair = [number, number];
export interface ReplyMood { for: MoodPair; against: MoodPair; unclear: MoodPair }
export interface CheckedPost {
  id: string;
  at: number;
  text: string;
  replies: number;
  reposts: number;
  m: { L: number; V: number | null };
  ranks: Record<string, unknown>;
  mood: ReplyMood | null;
  why: 'limit' | 'thin' | null;
  top: { likes: number; text: string; mood?: 'supportive' | 'critical' | 'unclear' }[];
  /** Unscored context: bookmarks, quotes, best reply, reply likes and views, reposters. */
  x?: {
    bm: number | null;
    qt: number | null;
    best: number | null;
    rl: number;
    rv: number;
    rp: { n: number; young: number; few: number; bare: number; blue: number; mid: number } | null;
  };
  author: { name: string; handle: string; followers: number; following?: number; posts?: number; joined?: number | null; avatar: string };
}
export interface Signal { k: SignalKey; v: number; mid: number; pts: number }
export interface BotCheck {
  posts: CheckedPost[];
  score: number | null;
  signals: Signal[];
  above: number;
  others: number;
  why: 'limit' | 'thin' | null;
}

export type CheckProblem = 'input' | 'few' | 'busy' | 'fast' | 'failed';
export class BotCheckError extends Error {
  problem: CheckProblem;
  constructor(problem: CheckProblem) {
    super(problem);
    this.problem = problem;
  }
}
const PROBLEMS: Record<number, CheckProblem> = { 400: 'input', 422: 'few', 429: 'fast', 503: 'busy' };

async function call<T>(path: string, signal: AbortSignal, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(API + path, { ...init, signal });
  } catch (err) {
    if (signal.aborted) throw err;
    throw new BotCheckError('failed');
  }
  if (!res.ok) throw new BotCheckError(PROBLEMS[res.status] ?? 'failed');
  return (await res.json()) as T;
}

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** The free source goes quiet for about a minute at a time, so keep asking. */
async function patiently<T>(path: string, signal: AbortSignal): Promise<T> {
  for (let tries = 0; ; tries++) {
    try {
      return await call<T>(path, signal);
    } catch (err) {
      if (!(err instanceof BotCheckError) || err.problem !== 'busy' || tries >= 7) throw err;
      await wait(10_000);
      if (signal.aborted) throw err;
    }
  }
}

export async function runBotCheck(q: string, signal: AbortSignal): Promise<BotCheck> {
  const { posts: ids } = await patiently<{ posts: string[] }>(`/account?q=${encodeURIComponent(q)}`, signal);
  const read = await Promise.allSettled(ids.map((id) => patiently<CheckedPost>(`/post?id=${id}`, signal)));
  const posts = read.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])).sort((a, b) => b.at - a.at);
  if (!posts.length) throw (read[0] as PromiseRejectedResult).reason;
  const result = await call<Omit<BotCheck, 'posts'>>('/score', signal, {
    method: 'POST',
    body: JSON.stringify({
      h: posts[0].author.handle,
      ranks: posts.map((p) => p.ranks),
      why: posts.some((p) => p.why === 'limit') ? 'limit' : null,
    }),
  });
  return { ...result, posts };
}

export function useBotCheck(q: string) {
  return useQuery({
    queryKey: ['botcheck', q.toLowerCase()],
    queryFn: ({ signal }) => runBotCheck(q, signal),
    enabled: !!q,
    staleTime: 10 * 60_000,
    retry: false,
    refetchOnWindowFocus: false,
  });
}

export const isPostLink = (q: string) => /(?:x|twitter)\.com\/\w{1,15}\/status\/\d{5,20}/i.test(q);

/** What the box shows: @name, or the link without https. */
export function tidyQuery(raw: string): string {
  const q = raw.trim();
  const post = q.match(/(?:x|twitter)\.com\/(\w{1,15}\/status\/\d{5,20})/i);
  if (post) return `x.com/${post[1]}`;
  const handle = q.match(/^(?:(?:https?:\/\/)?(?:www\.)?(?:x|twitter)\.com\/|@)?(\w{1,15})\/?(?:\?.*)?$/i);
  return handle ? `@${handle[1]}` : q;
}

export type Band = 'few' | 'some' | 'strong' | 'veryStrong';
export const bandOf = (score: number): Band =>
  score < 25 ? 'few' : score < 50 ? 'some' : score < 75 ? 'strong' : 'veryStrong';

/** A signal counts as a bot sign once it adds a third of its points. */
export const pointsToBots = (s: Signal) => s.pts >= 1 / 3;

export function replyTotals(posts: CheckedPost[]) {
  const read = posts.filter((p) => p.mood);
  if (!read.length) return null;
  const sum = (k: keyof ReplyMood) => read.reduce((n, p) => n + p.mood![k][1], 0);
  return {
    post: read.reduce((n, p) => n + p.m.L, 0),
    for: sum('for'),
    against: sum('against'),
    unclear: sum('unclear'),
  };
}

/** 0.52, 7.3, 46, 1.2K: small rates keep the digits that tell them apart. */
export const shortRate = (v: number) => (v >= 10 ? Math.round(v) : v >= 1 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100);

export type StatKey =
  | 'stLikes' | 'stViews' | 'stReplies' | 'stReposts' | 'stQuotes' | 'stBookmarks'
  | 'stLv' | 'stRl' | 'rowRpl' | 'stQl' | 'stBl' | 'stLf' | 'stVf'
  | 'rowPl' | 'rowPr' | 'stBest' | 'stBestShare' | 'stReplyLv' | 'stFor' | 'stAgainst' | 'stUnclear'
  | 'stRpN' | 'rowQ' | 'stYoung' | 'stFew' | 'stBare' | 'stBlue' | 'stMid'
  | 'stFollowers' | 'stFollowing' | 'stPostCount' | 'stAge';
export type StatGroupKey = 'gPost' | 'gRates' | 'gReplies' | 'gReposters' | 'gAccount';
export interface Stat { key: StatKey; value: number; percent?: boolean }
export interface StatGroup { key: StatGroupKey; stats: Stat[] }

/** Everything the check already read, for free. Only the four signals are scored. */
export function allStats(check: BotCheck): StatGroup[] {
  const { posts } = check;
  const author = posts[0].author;
  const sum = (pick: (p: CheckedPost) => number | null | undefined) => {
    const read = posts.map(pick).filter((v): v is number => typeof v === 'number');
    return read.length ? read.reduce((a, b) => a + b, 0) : null;
  };
  const mean = (pick: (p: CheckedPost) => number | null | undefined) => {
    const read = posts.map(pick).filter((v): v is number => typeof v === 'number');
    return read.length ? Math.round(read.reduce((a, b) => a + b, 0) / read.length) : null;
  };
  const per = (a: number | null, b: number | null, by: number) => (a !== null && b ? (a / b) * by : null);
  const likes = sum((p) => p.m.L);
  const seen = posts.filter((p) => p.m.V);
  const seenLikes = seen.reduce((n, p) => n + p.m.L, 0);
  const seenViews = seen.reduce((n, p) => n + p.m.V!, 0);
  const people = sum((p) => p.x?.rp?.n);
  const share = (k: 'young' | 'few' | 'bare' | 'blue') => per(sum((p) => p.x?.rp?.[k]), people, 100);
  const labelled = sum((p) => p.mood && p.mood.for[0] + p.mood.against[0] + p.mood.unclear[0]);
  const mood = (k: keyof ReplyMood) => per(sum((p) => p.mood?.[k][0]), labelled, 100);
  const signal = (k: SignalKey) => check.signals.find((s) => s.k === k)?.v ?? null;
  const best = sum((p) => p.x?.best);
  const group = (key: StatGroupKey, rows: [StatKey, number | null | undefined, boolean?][]): StatGroup => ({
    key,
    stats: rows.flatMap(([k, value, percent]) => (typeof value === 'number' && Number.isFinite(value) ? [{ key: k, value, percent }] : [])),
  });
  return [
    group('gReplies', [
      ['rowPl', signal('pl')], ['rowPr', signal('pr')],
      ['stFor', mood('for'), true], ['stAgainst', mood('against'), true], ['stUnclear', mood('unclear'), true],
      ['stBest', posts.length > 1 ? mean((p) => p.x?.best) : best], ['stBestShare', per(best, likes, 100), true],
      ['stReplyLv', per(sum((p) => p.x?.rl), sum((p) => p.x?.rv), 100)],
    ]),
    group('gRates', [
      ['stLv', per(seenLikes, seenViews, 100)], ['stRl', per(sum((p) => p.replies), likes, 1000)], ['rowRpl', signal('rpl')],
      ['stQl', per(sum((p) => p.x?.qt), likes, 1000)], ['stBl', per(sum((p) => p.x?.bm), likes, 1000)],
      ['stLf', per(mean((p) => p.m.L), author.followers, 1000)], ['stVf', per(mean((p) => p.m.V), author.followers, 100)],
    ]),
    group('gPost', [
      ['stLikes', mean((p) => p.m.L)], ['stViews', mean((p) => p.m.V)], ['stReplies', mean((p) => p.replies)],
      ['stReposts', mean((p) => p.reposts)], ['stQuotes', mean((p) => p.x?.qt)], ['stBookmarks', mean((p) => p.x?.bm)],
    ]),
    group('gReposters', [
      ['stRpN', people], ['rowQ', signal('q'), true], ['stYoung', share('young'), true], ['stFew', share('few'), true],
      ['stBare', share('bare'), true], ['stBlue', share('blue'), true], ['stMid', mean((p) => p.x?.rp?.mid)],
    ]),
    group('gAccount', [
      ['stFollowers', author.followers], ['stFollowing', author.following], ['stPostCount', author.posts],
      ['stAge', author.joined ? (Date.now() / 1000 - author.joined) / 31_557_600 : null],
    ]),
  ].filter((g) => g.stats.length);
}

export const formatRate = (value: number, percent?: boolean) => `${formatCount(shortRate(value))}${percent ? '%' : ''}`;
