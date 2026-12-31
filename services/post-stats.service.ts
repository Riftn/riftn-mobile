/**
 * Post stats for the creator: who a post reached (signed in and signed out),
 * by badge, how long people watched, and what they did next. Same data as the
 * web stats sheet, from /api/post-stats. Only the creator gets an answer.
 *
 * The two senders at the bottom are fire-and-forget: a stat is never worth an
 * error the person can see.
 */
import { apiClient } from "../libs";
import { shownTestVersion } from "../libs/post-test";

export interface PostWatchSummary {
  plays: number;
  avgSeconds: number;
  finishedPct: number;
  /** Share of plays still going at 0%, 5% ... 100% of the video. */
  retention: number[];
  biggestDropAt: number | null;
  biggestDropPct: number;
}

export interface PostStatsBadge {
  /** -1 = no badge, otherwise the ladder index (0 Crab ... 12 Megalodon). */
  tier: number;
  name: string | null;
  people: number;
}

export interface PostStatsSupporter {
  address: string;
  username: string | null;
  displayName: string | null;
  avatarImageUrl: string | null;
  amount: number;
}

interface InOut { signedIn: number; signedOut: number }

/** Plays (video, audio) or post opens someone stayed on (text, photo). */
export interface PostEngagedTotals {
  sessions: number;
  seconds: number;
  avgSeconds: number;
  /** Share that reached the end, 0-100. */
  finishedPct: number;
}

export interface PostReachRange {
  /** Times the post was on someone's screen. */
  impressions: number;
  /** Views with a known place, the sum of bySource. */
  views: number;
  /** feed, shorts, profile, search, link, notification, chat, community, other. */
  bySource: Record<string, number>;
}

export interface PostStats {
  tokenId: number;
  postedAt: string;
  postType?: string;
  duration: number | null;
  reach: {
    people: number;
    signedIn: number;
    signedOut: number;
    plays: number;
    playsSignedIn: number;
    playsSignedOut: number;
    repeats: number;
    totalViews: number;
    badgeWeight: number;
    agents: number;
    listens: number;
  };
  badges: PostStatsBadge[];
  devices: { ios: number; android: number; web: number; unknown: number };
  hourly: { start: string; signedIn: number[]; signedOut: number[] };
  /** Per UTC day since posting (last 90 at most), oldest first. Missing on older API builds. */
  daily?: {
    days: string[];
    signedIn: number[];
    signedOut: number[];
    /** People who liked that day. */
    likes: number[];
    /** The same likes at badge weight. Missing on older API builds. */
    likesWeighted?: number[];
    tips: number[];
    /** People who first saved its photo that day. Missing on older API builds. */
    downloads?: number[];
  };
  /** Impressions and where views came from, per date range, counted since `since`. Missing on older API builds. */
  /** It has, or had, a cover and title test. Missing on older API builds. */
  tested?: boolean;
  sources?: {
    since: string;
    ranges: Record<"24h" | "7" | "30" | "90" | "all", PostReachRange>;
    /** Per UTC day, lined up with `daily.days`, for a custom range. Missing on older API builds. */
    daily?: { imp: number[]; src: Record<string, number[]> };
  };
  /** Watch time (video, audio) or read time (text, photo) per range and per day. Missing on older API builds. */
  engaged?: {
    kind: "watch" | "read";
    since: string | null;
    ranges: Record<"24h" | "7" | "30" | "90" | "all", PostEngagedTotals>;
    daily: { sessions: number[]; seconds: number[]; finished: number[] };
  };
  watching: { all: PostWatchSummary | null; signedIn: PostWatchSummary | null; signedOut: PostWatchSummary | null };
  engagement: {
    /** At badge weight, the number the post's card shows. */
    likes: number;
    /** People who like it, each once. Missing on older API builds. */
    likers?: number | null;
    dislikes: number;
    comments: number;
    saves: number;
    reposts: number;
    quotes: number;
    reactions: Record<string, number>;
    shares: InOut;
    linkClicks: InOut;
    profileTaps: InOut;
    /** People who saved its photo, each once. Missing on older API builds. */
    downloads?: InOut & { people: number };
  };
  followers: { gained: number; viewersWhoFollow: number; viewersNew: number };
  money: { tips: number; tippers: number; ppvBuyers: number; ppvRevenue: number; topSupporters: PostStatsSupporter[] };
  usual: { posts: number; people: number; likes: number; comments: number; reposts: number; saves: number } | null;
  /** The Earnings tab. Missing on older API builds, null when it couldn't be read. */
  earnings?: PostEarnings | null;
  /** Who watched it, week by week. Missing on older API builds. */
  audience?: AudienceWeeks | null;
}

