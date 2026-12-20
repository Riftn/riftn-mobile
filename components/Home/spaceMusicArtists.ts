import { spaceHomeAuthors } from './spaceHomeAuthors';

type MusicPost = {
  minter?: string;
  minterUsername?: string;
  minterDisplayName?: string;
};

// Space only the current page so fetching another cannot move visible cards.
// Keep explicit rankings, seeded shuffles and Following in their original order.
export function spaceMusicArtists<T extends MusicPost>(
  items: T[],
  { sortBy = 'createdAt', followingOnly }: { sortBy?: string; followingOnly?: boolean } = {},
): T[] {
  if (followingOnly || (sortBy !== 'createdAt' && sortBy !== 'score')) return items;
  return spaceHomeAuthors(items, item =>
    item.minter?.trim() || item.minterUsername?.trim() || item.minterDisplayName
  );
}
