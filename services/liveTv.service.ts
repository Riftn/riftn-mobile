/**
 * Live TV service
 * ===============
 * Native port of web's lib/api/live-tv.ts. Reads verified channels from the
 * shared `tv_channels_verified` table and falls back to parsing the Free-TV
 * M3U8 playlist when the table is empty — same order, same filters, same
 * 5-minute module cache, and the same `report-broken-channel` edge function.
 */
import { supabase } from "./supabase";
import { createLogger } from "../libs/logger";

const log = createLogger("liveTv");

export interface TVChannel {
  id: string;
  name: string;
  logo: string | null;
  category: string;
  streamUrl: string;
  country: string;
  languages: string[];
  /** Movies or Sports when the channel is one; null for everything else. */
  genre: TVGenre | null;
}

export type TVGenre = "movies" | "sports";

/**
 * Filter ids besides 'all' and exact group names: Your channels, and the
 * themes, "@movies", "@sports" or "@theme:<key>". Same ids as web.
 */
export const TV_FILTER_STARRED = "@starred";
export const TV_FILTER_MOVIES = "@movies";
export const TV_FILTER_SPORTS = "@sports";
export const TV_FILTER_THEME_PREFIX = "@theme:";

// Same words as web (src/lib/api/live-tv.ts) and the TV-browser screen, so a
// channel sits in the same row everywhere. A row whose `category` is 'movies'
// or 'sports' was tagged by hand and always wins.
const SPORTS_NAME = /sport|calcio|football|soccer|racing|motori|motor ?trend|motor1|golf|tennis|fight|wrestl|kickbox|boxing|olymp|fishing|outdoor|fuel tv|futbol|fútbol|deport|esport|athlet|cricket|rugby|stadium|poker|billiard|спорт/i;
const MOVIES_NAME = /movie|cinema|ciné|\bcine\b|film|kino|кино|filmes|pel[ií]culas|western|hollywood|bollywood|horror|thriller|comedy|drama/i;

export function channelGenre(name: string, category?: string | null): TVGenre | null {
  const tagged = (category || "").toLowerCase();
  if (tagged === "movies" || tagged === "sports") return tagged;
  if (SPORTS_NAME.test(name)) return "sports";
  if (MOVIES_NAME.test(name)) return "movies";
  return null;
}

export interface TVCategory {
  id: string;
  label: string;
  count: number;
  /** "theme" for the themes (Movies, Music, News...), "country" for places. Pinned filters leave it unset. */
  kind?: "theme" | "country";
}

/** How the theme and country groups are ordered in the filter chooser. */
export type TVFilterSort = "az" | "count";

/** The fixed set of themes the chooser lists, one entry each. */
export type TVTheme =
  | "business" | "entertainment" | "education" | "kids" | "movies"
  | "music" | "news" | "religious" | "sports" | "other";

const THEME_LABELS: Record<TVTheme, string> = {
  business: "Business", entertainment: "Entertainment", education: "Education", kids: "Kids",
  movies: "Movies", music: "Music", news: "News", religious: "Religious", sports: "Sports", other: "Other",
};

// Group names in the channel list that are a genre, not a place, and the theme
// each counts under. Same map as web (src/lib/api/live-tv.ts). "Music;Religious"
// is a theme group when every part is one, and counts under each part's theme.
const THEME_OF_WORD: Record<string, TVTheme> = {
  business: "business",
  entertainment: "entertainment", comedy: "entertainment", series: "entertainment",
  classic: "entertainment", lifestyle: "entertainment", relax: "entertainment",
  culture: "entertainment", cooking: "entertainment", travel: "entertainment",
  shopping: "entertainment", auto: "entertainment", outdoor: "entertainment",
  education: "education", documentaries: "education", science: "education",
  kids: "kids", animation: "kids", family: "kids",
  movies: "movies",
  music: "music",
  news: "news", weather: "news", legislative: "news", public: "news",
  religious: "religious",
  sports: "sports",
  general: "other", undefined: "other", other: "other",
};

