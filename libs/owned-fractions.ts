/**
 * The chips above your owned fractions (Market > Mine > Owned). App twin:
 * riftn-web src/lib/owned-fractions.ts.
 */
import { cardKey } from './hidden-cards';

export type OwnedFilter = 'all' | 'photos' | 'videos' | 'music' | 'earning' | 'sale' | 'unsold' | 'hidden' | 'deleted';

interface Owned {
  tokenId: string;
  chainId: number;
  postType: string | null;
}

const KINDS: Partial<Record<OwnedFilter, RegExp>> = {
  photos: /image|photo/,
  videos: /video|short/,
  music: /audio|music/,
};

/** Hidden posts only ever show under Hidden. `earning`: token ids of the posts that earned you something. `asks`: card keys of the ones you listed. */
export function filterOwned<T extends Owned>(positions: T[], filter: OwnedFilter, hidden: Set<string>, earning: Set<string> | null, asks?: { has: (key: string) => boolean }): T[] {
  return positions.filter((p) => {
    if (hidden.has(cardKey(p)) !== (filter === 'hidden')) return false;
    if (filter === 'earning') return !!earning?.has(p.tokenId);
    if (filter === 'sale' || filter === 'unsold') return !!asks?.has(cardKey(p)) === (filter === 'sale');
    const kind = KINDS[filter];
    return !kind || kind.test(p.postType ?? '');
  });
}

/** How many of one post go up when you sell a share (25%, 50%, all) of what is not listed yet. */
export function bulkQuantity(balance: number, listed: number, share: number): number {
  const free = Math.max(0, balance - listed);
  return free ? Math.max(1, Math.floor(free * share)) : 0;
}
