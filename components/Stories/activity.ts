import type { TFunction } from "i18next";
import type { CommunityEvent } from "../../services/events.service";
import { appLocale } from "../../libs/date.util";
import shortTags from "./short-tags.json";

export const RIFTN_ACCOUNT = "0x06da979225262715ed57449d0573329a1e685140";
export type ActivityKind = "moment" | "stage" | "stream" | "lobby" | "scheduledStage" | "scheduledLive" | "replay" | "mint" | "event" | "post" | "tv" | "square";
/** Words and rings per kind, [on dark, on light]: Stage and Lobby sit far apart.
 * Greys and whites are hsla so the System Light tone pass leaves them alone. */
export const colors = {
  moment: ["#7db4ff", "#1254b8"], stage: ["#b79bff", "#5b21b6"], stream: ["#ff7385", "#b3142c"],
  lobby: ["#4ade80", "#126b32"], scheduledStage: ["#b79bff", "#5b21b6"], scheduledLive: ["#ff7385", "#b3142c"],
  replay: ["hsla(220,16%,82%,1)", "hsla(219,10%,32%,1)"], mint: ["#ffd15c", "#7a5200"], event: ["#ffa24d", "#a34508"], post: ["hsla(0,0%,100%,1)", "hsla(240,8%,7%,1)"],
  tv: ["#2fd9ec", "#0b6375"], square: ["#ff7ad9", "#a3126f"],
};

/** The tag's fill and its ink: [fill on dark, ink on dark, fill on light, ink on light]. */
const STAGE = ["#7c3aed", "hsla(0,0%,100%,1)", "#6d28d9", "hsla(0,0%,100%,1)"];
const LIVE = ["#e0243f", "hsla(0,0%,100%,1)", "#d31c37", "hsla(0,0%,100%,1)"];
export const tagFills = {
  moment: ["#1d6ff0", "hsla(0,0%,100%,1)", "#1463dc", "hsla(0,0%,100%,1)"], stage: STAGE, stream: LIVE,
  lobby: ["#1fc55b", "hsla(240,14%,5%,1)", "#127a37", "hsla(0,0%,100%,1)"], scheduledStage: STAGE, scheduledLive: LIVE,
  replay: ["hsla(220,16%,82%,1)", "hsla(240,14%,5%,1)", "hsla(220,9%,37%,1)", "hsla(0,0%,100%,1)"], mint: ["#ffc21a", "hsla(240,14%,5%,1)", "#ffc21a", "hsla(240,14%,5%,1)"],
  event: ["#ff8a1f", "hsla(240,14%,5%,1)", "#c2540a", "hsla(0,0%,100%,1)"], post: ["hsla(0,0%,100%,1)", "hsla(240,14%,5%,1)", "hsla(240,8%,7%,1)", "hsla(0,0%,100%,1)"],
  tv: ["#19cbe0", "hsla(240,14%,5%,1)", "#0b6e82", "hsla(0,0%,100%,1)"], square: ["#ff6ad5", "hsla(240,14%,5%,1)", "#b3147a", "hsla(0,0%,100%,1)"],
};

/** Later or already over: a soft tag instead of a solid one. */
export const isSoftTag = (kind: ActivityKind) => kind === "event" || kind === "replay" || kind.startsWith("scheduled");

/** The word on the tag. */
export const tagWord = (kind: ActivityKind, t: TFunction) =>
  kind === "moment" ? t("stories.play.story", { defaultValue: "Story" }) : activityLabel(kind, t);

/** The word under a face: one that fits there in every language (checked by shortTags.test.ts). */
export function shortTag(kind: ActivityKind, language?: string) {
  const words: Record<string, Record<string, string>> = shortTags;
  const code = (language ?? "en").replace(/-/g, "_").toLowerCase();
  const key = kind === "scheduledStage" ? "stage" : kind === "scheduledLive" ? "stream" : kind;
  return (words[code] ?? words[code.split("_")[0]] ?? words.en)[key];
}

/** Time left in one short unit: 2d, 1d, 24h, 59m, then seconds in the last minute. */
export function timeLeft(at: string, now: number) {
  const s = Math.max(0, Math.ceil((Date.parse(at) - now) / 1000));
  if (!Number.isFinite(s)) return "";
  if (s < 60) return s + "s";
  if (s < 3600) return Math.floor(s / 60) + "m";
  // Days hand over to hours at 24h, so it reads 1d, 24h, 23h.
  return s < 90000 ? Math.floor(s / 3600) + "h" : Math.floor(s / 86400) + "d";
}