function groupParts(group: string): string[] {
  return group.split(";").map((p) => p.replace(/\(.*?\)/g, "").trim().toLowerCase()).filter(Boolean);
}

export function isThemeGroup(group: string): boolean {
  const parts = groupParts(group);
  return parts.length > 0 && parts.every((p) => Object.prototype.hasOwnProperty.call(THEME_OF_WORD, p));
}

/** A channel's themes: its group's themes when the group is a theme group, plus Movies or Sports from its genre. */
export function channelThemes(ch: Pick<TVChannel, "country" | "genre">): Set<TVTheme> {
  const themes = new Set<TVTheme>();
  if (isThemeGroup(ch.country)) for (const p of groupParts(ch.country)) themes.add(THEME_OF_WORD[p]);
  if (ch.genre) themes.add(ch.genre);
  return themes;
}

/** Filter id for a theme. Movies and Sports keep their old ids so saved filters still work. */
export function themeFilterId(theme: TVTheme): string {
  if (theme === "movies") return TV_FILTER_MOVIES;
  if (theme === "sports") return TV_FILTER_SPORTS;
  return TV_FILTER_THEME_PREFIX + theme;
}

/** The theme a filter id stands for, or null when it is not a theme filter. */
export function themeOfFilter(id: string): TVTheme | null {
  if (id === TV_FILTER_MOVIES) return "movies";
  if (id === TV_FILTER_SPORTS) return "sports";
  if (!id.startsWith(TV_FILTER_THEME_PREFIX)) return null;
  const key = id.slice(TV_FILTER_THEME_PREFIX.length);
  return Object.prototype.hasOwnProperty.call(THEME_LABELS, key) ? key as TVTheme : null;
}

/** Themes first, then countries; inside each, A to Z or by channel count. Pinned filters (All, Your channels) stay on top. */
export function sortTVFilterOptions<T extends TVCategory>(options: T[], sort: TVFilterSort): T[] {
  const pinned = options.filter((o) => !o.kind);
  const by = (a: T, b: T) => (sort === "count" && b.count !== a.count
    ? b.count - a.count
    : a.label.localeCompare(b.label, undefined, { sensitivity: "base" }));
  const themes = options.filter((o) => o.kind === "theme").sort(by);
  const countries = options.filter((o) => o.kind === "country").sort(by);
  return [...pinned, ...themes, ...countries];
}

const FREE_TV_PLAYLIST_URL =
  "https://raw.githubusercontent.com/Free-TV/IPTV/master/playlist.m3u8";

/** Strip resolution tags like (720p) from channel names. */
function cleanChannelName(name: string): string {
  return name.replace(/\s*\(\d+p\)/gi, "").trim();
}

const COUNTRY_DISPLAY_OVERRIDES: Record<string, string> = {
  "日本 / Japan": "Japan",
  "News (AR)": "News (Arabic)",
  "News (ES)": "News (Spanish)",
  "Documentaries (EN)": "Documentaries",
  "North Macedonia": "N. Macedonia",
};

let channelsCache: TVChannel[] | null = null;
let cacheTimestamp = 0;
const CACHE_TTL = 5 * 60 * 1000;

/** Reported once per session, as on web. */
const reportedChannels = new Set<string>();

async function fetchVerifiedChannels(): Promise<TVChannel[]> {
  const { data, error } = await supabase
    .from("tv_channels_verified")
    .select("*")
    .eq("is_active", true)
    .order("name");

  if (error) {
    log.warn("database fetch error, will use fallback:", error.message);
    return [];
  }
  if (!data || data.length === 0) return [];

  return (data as any[]).map((row) => {
    const name = cleanChannelName(row.name);
    return {
      id: row.id,
      name,
      logo: row.logo,
      category: row.category,
      streamUrl: row.stream_url,
      country: row.country,
      languages: [],
      genre: channelGenre(name, row.category),
    };
  });
}

