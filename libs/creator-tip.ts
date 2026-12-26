/**
 * The weekly creator tip on the notifications page. It compares groups of the
 * creator's own recent posts and speaks up only when one clearly does better,
 * so every number in it is theirs. Kept identical on web and app.
 */
export type TipGroup = 'short' | 'long' | 'photos' | 'videos' | 'morning' | 'afternoon' | 'evening' | 'night' | 'otherTimes';
export type TipKind = Exclude<TipGroup, 'otherTimes'>;

export interface TipPost {
  postType?: string | null;
  videoDuration?: number | string | null;
  views?: number | null;
  createdAt?: string | null;
}

export interface TipSide { group: TipGroup; views: number; posts: number }

export interface CreatorTip {
  kind: TipKind;
  /** How many times more views the better side gets, one decimal. */
  times: number;
  better: TipSide;
  other: TipSide;
}

export type TipPace = 'week' | 'month' | 'off';

const DAY = 86_400_000;
/** Posts still collecting their first views would drag their side down. */
const SETTLED_MS = 2 * DAY;
const SHORT_SECONDS = 30;
/** Fewer posts than this on a side is luck, not a pattern. */
const MIN_POSTS = 4;
const MIN_TIMES = 1.3;

/** Whole weeks since Monday 5 January 1970, in UTC. */
export const tipWeek = (now: number) => Math.floor((now / DAY - 4) / 7);

/** Is a tip due this week, given how often they want one and the last one they closed? */
export function tipDue(pace: TipPace, closedWeek: number, now: number): boolean {
  const week = tipWeek(now);
  if (pace === 'off' || closedWeek === week) return false;
  return pace === 'week' || week % 4 === 0;
}

const middle = (values: number[]) => {
  const sorted = [...values].sort((a, b) => a - b);
  const half = sorted.length >> 1;
  return sorted.length % 2 ? sorted[half] : (sorted[half - 1] + sorted[half]) / 2;
};

const partOfDay = (hour: number): TipKind =>
  hour < 5 ? 'night' : hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : hour < 22 ? 'evening' : 'night';

/** This week's tip, or null when nothing in their posts stands out. */
export function pickCreatorTip(posts: TipPost[], now: number): CreatorTip | null {
  const rows = posts.flatMap((post) => {
    const at = Date.parse(post.createdAt ?? '');
    const video = post.postType === 'video';
    const photo = post.postType === 'feed-images';
    if (!Number.isFinite(at) || now - at < SETTLED_MS || !(video || photo)) return [];
    return [{ video, seconds: Number(post.videoDuration) || 0, views: Number(post.views) || 0, part: partOfDay(new Date(at).getHours()) }];
  });

  const tips: CreatorTip[] = [];
  const compare = (a: TipGroup, aRows: typeof rows, b: TipGroup, bRows: typeof rows) => {
    if (aRows.length < MIN_POSTS || bRows.length < MIN_POSTS) return;
    const sides = [
      { group: a, views: Math.round(middle(aRows.map((r) => r.views))), posts: aRows.length },
      { group: b, views: Math.round(middle(bRows.map((r) => r.views))), posts: bRows.length },
    ].sort((x, y) => y.views - x.views);
    const [better, other] = sides;
    if (other.views < 1 || better.group === 'otherTimes') return;
    const times = Math.round((better.views / other.views) * 10) / 10;
    if (times >= MIN_TIMES) tips.push({ kind: better.group as TipKind, times, better, other });
  };

  const videos = rows.filter((r) => r.video && r.seconds > 0);
  compare('short', videos.filter((r) => r.seconds <= SHORT_SECONDS), 'long', videos.filter((r) => r.seconds > SHORT_SECONDS));
  compare('photos', rows.filter((r) => !r.video), 'videos', rows.filter((r) => r.video));
  // Only the strongest time of day: two "post at" tips would contradict each other.
  const byFormat = tips.splice(0);
  for (const part of ['morning', 'afternoon', 'evening', 'night'] as const) {
    compare(part, rows.filter((r) => r.part === part), 'otherTimes', rows.filter((r) => r.part !== part));
  }
  const bestPart = tips.splice(0).sort((a, b) => b.times - a.times)[0];
  tips.push(...byFormat, ...(bestPart ? [bestPart] : []));

  if (!tips.length) return null;
  tips.sort((a, b) => b.times - a.times);
  return tips[((tipWeek(now) % tips.length) + tips.length) % tips.length];
}

/** English for the per-tip lines, shown until the reader's language pack has them. */
export const TIP_GROUP: Record<TipGroup, string> = {
  short: "Videos under 30 seconds",
  long: "Longer videos",
  photos: "Photos",
  videos: "Videos",
  morning: "Morning posts",
  afternoon: "Afternoon posts",
  evening: "Evening posts",
  night: "Night posts",
  otherTimes: "Other times",
};
export const TIP_HEAD: Record<TipKind, string> = {
  short: "Your videos under 30 seconds get {{times}}x the views of longer ones.",
  long: "Your videos over 30 seconds get {{times}}x the views of shorter ones.",
  photos: "Your photos get {{times}}x the views of your videos.",
  videos: "Your videos get {{times}}x the views of your photos.",
  morning: "What you post in the morning gets {{times}}x the views.",
  afternoon: "What you post in the afternoon gets {{times}}x the views.",
  evening: "What you post in the evening gets {{times}}x the views.",
  night: "What you post at night gets {{times}}x the views.",
};
export const TIP_TRY: Record<TipKind, string> = {
  short: "Try a short cut of your next one.",
  long: "Let your next one run a little longer.",
  photos: "Post a photo next.",
  videos: "Film your next one.",
  morning: "Post your next one before noon.",
  afternoon: "Post your next one after lunch.",
  evening: "Post your next one after dinner.",
  night: "Post your next one late.",
};
