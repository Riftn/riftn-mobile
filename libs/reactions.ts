/**
 * Post Reactions
 * ==============
 * Mirror of the API's `config/reactions.ts`. Keep the three copies in sync:
 *   - backend : config/reactions.ts        (source of truth)
 *   - web     : dehubweb/src/lib/reactions.ts
 *   - mobile  : libs/reactions.ts          (this file)
 *
 * WHY REACTIONS AND LIKES COEXIST
 * The API never migrated its boolean vote. Each reaction has a POLARITY, and
 * that polarity is what `totalVotes.for` / `totalVotes.against` and
 * `isLiked` / `isDisliked` keep counting:
 *
 *   positive → isLiked    (like, love, respect, hot, hundred, lol, sad, cry, poo)
 *   negative → isDisliked (dislike)
 *
 * So `likeCount` still means "how many people reacted positively" — it does not
 * turn into a like-only count when someone loves a post. The per-reaction split
 * lives in `reactionCounts` and only decides which icon leads on a card.
 */

import { translateCopy as _translateCopy } from "../i18n/copy";

/** Every reaction, in picker order — also the deterministic tiebreak order. */
export const POST_REACTIONS = [
  "like",
  "love",
  "respect",
  "hot",
  "hundred",
  "lol",
  "sad",
  "cry",
  "poo",
  "dislike",
] as const;

export type PostReaction = (typeof POST_REACTIONS)[number];

/**
 * Reactions that land in `totalVotes.against` (👎, the last pick in the tray).
 *
 * Just the one, since 2026-09-07. 💩 was negative until then and is now an
 * ordinary positive reaction: it was always cast as a joke, but polarity is
 * not a joke — a negative reaction feeds `totalVotes.against` and
 * `totalVoters.against`, which is what the API's downvote-burial filter
 * measures, so two of them dropped a post out of public discovery. The
 * 👎 is the one reaction that means "no".
 */
export const NEGATIVE_REACTIONS: readonly PostReaction[] = ["dislike"] as const;

export const DEFAULT_POSITIVE_REACTION: PostReaction = "like";
export const DEFAULT_NEGATIVE_REACTION: PostReaction = "dislike";

export interface ReactionMeta {
  key: PostReaction;
  label: string;
  emoji: string;
  positive: boolean;
}

const META: Record<PostReaction, ReactionMeta> = {
  like:    { key: "like",    get label() { return _translateCopy("copy.64f915cb8bfc", { defaultValue: "Like" }); },    emoji: "👍", positive: true },
  love:    { key: "love",    get label() { return _translateCopy("copy.9f4024faec10", { defaultValue: "Love" }); },    emoji: "❤️", positive: true },
  respect: { key: "respect", get label() { return _translateCopy("copy.23e2e7fc9b2d", { defaultValue: "Respect" }); }, emoji: "✊", positive: true },
  hot:     { key: "hot",     get label() { return _translateCopy("copy.0ec53894d032", { defaultValue: "Hot" }); },     emoji: "🔥", positive: true },
  hundred: { key: "hundred", label: "100",     emoji: "💯", positive: true },
  lol:     { key: "lol",     label: "LOL",     emoji: "😂", positive: true },
  sad:     { key: "sad",     get label() { return _translateCopy("copy.3ba6f1aeede1", { defaultValue: "Sad" }); },     emoji: "😢", positive: true },
  cry:     { key: "cry",     get label() { return _translateCopy("copy.4d21bead5362", { defaultValue: "Crying" }); },  emoji: "😭", positive: true },
  poo:     { key: "poo",     get label() { return _translateCopy("copy.03aff651969d", { defaultValue: "Poo" }); },     emoji: "💩", positive: true },
  dislike: { key: "dislike", get label() { return _translateCopy("copy.119cec414af5", { defaultValue: "Dislike" }); }, emoji: "👎", positive: false },
};

/** Ordered metadata for the picker tray. */
export const REACTION_LIST: ReactionMeta[] = POST_REACTIONS.map((key) => META[key]);

/**
 * The picker's two halves.
 *
 * Both live in the one tray behind the thumbs-UP — there is no separate
 * thumbs-down button any more. The tray lists every positive face first, a
 * divider, then the negatives (just 👎), so "no" is still one deliberate pick
 * away rather than a button sitting beside every post.
 *
 * Derived from POST_REACTIONS so both halves keep the canonical order and a
 * new reaction lands on the right side of the divider without a second edit.
 */