function generateIdFromUrl(url: string): string {
  let hash = 0;
  for (let i = 0; i < url.length; i++) {
    hash = (hash << 5) - hash + url.charCodeAt(i);
    hash = hash & hash;
  }
  return `ch-${Math.abs(hash).toString(36)}`;
}

/**
 * Same exclusions as web: DRM (.mpd), embed-only hosts, plain http, and the
 * geo-blocked marker. Only HLS survives, which is what expo-video can play.
 */
function isValidStream(url: string, name: string): boolean {
  const lower = url.toLowerCase();
  if (lower.includes(".mpd")) return false;
  if (lower.includes("youtube.com") || lower.includes("youtu.be")) return false;
  if (lower.includes("twitch.tv")) return false;
  if (lower.includes("dailymotion.com")) return false;
  if (url.startsWith("http://")) return false;
  if (name.includes("Ⓖ")) return false;
  return lower.includes(".m3u8");
}

function parseM3U8Playlist(content: string): TVChannel[] {
  const lines = content.split("\n");
  const channels: TVChannel[] = [];
  const seenUrls = new Set<string>();

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line.startsWith("#EXTINF:")) continue;

    const nameMatch = line.match(/tvg-name="([^"]+)"/);
    const logoMatch = line.match(/tvg-logo="([^"]+)"/);
    const groupMatch = line.match(/group-title="([^"]+)"/);
    const titleMatch = line.match(/,(.+)$/);

    let streamUrl = "";
    for (let j = i + 1; j < lines.length && j < i + 3; j++) {
      const next = lines[j].trim();
      if (next.startsWith("#EXTINF:")) break;
      if (next && !next.startsWith("#")) {
        streamUrl = next;
        break;
      }
    }

    const name = cleanChannelName(nameMatch?.[1] || titleMatch?.[1] || "Unknown Channel");
    if (!streamUrl || seenUrls.has(streamUrl)) continue;
    if (!isValidStream(streamUrl, name)) continue;

    seenUrls.add(streamUrl);
    const groupTitle = groupMatch?.[1] || "Other";

    channels.push({
      id: generateIdFromUrl(streamUrl),
      name: name.trim(),
      logo: logoMatch?.[1] || null,
      category: groupTitle,
      streamUrl,
      country: groupTitle,
      languages: [],
      genre: channelGenre(name),
    });
  }

  return channels;
}

async function fetchFallbackChannels(): Promise<TVChannel[]> {
  const res = await fetch(FREE_TV_PLAYLIST_URL);
  if (!res.ok) throw new Error("Failed to fetch TV channels");
  return parseM3U8Playlist(await res.text());
}

/** The load in flight, shared so the screen's two first reads make one request. */
let channelsLoad: Promise<TVChannel[]> | null = null;

async function fetchAllChannels(): Promise<TVChannel[]> {
  const now = Date.now();
  if (channelsCache && channelsCache.length > 0 && now - cacheTimestamp < CACHE_TTL) {
    return channelsCache;
  }
  if (channelsLoad) return channelsLoad;

  const load = (async () => {
    let channels = await fetchVerifiedChannels();
    if (channels.length === 0) {
      log.info("falling back to raw playlist parsing");
      channels = await fetchFallbackChannels();
    }

    channelsCache = channels;
    cacheTimestamp = now;
    return channels;
  })();
  channelsLoad = load;
  try {
    return await load;
  } finally {
    if (channelsLoad === load) channelsLoad = null;
  }
}

// String.localeCompare sets up a new collator on every call on Hermes; one
// kept collator gives the same order for a fraction of the cost.
let nameCollator: Intl.Collator | null | undefined;
function compareNames(a: string, b: string): number {
  if (nameCollator === undefined) {
    try {
      nameCollator = new Intl.Collator();
    } catch {
      nameCollator = null;
    }
  }
  return nameCollator ? nameCollator.compare(a, b) : a.localeCompare(b);
}

