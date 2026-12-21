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

// Minimize known artist repeats within one filtered page or chart. Among
// equally good orders, take the highest-ranked remaining track at each step.
function breakArtistRuns<T>(items: T[], identify: (item: T) => string | undefined): T[] {
  const counts = new Map<string, number>();
  const pending = items.map(item => {
    const artist = identify(item)?.trim().toLowerCase();
    // Unidentified tracks can separate known artists but never form a group.
    if (artist) counts.set(artist, (counts.get(artist) ?? 0) + 1);
    return { item, artist };
  });
  const result: T[] = [];
  let previous: string | undefined;
  while (pending.length) {
    // A strict majority needs every other artist as a separator. Spending
    // one now would force another repeat later, unless we just played the
    // majority artist. In that case a repeat is already unavoidable and
    // either choice has the same minimum cost, so keep the highest rank.
    let majority: string | undefined;
    for (const [artist, count] of counts) {
      if (count * 2 > pending.length) {
        majority = artist;
        break;
      }
    }

    let pick = 0;
    if (majority && majority !== previous) {
      pick = pending.findIndex(row => row.artist === majority);
    } else if (!majority && previous) {
      pick = pending.findIndex(row => row.artist !== previous);
    }

    // Always consume the first remaining track by the chosen artist.
    const [row] = pending.splice(pick, 1);
    result.push(row.item);
    previous = row.artist;
    if (previous) counts.set(previous, counts.get(previous)! - 1);
  }
  return result;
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