export const POSITIVE_REACTION_LIST: ReactionMeta[] = REACTION_LIST.filter((r) => r.positive);
export const NEGATIVE_REACTION_LIST: ReactionMeta[] = REACTION_LIST.filter((r) => !r.positive);

/** Tray order: every positive reaction, then every negative one (👎 last). */
// The heart is the base reaction, so the tray no longer offers the 👍; older
// likes stay counted and undoable.
export const TRAY_REACTION_LIST: ReactionMeta[] = [...POSITIVE_REACTION_LIST.filter((r) => r.key !== "like"), ...NEGATIVE_REACTION_LIST];

/**
 * Past-tense verb phrase for notification copy ("Ada loved your post").
 * Mirrors the API's REACTION_VERBS so a locally-rendered fallback reads the
 * same as the server-rendered `content`.
 */
export const REACTION_VERBS: Record<PostReaction, string> = {
  like: "liked",
  love: "loved",
  respect: "respected",
  hot: "thinks 🔥 of",
  hundred: "gave 💯 to",
  lol: "laughed at",
  sad: "felt sad about",
  cry: "cried at",
  poo: "pooed on",
  dislike: "disliked",
};

export function reactionMeta(reaction: PostReaction): ReactionMeta {
  return META[reaction];
}

export function isPositiveReaction(reaction: PostReaction): boolean {
  return META[reaction].positive;
}

const REACTION_SET = new Set<string>(POST_REACTIONS);

/** Coerce an untrusted API value to a reaction, or null. */
export function asReaction(value: unknown): PostReaction | null {
  if (typeof value !== "string") return null;
  const key = value.trim().toLowerCase();
  return REACTION_SET.has(key) ? (key as PostReaction) : null;
}

export type ReactionCounts = Partial<Record<PostReaction, number>>;

/**
 * The single reaction a card's thumbs-up wears.
 *
 * One glyph, never a row of them: the button stands for the post's reaction as
 * a whole, so it shows whichever reaction has the most — ties broken by
 * POST_REACTIONS order, which is why a post split evenly between 👍 and ❤️
 * still reads as a like.
 *
 * Two rules sit on top of the count:
 *
 * 1. **The viewer's own reaction wins.** Seeing your 😂 on the post you laughed
 *    at is what tells you the reaction registered; the crowd's pick is the
 *    fallback, not the override.
 * 2. **Negative reactions never lead.** Only the viewer's own 👎 is drawn on
 *    the thumb (see `resolveThumbReaction`); the crowd's is anonymous.
 *
 * Null means "draw the plain thumbs-up icon" — returned both when no positive
 * reaction leads and when the leader is a plain like, since the icon is already
 * that reaction's glyph.
 *
 * Whatever this returns is also what a tap on the thumb casts — the glyph and
 * the vote are one promise, kept in `reactionForTap`.
 */
export function resolveLeadReaction(
  counts: ReactionCounts | null | undefined,
  myReaction?: PostReaction | null,
): PostReaction | null {
  const own = myReaction && isPositiveReaction(myReaction) ? myReaction : null;
  const lead = own ?? topPositiveReaction(counts);
  return lead && lead !== DEFAULT_POSITIVE_REACTION ? lead : null;
}

/**
 * The glyph the single thumb wears, including a downvote.
 *
 * With the thumbs-down gone, the thumbs-up is the only place a viewer's 👎 can
 * show that it landed — so their own negative reaction is drawn on it (and a
 * tap takes it back off, see `reactionForTap`). Your own reaction always
 * wins. Without one, a post whose dislikes outnumber its likes wears 👎 and
 * `resolveThumbCount` shows the dislike total. A tap is unaffected: with
 * nothing held it still casts the positive lead.
 *
 * Null means "draw the plain thumbs-up icon".
 */
export function resolveThumbReaction(
  counts: ReactionCounts | null | undefined,
  myReaction?: PostReaction | null,
): PostReaction | null {
  if (myReaction && !isPositiveReaction(myReaction)) return myReaction;
  if (!myReaction && dislikesOutnumberLikes(counts)) return DEFAULT_NEGATIVE_REACTION;
  return resolveLeadReaction(counts, myReaction);
}

/**
 * True when a post's dislikes outnumber every positive reaction combined.
 * A tie stays with the likes.
 */
export function dislikesOutnumberLikes(counts: ReactionCounts | null | undefined): boolean {
  if (!counts) return false;
  let likes = 0;
  let dislikes = 0;
  for (const key of POST_REACTIONS) {
    const value = Math.max(0, counts[key] ?? 0);
    if (isPositiveReaction(key)) likes += value;
    else dislikes += value;
  }
  return dislikes > likes;
}

