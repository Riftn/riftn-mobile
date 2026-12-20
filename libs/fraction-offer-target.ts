export function fractionOfferTarget(tokenId: unknown) {
  if (typeof tokenId !== 'number' && typeof tokenId !== 'string') return null;
  if (!/^[1-9]\d*$/.test(String(tokenId)) || !Number.isSafeInteger(Number(tokenId))) return null;
  return { tokenId: String(tokenId), tab: 'ownership' as const };
}

type OfferPost = {
  tokenId?: number | string;
  status?: string;
  isDeleted?: boolean;
  nftOnly?: boolean;
  contentRating?: string;
  isHidden?: boolean;
  justMe?: boolean;
  visibility?: string;
};

// Receiving an offer does not grant access to its post.
export function canOpenOfferPost(post: OfferPost | undefined, id: string, owner: boolean) {
  if (!post || post.status !== 'minted' || String(post.tokenId) !== id) return false;
  if (post.isDeleted || post.nftOnly || post.contentRating === 'blocked' || post.contentRating === 'pending') return false;
  return owner || (!post.isHidden && !post.justMe && (!post.visibility || post.visibility === 'public'));
}
