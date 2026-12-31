/**
 * Where a view came from, and the reach beacon
 * =============================================
 * Post Info > Reach shows "Where views came from" and "Impressions". Same
 * rules as web (src/lib/view-source.ts):
 *
 *   - an impression is the post being on someone's screen in any list;
 *   - a view is the one view.service already counts, tagged with the place.
 *
 * The place is the screen in front at that moment. A single post's own screen
 * takes the place it was opened from: the screen before it, a push
 * notification, or a link that opened the app.
 *
 * Batched to POST /api/post-stats/reach every few seconds, signed in or out.
 * Never changes a view count; a lost batch only loses a tally.
 */
import { AppState, Linking } from "react-native";
import { shownTestVersion } from "../libs/post-test";

export type ViewSource =
  | "feed"
  | "shorts"
  | "profile"
  | "search"
  | "link"
  | "notification"
  | "chat"
  | "community"
  | "other";

type Surface = ViewSource | "post";

const FEED_SCREENS = new Set(["Home", "Feed", "Explore", "ImageFeed", "Root", "App", "Stages", "Top100", "Cinema", "TV"]);
const POST_SCREENS = new Set([
  "FeedDetail",
  "VideoPlayer",
  "ImageViewer",
  "FullscreenVideo",
  "ShortsViewer",
  "PostResolver",
  "PostResolverNewPost",
  "PostResolverClip",
  "LiveViewer",
]);

/** Which kind of place a screen is. 'post' = a single post's own screen. */
export function surfaceForScreen(name: string | undefined | null): Surface {
  if (!name) return "other";
  if (POST_SCREENS.has(name)) return "post";
  if (FEED_SCREENS.has(name)) return "feed";
  if (name === "Profile" || name === "ProfileTab" || name === "LiveAttendeeProfile") return "profile";
  if (name === "Search") return "search";
  if (name === "Notifications") return "notification";
  if (name === "DM" || name === "Chat" || name === "ChatMedia" || name === "LiveChat") return "chat";
  if (name === "Communities" || name === "CommunityDetail") return "community";
  return "other";
}

let currentScreen: string | null = null;
let currentSurface: Surface | null = null;
let entrySource: ViewSource | null = null;
let pendingEntry: ViewSource | null = null;
let pendingAt = 0;
/** A push tap or link waits this long for its post screen (boot can show Home first). */
const PENDING_MS = 15_000;
let hintsReady = false;

function initEntryHints(): void {
  if (hintsReady) return;
  hintsReady = true;
  try {
    Linking.getInitialURL().then(url => { if (url && /\/(post|posts|video|clip|newpost|moment)\//.test(url)) markNextOpenFrom("link"); }).catch(() => {});
    Linking.addEventListener("url", ({ url }) => {
      if (url && /\/(post|posts|video|clip|newpost|moment)\//.test(url)) markNextOpenFrom("link");
    });
  } catch {
    /* no linking in tests */
  }
}

/** Called on every screen change (see pageView.service). */
export function noteScreen(name: string | undefined | null): void {
  initEntryHints();
  if (!name || name === currentScreen) return;
  const next = surfaceForScreen(name);
  const pending = pendingEntry && Date.now() - pendingAt < PENDING_MS ? pendingEntry : null;
  if (next === "post") {
    if (pending) entrySource = pending;
    else if (currentSurface && currentSurface !== "post") entrySource = currentSurface;
    else if (!currentSurface) entrySource = "link";
    // post → post keeps the place the first one was opened from
    pendingEntry = null;
  } else {
    entrySource = null;
  }
  currentScreen = name;
  currentSurface = next;
}

/** A push tap or an incoming link: the next post screen came from there. */
export function markNextOpenFrom(source: "notification" | "link"): void {
  // A push tap also arrives as a link; the push is the truer answer.
  if (source === "link" && pendingEntry === "notification" && Date.now() - pendingAt < PENDING_MS) return;
  pendingEntry = source;
  pendingAt = Date.now();
}

/** The place a view or impression happening right now came from. */
export function currentViewSource(): ViewSource {
  if (currentSurface === "post") return entrySource ?? "link";
  return currentSurface ?? "feed";
}

// ── Beacon ─────────────────────────────────────────────────────────────────

type Kind = "imp" | "view";
/** `c` and `n`: the cover and title shown, on a post that is trying several. */
interface ReachEvent { t: number; k: Kind; s: ViewSource; c?: number; n?: number }

const FLUSH_MS = 5000;
const MAX_EVENTS = 100;
const queue: ReachEvent[] = [];
const queued = new Set<string>();
let timer: ReturnType<typeof setTimeout> | null = null;
let listening = false;

async function send(events: ReachEvent[]): Promise<void> {
  if (!events.length) return;
  try {
    // Loaded on first send, so lists that import this for impressions don't
    // pull the API client into their module graph (and their tests).
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { apiClient } = require("../libs") as typeof import("../libs");
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { getAnonViewerId } = require("./anonView.service") as typeof import("./anonView.service");
    const viewerId = await getAnonViewerId().catch(() => "");
    await apiClient.post("/post-stats/reach", { events }, { quiet: true, timeoutMs: 10_000, headers: viewerId ? { "x-viewer-id": viewerId } : {} });
  } catch {
    /* a lost tally, never the viewer's problem */
  }
}

export function flushReach(): void {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  while (queue.length) void send(queue.splice(0, MAX_EVENTS));
  queued.clear();
}

function listen(): void {
  if (listening) return;
  listening = true;
  AppState.addEventListener("change", (state) => {
    if (state !== "active") flushReach();
  });
}

/** Count one impression or view of a post at the current place. */
export function queueReach(kind: Kind, tokenId: string | number, source: ViewSource = currentViewSource()): void {
  const t = typeof tokenId === "number" ? tokenId : parseInt(String(tokenId), 10);
  if (!Number.isInteger(t) || t <= 0) return;
  const key = `${kind}:${t}`;
  if (queued.has(key)) return;
  queued.add(key);
  queue.push({ t, k: kind, s: source, ...shownTestVersion(t) });
  listen();
  if (queue.length >= MAX_EVENTS) flushReach();
  else if (!timer) {
    timer = setTimeout(flushReach, FLUSH_MS);
    (timer as unknown as { unref?: () => void }).unref?.();
  }
}

/** Test hook. */
export function __resetViewSource(): void {
  currentScreen = null;
  currentSurface = null;
  entrySource = null;
  pendingEntry = null;
  pendingAt = 0;
  queue.length = 0;
  queued.clear();
  if (timer) clearTimeout(timer);
  timer = null;
}
