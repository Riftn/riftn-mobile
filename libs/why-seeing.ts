/**
 * "Why am I seeing this?" for a post
 * ==================================
 * The feed does not send a reason with each post, so the reasons are read off
 * what the card already knows: the boost slot, who you follow, the tags you
 * follow, the post's own tags, how much attention it has and how new it is.
 * dehub-web src/lib/why-seeing.ts is the same function; keep the two together.
 */

/** What a card hands the menu so it can explain itself. */
export interface WhySignals {
  boosted?: boolean;
  createdAt?: string | null;
  likes?: number | null;
  comments?: number | null;
  views?: number | string | null;
  /** The post's categories, as the feed sends them. */
  categories?: string[] | null;
  /** The author's follower count, when the feed sends it. */
  authorFollowers?: number | null;
}

export type WhyReasonKey =
  | 'boosted'
  | 'following'
  | 'followedTag'
  | 'topic'
  | 'popular'
  | 'newCreator'
  | 'recent'
  | 'discover';

export interface WhyReason {
  key: WhyReasonKey;
  /** Name or #tag the line is about. */
  value?: string;
}

// Letters and digits in any script where the engine can say so (as in
// libs/keyword-filters), Latin plus everything above it otherwise.
const HASHTAG = (() => {
  try {
    return new RegExp("(?:^|[^\\p{L}\\p{N}_&])#([\\p{L}\\p{N}_]{2,40})", "gu");
  } catch {
    return /(?:^|[^A-Za-z0-9_&\u00C0-\uFFFF])#([A-Za-z0-9_\u00C0-\uFFFF]{2,40})/g;
  }
})();

const tagName = (raw: string) => raw.replace(/^#+/, '').trim().toLowerCase().replace(/\s+/g, '');

/** The post's topics, most specific first: its #hashtags, then its categories. At most three. */
export function postTopics(text: string | null | undefined, categories?: string[] | null): string[] {
  const out: string[] = [];
  const add = (raw: string) => {
    const name = tagName(raw);
    if (name.length >= 2 && name.length <= 40 && !out.includes(name)) out.push(name);
  };
  for (const match of (text || '').matchAll(HASHTAG)) add(match[1]);
  for (const c of categories ?? []) if (typeof c === 'string') add(c);
  return out.slice(0, 3);
}

/** "1.2K" and plain numbers alike; anything else is 0. */
function countOf(value: number | string | null | undefined): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : 0;
  if (typeof value !== 'string') return 0;
  const m = value.trim().replace(/,/g, '').match(/^(\d+(?:\.\d+)?)\s*([kmb])?/i);
  if (!m) return 0;
  const n = parseFloat(m[1]);
  const scale = { k: 1e3, m: 1e6, b: 1e9 }[(m[2] || '').toLowerCase() as 'k' | 'm' | 'b'] ?? 1;
  return n * scale;
}

const DAY = 86_400_000;

export function whyReasons(input: {
  signals?: WhySignals | null;
  topics: string[];
  followedTags: string[];
  followingAuthor: boolean | null | undefined;
  authorName?: string | null;
  now?: number;
}): WhyReason[] {
  const s = input.signals ?? {};
  const now = input.now ?? Date.now();
  const reasons: WhyReason[] = [];

  if (s.boosted) reasons.push({ key: 'boosted' });
  if (input.followingAuthor) reasons.push({ key: 'following', value: input.authorName || undefined });

  const followed = input.topics.find((topic) => input.followedTags.includes(topic));
  if (followed) reasons.push({ key: 'followedTag', value: `#${followed}` });
  const other = input.topics.find((topic) => topic !== followed);
  if (other) reasons.push({ key: 'topic', value: `#${other}` });

  const age = s.createdAt ? now - Date.parse(s.createdAt) : NaN;
  const likes = countOf(s.likes);
  const comments = countOf(s.comments);
  const views = countOf(s.views);
  if (likes >= 50 || comments >= 20 || views >= 2000) reasons.push({ key: 'popular' });

  const followers = s.authorFollowers;
  if (!input.followingAuthor && typeof followers === 'number' && followers >= 0 && followers < 100) {
    reasons.push({ key: 'newCreator' });
  }

  // Nothing about you or the post explains it: it came from discovery.
  if (!reasons.some((r) => r.key !== 'popular' && r.key !== 'topic') && !input.followingAuthor) {
    reasons.push({ key: 'discover' });
  }
  if (Number.isFinite(age) && age >= 0 && age < DAY) reasons.push({ key: 'recent' });

  return reasons.slice(0, 4);
}
