/**
 * Whether the Shorts viewer carries on into the newest Shorts once the list it
 * was opened on runs out. Not where the list itself is the point (Following, a
 * playlist, a profile's own posts, Home), nor where it already holds every Short.
 */
export function shortsGoOn(params: {
  sortBy?: string; category?: string; minter?: string; search?: string;
  profileFeed?: unknown; brainrot?: boolean; followingOnly?: boolean; playlist?: unknown; reel?: boolean;
}, home: boolean): boolean {
  if (home || params.followingOnly || params.playlist || params.reel) return false;
  return !!(params.sortBy === "random" || params.category || params.minter || params.search || params.profileFeed || params.brainrot);
}