/** The displayed total follows the polarity of the thumb's visible reaction. */
export function resolveThumbCount(
  likeCount: number,
  dislikeCount: number,
  thumbReaction: PostReaction | null | undefined,
): number {
  return thumbReaction && !isPositiveReaction(thumbReaction) ? dislikeCount : likeCount;
}

/** Most-used positive reaction, ties broken by picker order. */
function topPositiveReaction(counts: ReactionCounts | null | undefined): PostReaction | null {
  if (!counts) return null;
  let top: PostReaction | null = null;
  let best = 0;
  for (const key of POST_REACTIONS) {
    if (!isPositiveReaction(key)) continue;
    const value = counts[key] ?? 0;
    if (value > best) {
      best = value;
      top = key;
    }
  }
  return top;
}

/**
 * The reaction a plain tap on a thumb casts.
 *
 * The thumbs-up wears whatever `resolveLeadReaction` picks, so a tap has to
 * send that same reaction: a post leading with 🔥 draws a 🔥 thumb, and tapping
 * it must react 🔥 — casting a 👍 the viewer never chose makes the button lie
 * about what it does. The plain 👍 is only the fallback, for a thumb that is
 * drawing the plain icon because nothing leads.
 *
 * Re-sending the reaction the viewer already holds is what the server reads as
 * "remove it", so this doubles as the un-react path — tapping the thumb clears
 * a 🔥 the same way it clears a 👍, rather than downgrading it to a like. That
 * includes a held 👎: the thumb wears it, so a tap on the thumb takes it back.
 *
 * `positive: false` is the explicit downvote (the comment menu's "Dislike"
 * row, a screen-reader action): it always means a plain dislike, cast or
 * toggled off.
 */
export function reactionForTap(
  positive: boolean,
  myReaction: PostReaction | null | undefined,
  counts?: ReactionCounts | null,
): PostReaction {
  const held = myReaction ?? null;
  if (!positive) return DEFAULT_NEGATIVE_REACTION;
  if (held) return held;
  return resolveLeadReaction(counts, held) ?? DEFAULT_POSITIVE_REACTION;
}

/**
 * Apply a reaction change to a counts map. Pure, so the optimistic UI and the
 * engagement overlay derive the same numbers from the same inputs. `previous`
 * is the reaction being replaced (null when the user had none) and `next` the
 * new one (null when toggling off).
 *
 * `weight` is the reactor's badge multiplier — the server moves both the
 * headline count and the per-reaction split by it, so a tray that moved by one
 * while the headline moved by three would visibly disagree with itself. It is
 * one reaction either way; the weight is only what that reaction counts for.
 * Dislikes are the exception: they always display as one.
 */
export function applyReactionDelta(
  counts: ReactionCounts | null | undefined,
  previous: PostReaction | null,
  next: PostReaction | null,
  weight = 1,
): ReactionCounts {
  const result: ReactionCounts = { ...(counts ?? {}) };
  if (previous === next) return result;
  const by = Number.isFinite(weight) ? Math.max(1, Math.floor(weight)) : 1;
  // A dislike always shows as one. Its badge weight still counts toward
  // moderation on the server, it just is not what the post displays.
  const shown = (reaction: PostReaction) => (isPositiveReaction(reaction) ? by : 1);
  if (previous) result[previous] = Math.max(0, (result[previous] ?? 0) - shown(previous));
  if (next) result[next] = (result[next] ?? 0) + shown(next);
  return result;
}

/**
 * Seed a counts map for a post the API has no per-reaction data for yet.
 *
 * Every vote cast before multi-reaction shipped is a bare boolean, so a busy
 * old post arrives with `totalVotes: { for: 140 }` and no `reactionCounts` —
 * showing "no reactions" there would be wrong. Attributing that history to
 * like/dislike is what those votes actually were, and matches how the API
 * seeds the same map on its first write.
 */
export function seedReactionCounts(likeCount: number, dislikeCount: number): ReactionCounts {
  const seeded: ReactionCounts = {};
  if (likeCount > 0) seeded.like = likeCount;
  if (dislikeCount > 0) seeded.dislike = dislikeCount;
  return seeded;
}

/** The viewer's reaction on an API-shaped post, falling back to the polarity flags. */
export function resolveMyReaction(item: any): PostReaction | null {
  const explicit = asReaction(item?.myReaction);
  if (explicit) return explicit;
  // Pre-reaction API build, or a vote cast before the feature existed.
  if (item?.isLiked === true) return "like";
  if (item?.isDisliked === true) return "dislike";
  return null;
}

