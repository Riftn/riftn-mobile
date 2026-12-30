type Origin = {
  creationKind?: 'nft' | 'fraction';
  nftOnly?: boolean;
  madeInCreate?: boolean;
};

// Quantity alone cannot distinguish a 1,000-copy NFT from a fractional post.
export function ownershipKind(post?: Origin | null, edition?: (Origin & { supply: number }) | null) {
  const kind = edition?.creationKind ?? post?.creationKind;
  const market = post?.nftOnly || post?.madeInCreate || edition?.nftOnly || edition?.madeInCreate;
  if (kind === 'nft' || (!kind && market)) return 'nft';
  if (!edition || edition.supply !== 1000) return 'unverified';
  return 'fraction';
}
