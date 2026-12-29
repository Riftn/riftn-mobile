export type ArcadeCreator = 'riftn' | { username: string };

/** The Riftn mark, shown beside the Riftn Originals shelf. */
export const RIFTN_LOGO = 'https://riftn.com/icon-192.png';

export const COCHRANIZ3R = { username: 'c0chraniz3r' } as const;
export const ARNOUD = { username: 'arnoud' } as const;

type GameAttribution = {
  creator?: ArcadeCreator;
  credit?: { author?: string; url?: string };
};

type CreatorGroup = {
  id: string;
  name?: string;
  username?: string;
  profileUrl?: string;
  avatarUrl?: string;
};

function creatorGroup(game: GameAttribution): CreatorGroup {
  if (game.creator === 'riftn') return { id: 'riftn', avatarUrl: RIFTN_LOGO };
  if (game.creator) {
    const username = game.creator.username.toLowerCase();
    return { id: `riftn:${username}`, name: `@${username}`, username };
  }

  // Games credited to Riftn itself belong on the Originals shelf, not on a
  // second shelf named after the GitHub organisation.
  if (game.credit?.author?.toLowerCase() === 'riftn' || /^https:\/\/github\.com\/riftn\//i.test(game.credit?.url ?? '')) {
    return { id: 'riftn', avatarUrl: RIFTN_LOGO };
  }

  const github = game.credit?.url?.match(/^https:\/\/github\.com\/([a-z\d-]+)\//i)?.[1];
  const author = game.credit?.author;
  if (github) {
    return {
      id: `github:${github.toLowerCase()}`,
      name: author ?? github,
      profileUrl: `https://github.com/${github}`,
      avatarUrl: `https://github.com/${github}.png?size=64`,
    };
  }
  if (author) return { id: `author:${author.toLowerCase()}`, name: author };
  return { id: 'other' };
}

export function groupArcadeGames<T extends GameAttribution>(games: readonly T[]) {
  const groups = new Map<string, CreatorGroup & { games: T[] }>();
  for (const game of games) {
    const creator = creatorGroup(game);
    const group = groups.get(creator.id);
    if (group) group.games.push(game);
    else groups.set(creator.id, { ...creator, games: [game] });
  }

  const originals = groups.get('riftn');
  const other = groups.get('other');
  groups.delete('riftn');
  groups.delete('other');
  return [...(originals ? [originals] : []), ...groups.values(), ...(other ? [other] : [])];
}
