/** What people can look for on the Arcade: the kind of game, who plays it with you, and when it opened. */
export const GENRES = ['action', 'strategy', 'puzzle', 'table', 'explore', 'casual', 'social'] as const;
export const WAYS = ['single', 'multi', 'online'] as const;
export const SORTS = ['originals', 'newest', 'name', 'creator'] as const;
export type Genre = typeof GENRES[number];
/** `multi` is any play with other people, also on one screen. `online` is over the internet. */
export type Way = typeof WAYS[number];
/** 'creator' keeps the games as they come: on shelves, by who made them. */
export type Sort = typeof SORTS[number];

export interface GameFacts { genre: Genre; ways: readonly Way[]; added: string }

export const GAME_FACTS: Record<string, GameFacts> = {
  'last-chad-standing': { genre: 'action', ways: ['single', 'multi', 'online'], added: '2026-12-29' },
  hq: { genre: 'social', ways: ['multi', 'online'], added: '2026-12-29' },
  smashed: { genre: 'action', ways: ['single', 'multi', 'online'], added: '2026-12-29' },
  'home-for-christmas': { genre: 'action', ways: ['single'], added: '2026-12-27' },
  frostline: { genre: 'action', ways: ['single', 'multi'], added: '2026-12-27' },
  'tide-crown': { genre: 'strategy', ways: ['single', 'multi'], added: '2026-12-22' },
  'street-slayer': { genre: 'action', ways: ['single', 'multi', 'online'], added: '2026-08-15' },
  faultline: { genre: 'puzzle', ways: ['single'], added: '2026-12-05' },
  'claude-of-duty': { genre: 'action', ways: ['single', 'multi', 'online'], added: '2026-08-12' },
  'kings-gambit': { genre: 'table', ways: ['single', 'multi', 'online'], added: '2026-08-12' },
  'jungle-trail': { genre: 'explore', ways: ['single'], added: '2026-08-12' },
  okey: { genre: 'table', ways: ['single', 'multi', 'online'], added: '2026-11-22' },
  trenchstar: { genre: 'explore', ways: ['single', 'multi', 'online'], added: '2026-08-19' },
  chestard: { genre: 'puzzle', ways: ['single'], added: '2026-11-24' },
  'gods-eye': { genre: 'explore', ways: ['single'], added: '2026-09-09' },
  sillycoin: { genre: 'casual', ways: ['single'], added: '2026-11-23' },
  playcoins: { genre: 'casual', ways: ['single'], added: '2026-11-30' },
  streamwich: { genre: 'casual', ways: ['single'], added: '2026-11-29' },
  splurge: { genre: 'casual', ways: ['single'], added: '2026-11-26' },
  gratitude: { genre: 'social', ways: ['single', 'multi', 'online'], added: '2026-11-24' },
  spend: { genre: 'casual', ways: ['single', 'multi', 'online'], added: '2026-11-26' },
  square: { genre: 'social', ways: ['multi', 'online'], added: '2026-12-23' },
};
/** A game nobody has described yet still turns up in a search. */
export const factsOf = (id: string): GameFacts => GAME_FACTS[id] ?? { genre: 'casual', ways: ['single'], added: '' };

// Keep same-day releases in catalog order, independent of creator groups.
const catalog = Object.keys(GAME_FACTS);
export function newestFirst(a: string, b: string): number {
  if (a === b) return 0;
  if (a === 'square') return 1;
  if (b === 'square') return -1;
  return factsOf(b).added.localeCompare(factsOf(a).added) || catalog.indexOf(a) - catalog.indexOf(b);
}

/** These two open the Arcade, in this order. */
const LEAD = ['last-chad-standing', 'smashed'];
const lead = (id: string) => (LEAD.indexOf(id) + 1) || LEAD.length + 1;
/** The Arcade's own order: the two above, then what Riftn made, then everybody else's, each newest first. */
export const originalsFirst = (a: { id: string; original?: boolean }, b: { id: string; original?: boolean }) =>
  lead(a.id) - lead(b.id) || Number(b.original ?? false) - Number(a.original ?? false) || newestFirst(a.id, b.id);
/** The same for the games of the registry. */
export const inArcadeOrder = <T extends { slug: string; creator?: unknown }>(games: readonly T[]): T[] =>
  [...games].sort((a, b) => originalsFirst({ id: a.slug, original: a.creator === 'riftn' }, { id: b.slug, original: b.creator === 'riftn' }));

export interface Look { query: string; way: Way | null; genre: Genre | null; creator: string | null; sort: Sort }
export const ANY: Look = { query: '', way: null, genre: null, creator: null, sort: 'originals' };

export interface Findable { id: string; original?: boolean; title: string; line: string; creator: string; handle?: string; words: string }

/** Without accents, capitals or punctuation: "gods eye" is God's Eye. */
const plain = (words: string) => words.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/['’`]/g, '').replace(/[-@.,:!?&/]+/g, ' ');

/** The games that fit, in the order asked for. Every word typed has to be somewhere in the game's own words. */
export function findGames<T>(games: readonly T[], read: (game: T) => Findable, { query, way, genre, creator, sort }: Look): T[] {
  const typed = plain(query).split(/\s+/).filter(Boolean);
  const rows = games.map((game) => ({ game, about: read(game) })).filter(({ about }) => {
    const facts = factsOf(about.id);
    if ((way && !facts.ways.includes(way)) || (genre && facts.genre !== genre) || (creator && about.creator !== creator)) return false;
    // The short name too: it is in the game's address. Joined up as well, for "lastchad" and "godseye".
    const names = [about.title, about.id].map(plain);
    const all = [...names, ...names.map((name) => name.replace(/ /g, '')), plain([about.line, about.creator, about.handle, about.words].join(' '))].join(' ');
    return typed.every((word) => all.includes(word));
  });
  if (sort === 'originals') rows.sort((a, b) => originalsFirst(a.about, b.about));
  if (sort === 'name') rows.sort((a, b) => a.about.title.localeCompare(b.about.title));
  if (sort === 'newest') rows.sort((a, b) => newestFirst(a.about.id, b.about.id));
  return rows.map(({ game }) => game);
}