/**
 * A count that may arrive as a number, an ARRAY of voters (legacy `likes`
 * rows), or not at all. Mirrors web's toCount — using `||` here dropped a
 * legitimate `totalVotes.for` of 0 through to the legacy fields, and an
 * array-valued `likes` failed the `> 0` seed test entirely.
 */
export function toCount(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (Array.isArray(value)) return value.length;
  return undefined;
}

/** Positive-polarity total for an API-shaped post — same chain web uses. */
export function resolveLikeCount(item: any): number {
  return toCount(item?.totalVotes?.for) ?? toCount(item?.likes) ?? toCount(item?.like_count) ?? 0;
}

/** Negative-polarity total for an API-shaped post. */
export function resolveDislikeCount(item: any): number {
  return toCount(item?.totalVotes?.against) ?? toCount(item?.dislikes) ?? toCount(item?.dislike_count) ?? 0;
}

/** True when two counts maps hold the same non-zero entries. */
function sameCounts(a: ReactionCounts, b: ReactionCounts): boolean {
  const keys = POST_REACTIONS.filter((key) => (a[key] ?? 0) > 0 || (b[key] ?? 0) > 0);
  return keys.every((key) => (a[key] ?? 0) === (b[key] ?? 0));
}

/**
 * Stretch or shrink a stored per-reaction split until its sums match the
 * like/dislike counts the card displays.
 *
 * `totalVotes` and `reactionCounts` are written together by the vote
 * endpoints, but hand edits (the admin panel sets `totalVotes.for` directly)
 * and rows predating reactionCounts leave the split disagreeing with the
 * headline — a post showing 97 likes whose tray only accounts for 30. The
 * headline is the number people see and argue about, so it wins and the
 * distribution is scaled to fit it.
 *
 * Scaling keeps whatever shape the real reactions had (4×👍 +1×❤️ against a
 * target of 10 becomes 8×👍 +2×❤️, not 10×👍). Mirrors web's
 * `reconcileReactionCounts` and the API's `config/reactions.ts` exactly —
 * largest-remainder rounding with POST_REACTIONS order as the tiebreak — so
 * every client derives identical numbers from the same row.
 */
export function reconcileReactionCounts(
  likeCount: number,
  dislikeCount: number,
  stored?: ReactionCounts | null,
): ReactionCounts {
  const source: ReactionCounts = stored && typeof stored === "object" ? stored : {};
  const result: ReactionCounts = {};

  const applySide = (positive: boolean, targetRaw: number) => {
    const target = Math.max(0, Math.floor(Number(targetRaw) || 0));
    if (target === 0) return;

    const entries = POST_REACTIONS.filter((key) => isPositiveReaction(key) === positive)
      .map((key) => ({ key, count: Math.max(0, Math.floor(source[key] ?? 0)) }))
      .filter((entry) => entry.count > 0);

    // Sum the FLOORED entries, not the raw stored values. Summing raw values
    // meant a fractional count like `{ like: 0.5 }` produced sum = 0.5, which
    // is neither 0 nor the target — so both early branches were skipped while
    // `entries` was empty (0.5 floors to 0 and is filtered out). The loop then
    // evaluated `fractional[0 % 0]`, i.e. `fractional[NaN]`, and threw
    // `Cannot read properties of undefined` inside render. Flooring first is
    // also exactly what the API's copy does, so all three agree on this input
    // instead of two of them crashing.
    const sum = entries.reduce((total, entry) => total + entry.count, 0);
    if (sum === 0) {
      // No shape to keep on this side — attribute the whole total to the
      // side's default reaction, same rule seeding uses for legacy votes.
      result[positive ? DEFAULT_POSITIVE_REACTION : DEFAULT_NEGATIVE_REACTION] = target;
      return;
    }
    if (sum === target) {
      // Already agrees; serve the stored numbers untouched.
      for (const entry of entries) result[entry.key] = entry.count;
      return;
    }

    let allocated = 0;
    const fractional: Array<{ key: PostReaction; fraction: number }> = [];
    for (const entry of entries) {
      const exact = (entry.count * target) / sum;
      const base = Math.floor(exact);
      allocated += base;
      result[entry.key] = base;
      fractional.push({ key: entry.key, fraction: exact - base });
    }
    fractional.sort(
      (a, b) => b.fraction - a.fraction || POST_REACTIONS.indexOf(a.key) - POST_REACTIONS.indexOf(b.key),
    );
    let remainder = target - allocated;
    let index = 0;
    while (remainder > 0) {
      const key = fractional[index % fractional.length].key;
      result[key] = (result[key] ?? 0) + 1;
      remainder--;
      index++;
    }
  };

  applySide(true, likeCount);
  applySide(false, dislikeCount);
  return result;
}