/**
 * Member viewers split by how well they know the creator, per rolling 7-day
 * window ending today (oldest first, so the last entry is the last 7 days).
 * newViewers + returning + regular = every member who viewed that week;
 * followers is the part of them who follow the creator. Same as web.
 */
export interface AudienceWeeks {
  /** First day of each 7-day window, `YYYY-MM-DD`. */
  weeks: string[];
  /** First time viewing any of the creator's posts. */
  newViewers: number[];
  /** Viewed before, but not in 3 of the last 4 weeks. */
  returning: number[];
  /** Viewed in 3 or more of the last 4 weeks, this one included. */
  regular: number[];
  followers: number[];
}

export interface PostEarningsTotals {
  tips: number;
  ppv: number;
  ads: number;
  fractionSales: number;
  gross: number;
  fees: number;
  holders: number;
  net: number;
}

export interface PostEarningsMove {
  kind: "tip" | "ppv" | "ad" | "fraction_sale" | "holders";
  /** Tokens; negative for money out (holder payouts). */
  amount: number;
  at: string;
  from: string | null;
  username: string | null;
  displayName: string | null;
  /** Holder payouts: how many holders shared that earning. */
  holders?: number;
}

/** Money on one post, in tokens. Per-day series line up with `daily.days`. */
export interface PostEarnings {
  totals: PostEarningsTotals;
  daily: { tips: number[]; ppv: number[]; ads: number[]; fractionSales: number[]; fees: number[]; holders: number[] };
  /** Fractions the post is split into. */
  supply: number;
  /** Different people who paid: tipped, unlocked or bought fractions. */
  payers: number;
  moves: PostEarningsMove[];
}

export interface BestTimes {
  days: number;
  total: number;
  /** 7 rows, Sunday first, of 24 hourly counts, in UTC. */
  grid: number[][];
}

export async function getPostStats(tokenId: string | number): Promise<PostStats> {
  const res = await apiClient.get<{ result: PostStats }>(`/post-stats/${encodeURIComponent(String(tokenId))}`, { quiet: true });
  return res.result;
}

export async function getBestTimes(): Promise<BestTimes> {
  const res = await apiClient.get<{ result: BestTimes }>("/post-stats/best-times", { quiet: true });
  return res.result;
}

/**
 * Earnings > Audience: your member viewers per week, new, returning, regular
 * and followers. Null while the server doesn't have it yet.
 */
export async function getMyAudience(timeZone: string, weeks = 12): Promise<AudienceWeeks | null> {
  try {
    const res = await apiClient.get<{ result: AudienceWeeks }>(`/post-stats/audience?tz=${encodeURIComponent(timeZone)}&weeks=${weeks}`, { quiet: true });
    return res?.result?.weeks ? res.result : null;
  } catch (err) {
    const status = (err as { status?: number })?.status;
    if (status === 400 || status === 404) return null;
    throw err;
  }
}

/** Signed in or out: the token goes along when there is one. */
function send(path: "watch-time" | "event", body: Record<string, unknown>, headers?: Record<string, string>): void {
  apiClient.post(`/post-stats/${path}`, body, { quiet: true, timeoutMs: 10_000, ...(headers ? { headers } : {}) }).catch(() => {});
}

async function viewerHeaders(): Promise<Record<string, string>> {
  // Lazy, like the reach beacon: keeps the anon id module out of tests that never save.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { getAnonViewerId } = require("./anonView.service") as typeof import("./anonView.service");
  const viewerId = await getAnonViewerId().catch(() => "");
  return viewerId ? { "x-viewer-id": viewerId } : {};
}

