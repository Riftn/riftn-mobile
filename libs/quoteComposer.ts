/** A Quote action needs a real post. The server checks follower-only quotes on submit. */
export function quoteTargetId(
  tokenId: unknown,
  isPublic: boolean,
  policy: string | undefined,
  isOwner: boolean,
): number | null {
  if (!isPublic || (policy === "nobody" && !isOwner)) return null;
  if (!/^\d+$/.test(String(tokenId))) return null;
  const id = Number(tokenId);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
