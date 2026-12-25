export type PostVisibility = "public" | "followers" | "direct" | "self";

/**
 * Who new posts go to when the composer is opened. Settings > Privacy saves it
 * as `customs.defaultPostVisibility`, where "private" means followers only.
 * Same rule as the web (src/lib/post-visibility).
 */
export function getDefaultVisibility(customs: Record<string, unknown> | null | undefined): PostVisibility {
  return customs?.defaultPostVisibility === "private" ? "followers" : "public";
}
