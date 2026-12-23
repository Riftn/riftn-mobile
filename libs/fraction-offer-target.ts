import { offerIdFrom } from './fraction-offer-status';

export function fractionOfferTarget(tokenId: unknown, notification?: unknown) {
  // A notification can carry only the post link. Rebuild the review route
  // from its identifiers so unrelated query parameters cannot start an action.
  const row = notification as { deepLink?: unknown; metadata?: { deepLink?: unknown } } | undefined;
  const path = row?.deepLink ?? row?.metadata?.deepLink;
  const match = typeof path === 'string'
    ? path.match(/^\/(?:app\/)?post\/(\d+)(?:\/info)?(?:\?([^#]*))?(?:#.*)?$/) : null;
  tokenId ??= match?.[1];
  if (typeof tokenId !== 'number' && typeof tokenId !== 'string') return null;
  if (!/^[1-9]\d*$/.test(String(tokenId)) || !Number.isSafeInteger(Number(tokenId))) return null;
  if (match && match[1] !== String(tokenId)) return null;

  const explicit = offerIdFrom(notification);
  const linked = match?.[2] ? new URLSearchParams(match[2]).getAll('offerId') : [];
  const linkedId = offerIdFrom({ offerId: linked[0] });
  if (linked.length > 1 || (linked.length && !linkedId) || (explicit && linkedId && explicit !== linkedId)) return null;
  const offerId = explicit ?? linkedId;
  // A second tap can reuse an already mounted Post Info screen.
  return { tokenId: String(tokenId), tab: 'ownership' as const, ...(offerId ? { offerId } : {}),
    ...(notification ? { offerEntry: Date.now() } : {}) };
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