export function sendWatchTime(body: { tokenId: number; sessionId: string; seconds: number; position: number; duration: number; kind?: "read" }): void {
  const versions = shownTestVersion(body.tokenId);
  if (versions.c === undefined && versions.n === undefined) {
    send("watch-time", body);
    return;
  }
  // A post trying several covers or titles counts people, so say which phone this is when signed out.
  void viewerHeaders().then((headers) => send("watch-time", { ...body, ...versions }, headers));
}

export type PostEventType = "share" | "link" | "profile";

export function reportPostEvent(tokenId: string | number | null | undefined, type: PostEventType): void {
  const id = Number(tokenId);
  if (!Number.isInteger(id) || id <= 0) return;
  send("event", { tokenId: id, type });
}

export interface WeekDay {
  /** Local day, `YYYY-MM-DD`. */
  date: string;
  tips: number;
  /** Tokens received in tips; never shown in the iPhone build. */
  tipAmount: number;
  likes: number;
  views: number;
}

export type WeekTotals = Omit<WeekDay, "date">;

export type ActivityMetric = "views" | "likes" | "tips";
export interface ActivityPost {
  tokenId: number;
  name: string;
  postType: string | null;
  views: number;
  likes: number;
  tips: number;
}
export interface MyActivity {
  range: { from: string; to: string };
  previousRange: { from: string; to: string };
  days: Array<WeekDay & { top: Partial<Record<ActivityMetric, number>> }>;
  previousDays: WeekDay[];
  totals: WeekTotals;
  previous: WeekTotals;
  /** Views per local hour (24). */
  viewHours: number[];
  posts: ActivityPost[];
}

/** Views, likes and tips per local day (92 days at most), with the posts behind them. */
export async function getMyActivity(range: { from: string; to: string }, timeZone: string): Promise<MyActivity> {
  const res = await apiClient.get<{ result: MyActivity }>(`/post-stats/activity?from=${range.from}&to=${range.to}&tz=${encodeURIComponent(timeZone)}`, { quiet: true });
  return res.result;
}

/**
 * Someone saved a post's photo. The server counts each person once (signed out:
 * this phone's anonymous id) and skips the creator's own saves.
 */
export function reportPostDownload(tokenId: string | number | null | undefined): void {
  const id = Number(tokenId);
  if (!Number.isInteger(id) || id <= 0) return;
  void (async () => {
    try {
      // Lazy, like the reach beacon: keeps the anon id module out of tests that never save.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { getAnonViewerId } = require("./anonView.service") as typeof import("./anonView.service");
      const viewerId = await getAnonViewerId().catch(() => "");
      await apiClient.post("/post-stats/download", { tokenId: id }, { quiet: true, timeoutMs: 10_000, headers: viewerId ? { "x-viewer-id": viewerId } : {} });
    } catch {
      /* a lost tally, never the viewer's problem */
    }
  })();
}

/** The server's answer to a branded download copy request. */
export type DownloadCopy =
  | { state: "ready"; url: string; bytes: number }
  | { state: "building" }
  /** Gated, missing or the server gave up: the phone makes the copy itself. */
  | { state: "unavailable"; status?: number };

/**
 * Asks the server for the post's ready-made download copy (the video with the
 * creator ending already on it). The first ask starts the build and answers
 * "building"; ask again until it is "ready". Works signed in or out, with the
 * same viewer id as the download tally.
 */
export async function requestDownloadCopy(tokenId: string | number): Promise<DownloadCopy> {
  const id = Number(tokenId);
  if (!Number.isInteger(id) || id <= 0) return { state: "unavailable" };
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { getAnonViewerId } = require("./anonView.service") as typeof import("./anonView.service");
  const viewerId = await getAnonViewerId().catch(() => "");
  try {
    const res = await apiClient.post<{ status?: boolean; state?: string; url?: string; bytes?: number }>(
      "/post-stats/download-copy",
      { tokenId: id },
      { quiet: true, timeoutMs: 15_000, headers: viewerId ? { "x-viewer-id": viewerId } : {} },
    );
    if (res?.state === "ready" && typeof res.url === "string" && res.url) return { state: "ready", url: res.url, bytes: Number(res.bytes) || 0 };
    if (res?.state === "building") return { state: "building" };
    return { state: "unavailable" };
  } catch (error) {
    const status = (error as { status?: number })?.status;
    if (status === 403 || status === 404) return { state: "unavailable", status };
    throw error;
  }
}