const seededCounts = new WeakMap<object, { like: number; dislike: number; counts: ReactionCounts }>();

/**
 * Per-reaction tally for an API-shaped post.
 *
 * A stored breakdown is served scaled to the polarity counts, not raw: the
 * card's like count comes from `totalVotes` while the tray's breakdown comes
 * from `reactionCounts`, and the two can disagree on hand-edited rows. Without
 * the reconcile this screen showed a different tray total than web did for the
 * same post. Falls back to seeding when there is no breakdown at all.
 */
export function resolveReactionCounts(item: any): ReactionCounts {
  const stored = item?.reactionCounts as ReactionCounts | undefined;
  if (stored && Object.values(stored).some((value) => (value ?? 0) > 0)) {
    const reconciled = reconcileReactionCounts(resolveLikeCount(item), resolveDislikeCount(item), stored);
    // Hand back the item's OWN object when the reconcile changed nothing.
    //
    // This runs once per render per mounted card (engagementCache.fromItem ->
    // useEngagement), and its result is a prop on the memoised FeedActionBar
    // and a dependency of the reaction callbacks above it. A freshly allocated
    // object every time means that memo can never bail out and those callbacks
    // are new on every render — on a feed with six lists mounted over the same
    // posts. Since the server-side split now agrees with the headline on every
    // row, the reconcile is a no-op on effectively all real data, so this is
    // the normal path rather than an optimisation for a rare case.
    return sameCounts(reconciled, stored) ? stored : reconciled;
  }
  // The same identity rule for a post with no breakdown, which is every post
  // nobody has reacted to yet: keep one seeded map per post object and hand it
  // back until the counts move.
  const like = resolveLikeCount(item);
  const dislike = resolveDislikeCount(item);
  if (!item || typeof item !== "object") return seedReactionCounts(like, dislike);
  const kept = seededCounts.get(item);
  if (kept && kept.like === like && kept.dislike === dislike) return kept.counts;
  const counts = seedReactionCounts(like, dislike);
  seededCounts.set(item, { like, dislike, counts });
  return counts;
}

/**
 * The reaction this viewer holds on a post right now.
 *
 * `myReaction` is missing on rows that only carry the old boolean flags
 * (isLiked / isDisliked), and on overlays written before reactions existed.
 * Reading only `myReaction` there treats a liked post as un-liked: the tap
 * then adds a like the client already shows while the server, which does hold
 * one, takes it off. The heart stays red, the count jumps, and every later tap
 * lands the opposite way. Fall back to the flags so both sides agree.
 */
export function heldReaction(
  myReaction: PostReaction | null | undefined,
  liked: boolean | null | undefined,
  disliked: boolean | null | undefined,
): PostReaction | null {
  if (myReaction) return myReaction;
  if (liked) return "like";
  if (disliked) return "dislike";
  return null;
}

/**
 * What the server says the viewer holds after a vote or reaction request, or
 * undefined when the answer does not say. `/react` sends `currentReaction`;
 * `/request_vote` only sends `currentVote` (true / false / null), which maps
 * back to the reaction that was sent when the polarity matches.
 */
export function settledReaction(res: unknown, sent: PostReaction): PostReaction | null | undefined {
  const r = (res && typeof res === "object" ? ((res as any).result && typeof (res as any).result === "object" ? (res as any).result : res) : null) as any;
  if (!r) return undefined;
  if (r.currentReaction === null) return null;
  if (typeof r.currentReaction === "string" && (POST_REACTIONS as readonly string[]).includes(r.currentReaction)) return r.currentReaction as PostReaction;
  if (r.currentVote === null) return null;
  if (r.currentVote === true) return isPositiveReaction(sent) ? sent : "like";
  if (r.currentVote === false) return isPositiveReaction(sent) ? "dislike" : sent;
  return undefined;
}

// Preserve the exact reaction for undo, including older boolean-only likes.
export function heartTapReaction(
  preferred: boolean,
  held: PostReaction | null | undefined,
  liked: boolean,
  disliked: boolean,
): PostReaction | null {
  if (!preferred || disliked || (held && held !== "like" && held !== "love")) return null;
  return held ?? (liked ? "like" : "love");
}