export function activityLabel(kind: ActivityKind, t: TFunction) {
  switch (kind) {
    case "moment": return t("stories.spot.oneMoment", { defaultValue: "1 story" });
    case "stage": case "scheduledStage": return t("profile.gridCard.stage", { defaultValue: "Stage" });
    case "stream": case "scheduledLive": return t("stages.tabLive", { defaultValue: "Live" });
    case "lobby": return t("arcade.lobbyLabel", { defaultValue: "Lobby" });
    case "replay": return t("stories.activity.replay", { defaultValue: "Replay" });
    case "mint": return t("nftPro.kindMint", { defaultValue: "Mint" });
    case "event": return t("profile.gridCard.event", { defaultValue: "Event" });
    case "tv": return t("tv.title", { defaultValue: "TV" });
    case "square": return shortTag("square", appLocale());
    case "post": return t("welcome.topic.news", { defaultValue: "News" });
  }
}

const steps = [
  [525600, "year", "y"], [43200, "month", "mo"], [10080, "week", "w"], [1440, "day", "d"], [60, "hour", "h"], [1, "minute", "m"],
] as const;

/** How long ago in one short unit: 59m, 2h, 3d, 1w, 1mo. */
export function elapsed(at?: string | null) {
  const age = Math.floor((Date.now() - Date.parse(at || "")) / 60000);
  if (!Number.isFinite(age) || age < 0) return "";
  const [size, unit, short] = steps.find(step => age >= step[0]) ?? steps[5];
  const n = Math.max(1, Math.floor(age / size));
  if (typeof Intl.RelativeTimeFormat !== "function") return n + short;
  return formatFor("ago", () => new Intl.RelativeTimeFormat(appLocale(), { style: "narrow" })).format(-n, unit);
}

// Every tile asks on every draw, and making a formatter costs far more than using one.
const formats = new Map<string, Intl.RelativeTimeFormat | Intl.DateTimeFormat>();
function formatFor<T extends Intl.RelativeTimeFormat | Intl.DateTimeFormat>(use: string, make: () => T): T {
  // The time zone too: a formatter keeps the one it was made in.
  const key = `${use}|${appLocale()}|${new Date().getTimezoneOffset()}`;
  let format = formats.get(key) as T | undefined;
  if (!format) formats.set(key, format = make());
  return format;
}

export interface Extra {
  kind: Exclude<ActivityKind, "moment" | "stage" | "stream" | "lobby" | "tv" | "square">;
  id: string;
  wallet: string;
  name: string;
  avatar?: string | null;
  at: string;
  detail?: string;
  open: () => void;
  /** Picture and title for its page in the Moments viewer. */
  cover?: string | null;
  title?: string | null;
  /** Post behind it, for the heart and "Go to post". */
  tokenId?: string | null;
  openPost?: () => void;
  /** What its page plays or shows (concept 12-21). */
  replayUrl?: string | null;
  price?: string | null;
  chain?: string | null;
  /** The minted item, to make an offer on it over its page. */
  nft?: { chainId: number; contract: string; tokenId: string };
  views?: number | null;
  /** Its page on riftn.com, for Share. */
  path?: string;
  place?: string | null;
  going?: number;
  /** Paid events can't be joined with one tap. */
  rsvpOpen?: boolean;
  /** The event itself, to open its details over the page. */
  event?: CommunityEvent;
  text?: string | null;
  video?: string | null;
}

/** Row order: whatever is closest to now, so "5m ago" and "in 10m" both beat yesterday. */
export function byLatest(now: number) {
  const gap = (row: { at?: string | null }) => {
    const at = Date.parse(row.at || "");
    return Number.isFinite(at) ? Math.abs(now - at) : Infinity;
  };
  return (a: { at?: string | null }, b: { at?: string | null }) => {
    const x = gap(a), y = gap(b);
    return x === y ? 0 : x - y;
  };
}

/** A replay leaves the row a day after its live ended, like a Moment does. */
const REPLAY_MS = 24 * 60 * 60 * 1000;

export function rankActivity(rows: Extra[], now: number) {
  const seen = new Set<string>();
  const upcoming = (row: Extra) => row.kind === "event" || row.kind.startsWith("scheduled");
  return rows.filter(row => {
    const at = Date.parse(row.at);
    return row.wallet && row.id && (upcoming(row) ? at > now : at <= now) && (row.kind !== "replay" || now - at < REPLAY_MS);
  }).sort(byLatest(now))
    .filter(row => {
      const key = row.kind + ":" + row.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

export function detailOf(row: Extra) {
  if (row.detail) return row.detail;
  if (row.kind !== "event" && !row.kind.startsWith("scheduled")) return elapsed(row.at);
  const date = new Date(row.at);
  if (Number.isNaN(date.getTime())) return "";
  const today = date.toDateString() === new Date().toDateString();
  return formatFor(today ? "today" : "day", () => new Intl.DateTimeFormat(appLocale(), {
    ...(today ? {} : { weekday: "short" as const }),
    hour: "numeric", minute: "2-digit",
  })).format(date);
}
