/**
 * Accounts that can take down anybody's post, comment or story from the app
 * itself. This list only decides who sees the Delete rows: the server keeps its
 * own list and refuses everyone else.
 */
const CONTENT_MODERATORS = new Set(["0xec4e2c7417f781b35d830671f013b3b91f29ba64"]);

export function isContentModerator(address: string | null | undefined): boolean {
  return !!address && CONTENT_MODERATORS.has(address.toLowerCase());
}
