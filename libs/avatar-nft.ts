// Account fields are public and editable. Never accept a URL from them.
export type AvatarAsset = { chainId: number; contract: string; tokenId: string; standard: 'erc721' | 'erc1155' };
export function avatarTarget(value: unknown) {
  if (typeof value !== 'string' || value.length > 500) return null;
  const match = /^(1|56|137|8453|4663):(0x[0-9a-f]{40}):(0|[1-9][0-9]{0,77})$/i.exec(value);
  if (!match || match[0] !== value || /^0x0+$/i.test(match[2]) || BigInt(match[3]) >= 2n ** 256n) return null;
  return { chain: Number(match[1]), contract: match[2].toLowerCase(), token: match[3] };
}

export function avatarSettings(latest: unknown, asset: AvatarAsset | null, changes: object = {}) {
  if (latest != null && (typeof latest !== 'object' || Array.isArray(latest))) throw new Error('Could not read profile settings.');
  const next = { ...latest as Record<string, unknown>, ...changes };
  if (asset) {
    const value = [asset.chainId, asset.contract.toLowerCase(), asset.tokenId].join(':');
    if (!avatarTarget(value)) throw new Error('Invalid NFT.');
    next.avatarNft = value;
  } else {
    delete next.avatarNft;
  }
  if (Object.keys(next).length > 32 || Object.values(next).some(v => typeof v === 'string' && v.length > 500)) {
    throw new Error('Profile settings are full. No changes were saved.');
  }
  return next;
}