/**
 * Every channel in display order (logos first, then by name), sorted once per
 * loaded list. The sort keeps equal rows in place, so filtering this gives the
 * same rows in the same order as sorting a filtered list, without sorting
 * again on every filter tap and keystroke.
 */
let sortedSource: TVChannel[] | null = null;
let sortedChannels: TVChannel[] = [];
function inDisplayOrder(all: TVChannel[]): TVChannel[] {
  if (sortedSource !== all) {
    sortedChannels = [...all].sort((a, b) => {
      if (a.logo && !b.logo) return -1;
      if (!a.logo && b.logo) return 1;
      return compareNames(a.name, b.name);
    });
    sortedSource = all;
  }
  return sortedChannels;
}

// Region or language code to the country names the channel list uses. Same
// table as web (src/lib/api/live-tv.ts).
const REGION_COUNTRY: Record<string, string> = {
  GB: "UK", US: "USA", AU: "Australia", CA: "Canada", IE: "Ireland", NZ: "New Zealand", IN: "India",
  IT: "Italy", GR: "Greece", HU: "Hungary", TR: "Turkey", ES: "Spain", FR: "France", DE: "Germany",
  NL: "Netherlands", PL: "Poland", PT: "Portugal", BR: "Brazil", RU: "Russia", UA: "Ukraine",
  AE: "United Arab Emirates", SA: "Saudi Arabia", EG: "Egypt", CL: "Chile", AR: "Argentina",
  FI: "Finland", SE: "Sweden", CZ: "Czech Republic", KR: "Korea", JP: "日本 / Japan", AT: "Austria",
  MK: "North Macedonia", AL: "Albania", IQ: "Iraq", QA: "Qatar", IL: "Israel", MX: "Mexico",
};
const LANGUAGE_COUNTRY: Record<string, string> = {
  it: "Italy", el: "Greece", hu: "Hungary", tr: "Turkey", es: "Spain", fr: "France", de: "Germany",
  nl: "Netherlands", pl: "Poland", pt: "Portugal", ru: "Russia", uk: "Ukraine", fi: "Finland",
  sv: "Sweden", cs: "Czech Republic", ko: "Korea", ja: "日本 / Japan", ar: "News (AR)",
};
const ENGLISH_GROUPS = ["News", "UK", "USA", "Australia", "Canada", "Ireland", "Documentaries (EN)", "Business"];

/**
 * Country groups to lead the list for this viewer, best first: where the
 * phone says they are, then groups in a language they read.
 */
export function viewerCountryOrder(languages: readonly string[]): string[] {
  const out: string[] = [];
  const add = (c?: string) => { if (c && !out.includes(c)) out.push(c); };
  for (const tag of languages) {
    const [language, ...rest] = tag.split("-");
    const region = rest.find((part) => /^[A-Za-z]{2}$/.test(part))?.toUpperCase();
    add(region ? REGION_COUNTRY[region] : undefined);
    add(LANGUAGE_COUNTRY[language.toLowerCase()]);
  }
  if (languages.some((tag) => tag.toLowerCase().startsWith("en"))) ENGLISH_GROUPS.forEach(add);
  return out;
}

function viewerLanguages(): string[] {
  try {
    const Localization = require("expo-localization") as typeof import("expo-localization");
    const tags = (Localization.getLocales?.() ?? []).map((l) => l.languageTag).filter(Boolean);
    return tags.length ? tags : ["en"];
  } catch {
    return ["en"];
  }
}

/**
 * Display order with the viewer's own groups first. The sort keeps equal rows
 * in place, so inside a group it is still logos first, then by name.
 */
