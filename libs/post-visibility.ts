export type PostVisibility = "public" | "followers" | "direct" | "self" | "lists";

/**
 * Who new posts go to when the composer is opened. Settings > Privacy saves it
 * as `customs.defaultPostVisibility`, where "private" means followers only.
 * Same rule as the web (src/lib/post-visibility).
 */
export function getDefaultVisibility(customs: Record<string, unknown> | null | undefined): PostVisibility {
  return customs?.defaultPostVisibility === "private" ? "followers" : "public";
}

/** What to call a post's audience: "Only me" and list posts are stored as posts for mentioned people. */
export function shownVisibility(post: { visibility?: PostVisibility; justMe?: boolean; toLists?: boolean }): PostVisibility | undefined {
  return post.justMe ? "self" : post.toLists ? "lists" : post.visibility;
}
