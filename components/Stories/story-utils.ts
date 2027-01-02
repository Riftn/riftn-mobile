import type { ShelfEntry, StoryAuthor, StoryItem } from "../../services/stories.service";
import { getAvatarUrl } from "../../libs/misc";
import i18n from "i18next";
import { personName } from "../../libs/person-name";

// One answer per language: building an Intl formatter is slow on Hermes, and
// the viewer asks for this word on every tick of a fresh moment. null = the
// phone has no word for it (or no RelativeTimeFormat), so the app's copy is used.
const nowWords = new Map<string, string | null>();

/** The reader's word for "now" (şimdi, ahora...), straight from the phone's locale data. */
function nowWord(): string {
  const lang = (i18n.language || "en").replace("_", "-");
  if (lang !== "en") {
    let word = nowWords.get(lang);
    if (word === undefined) {
      try {
        word = new Intl.RelativeTimeFormat(lang, { numeric: "auto" }).format(0, "second");
      } catch {
        // Hermes builds can omit RelativeTimeFormat; use the app's own copy.
        word = null;
      }
      nowWords.set(lang, word);
    }
    if (word !== null) return word;
  }
  return i18n.t("stories.now", { defaultValue: "now" });
}

/**
 * "3m", "5h": how long ago, in the short form the shelf, viewer and comments
 * use, in the reader's language ("3 dk", "5 sa", "şimdi" in Turkish).
 */
export function ageLabel(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "";
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return nowWord();
  const m = Math.floor(s / 60);
  if (m < 60) return i18n.t("comments.timeMinutes", { count: m, defaultValue: "{{count}}m" });
  if (m < 24 * 60) return i18n.t("comments.timeHours", { count: Math.floor(m / 60), defaultValue: "{{count}}h" });
  return i18n.t("communities.time.days", { count: Math.floor(m / 1440), defaultValue: "{{count}}d" });
}

/**
 * The viewer's full line: "now", "5h ago", and from a day on "1 day ago",
 * "2 days ago", so an archived moment never reads "30h ago".
 */
export function momentAge(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return "";
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return nowWord();
  if (s >= 86_400) return i18n.t("comments.daysAgo", { count: Math.floor(s / 86_400) });
  return i18n.t("stories.agoLabel", { time: ageLabel(iso, now), defaultValue: "{{time}} ago" });
}

/** Newest first, whichever way a list came in. */
export const newestFirst = (a: StoryItem, b: StoryItem) => Date.parse(b.createdAt) - Date.parse(a.createdAt);

/** Moments that can be watched (ready and with a picture), in playing order. */
export const playable = (items: StoryItem[]) => items.filter((i) => i.status === "ready" && (i.mediaUrl || i.posterUrl)).sort((a, b) => newestFirst(b, a));

/** Where to start someone's moments: the first one not watched yet. */
export function startIndex(entry: ShelfEntry): number {
  // What the tile showed leads. A live, mint or replay in front is where to start.
  if (entry.items[0]?.activity) return 0;
  const i = entry.items.findIndex((x) => !x.activity && !x.viewed);
  return i >= 0 ? i : 0;
}

export const nameOf = (a: StoryAuthor) => personName(a);

export function avatarOf(a: StoryAuthor, size = 48): string | null {
  if (!a.avatarImageUrl) return null;
  return a.avatarImageUrl.startsWith("http") ? a.avatarImageUrl : getAvatarUrl(a.avatarImageUrl, size) ?? null;
}