let viewerSource: TVChannel[] | null = null;
let viewerChannels: TVChannel[] = [];
function inViewerOrder(all: TVChannel[]): TVChannel[] {
  const ordered = inDisplayOrder(all);
  if (viewerSource !== ordered) {
    const order = viewerCountryOrder(viewerLanguages());
    const rank = (c: TVChannel) => {
      const at = order.indexOf(c.country);
      return at < 0 ? order.length : at;
    };
    viewerChannels = [...ordered].sort((x, y) => rank(x) - rank(y));
    viewerSource = ordered;
  }
  return viewerChannels;
}

/**
 * Channels for a filter: 'all', a theme, a group, or "Your channels" (starred,
 * in the order they were starred). All and the themes lead with the viewer's
 * own country and language; then logos first, then by name. Any other id is an
 * exact group, so an old saved filter like "Music;Religious" still works.
 */
export async function getTVChannelsByCountry(
  country: string,
  limit = 50,
  starredIds: string[] = [],
): Promise<TVChannel[]> {
  const all = await fetchAllChannels();
  if (country === TV_FILTER_STARRED) {
    const byId = new Map(all.map((c) => [c.id, c]));
    return starredIds.map((id) => byId.get(id)).filter((c): c is TVChannel => !!c).slice(0, limit);
  }
  const theme = themeOfFilter(country);
  const filtered =
    country === "all"
      ? inViewerOrder(all)
      : theme
        ? inViewerOrder(all).filter((c) => channelThemes(c).has(theme))
        : inDisplayOrder(all).filter((c) => c.country === country);

  return filtered.slice(0, limit);
}

/** Name/country search, ranked exact → prefix → has-logo → alphabetical. */
export async function searchTVChannels(query: string, limit = 50): Promise<TVChannel[]> {
  if (!query.trim()) return getTVChannelsByCountry("all", limit);

  const all = await fetchAllChannels();
  const q = query.toLowerCase();

  // The list is already logos-first then by name, so ranking is one pass into
  // three groups: exact name, name starting with the query, everything else.
  const exact: TVChannel[] = [];
  const starts: TVChannel[] = [];
  const rest: TVChannel[] = [];
  for (const c of inDisplayOrder(all)) {
    const name = c.name.toLowerCase();
    if (!name.includes(q) && !c.country.toLowerCase().includes(q)) continue;
    if (name === q) exact.push(c);
    else if (name.startsWith(q)) starts.push(c);
    else rest.push(c);
  }

  return [...exact, ...starts, ...rest].slice(0, limit);
}

/**
 * Filters with channel counts: All, then the themes (Movies, Sports, Music,
 * News...), then countries, each A to Z. A channel with several themes counts
 * under each. Re-sort with sortTVFilterOptions.
 */
export async function getAvailableCountries(): Promise<TVCategory[]> {
  const all = await fetchAllChannels();
  const counts = new Map<string, number>();
  const themeCounts = new Map<TVTheme, number>();
  for (const c of all) {
    for (const theme of channelThemes(c)) themeCounts.set(theme, (themeCounts.get(theme) || 0) + 1);
    if (!isThemeGroup(c.country)) counts.set(c.country, (counts.get(c.country) || 0) + 1);
  }

  const out: TVCategory[] = [{ id: "all", label: "All", count: all.length }];
  for (const [theme, count] of themeCounts) {
    out.push({ id: themeFilterId(theme), label: THEME_LABELS[theme], count, kind: "theme" });
  }
  for (const [country, count] of counts) {
    out.push({
      id: country,
      label: COUNTRY_DISPLAY_OVERRIDES[country] || country.split(";").join(" · "),
      count,
      kind: "country",
    });
  }
  return sortTVFilterOptions(out, "az");
}

/** Auto-called when playback fails, deduped per session. */
export async function reportBrokenChannel(channelId: string): Promise<void> {
  if (reportedChannels.has(channelId)) return;
  reportedChannels.add(channelId);
  try {
    await supabase.functions.invoke("report-broken-channel", {
      body: { channel_id: channelId },
    });
  } catch (error) {
    log.warn("failed to report broken channel:", error);
  }
}
