type Rated = { contentRating?: unknown };
type HomePost = Rated & {
  stream?: Rated;
  quotedPost?: Rated;
  quoteRevoked?: boolean;
};

// Recheck the original row on every cache read, before deriving any previews.
// Older posts have no rating. An opt-in applies only to the mature rating.
export function homePostVisible(value: unknown, allowMature: boolean): boolean {
  const post = value as HomePost | null;
  if (!post) return false;
  const allowed = (rating: unknown) => rating == null || rating === 'safe' || rating === 'general'
    || (rating === 'mature' && allowMature === true);
  return allowed(post.contentRating) && allowed(post.stream?.contentRating)
    && (post.quoteRevoked === true || allowed(post.quotedPost?.contentRating));
}

// Object spreads retain the confirmation across unrelated profile patches.
// JSON storage drops it, so restoring a profile cannot authorize a preview.
export const homeMatureConfirmed = Symbol('homeMatureConfirmed');

export function confirmedHomePreference(user: { showMatureContent?: boolean; [homeMatureConfirmed]?: boolean } | null): boolean {
  return user?.showMatureContent === true && user[homeMatureConfirmed] === true;
}
