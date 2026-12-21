import { spaceHomeAuthors } from './spaceHomeAuthors';

type MusicPost = {
  minter?: string;
  minterUsername?: string;
  minterDisplayName?: string;
};

type MusicOrder = {
  sortBy?: string;
  followingOnly?: boolean;
  shuffleSeed?: string;
  owner?: string;
  minter?: string;
};

function artistOf(item: MusicPost) {
  return item.minter?.trim() || item.minterUsername?.trim() || item.minterDisplayName;
}

// Work on one filtered page or chart. Keep the highest remaining rank unless
// it repeats the previous artist, then bring forward just the nearest alternative.
function breakArtistRuns<T>(items: T[], identify: (item: T) => string | undefined): T[] {
  const ordered = items.map(item => ({ item, artist: identify(item)?.trim().toLowerCase() }));
  for (let i = 1; i < ordered.length; i++) {
    const { artist } = ordered[i];
    if (!artist || artist !== ordered[i - 1].artist) continue;
    let next = i + 1;
    // Only promote a track we can identify as a different artist.
    while (next < ordered.length && (!ordered[next].artist || ordered[next].artist === artist)) next++;
    if (next === ordered.length) continue;
    const [alternative] = ordered.splice(next, 1);
    ordered.splice(i, 0, alternative);
  }
  return ordered.map(entry => entry.item);
}

// Chart rows carry the original artist separately from the formatted subtitle.
// Only the two audio orders and the Most liked music video chart opt in.
export function spaceMusicChart<T extends { artist?: string }>(rows: T[], sort: string): T[] {
  if (sort !== 'trending' && sort !== 'popular' && sort !== 'liked') return rows;
  return breakArtistRuns(rows, row => row.artist);
}

export function spaceMusicArtists<T extends MusicPost>(
  items: T[],
  { sortBy = 'createdAt', followingOnly, shuffleSeed, owner, minter }: MusicOrder = {},
): T[] {
  if (followingOnly || shuffleSeed != null || owner || minter) return items;
  if (sortBy === 'views' || sortBy === 'likes') return breakArtistRuns<T>(items, artistOf);
  if (sortBy !== 'createdAt' && sortBy !== 'score') return items;
  return spaceHomeAuthors<T>(items, artistOf);
}
