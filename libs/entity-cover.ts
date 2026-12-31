/**
 * Drawn covers for communities, shops, bounties and lives nobody added a
 * picture to. Same look as the event banners (event-cover.ts): the object
 * suits the name, or is picked by id when no word in the name calls for one.
 *
 * Keep in sync with riftn-web/src/lib/entity-cover.ts.
 */

import { coverHero, drawCover, hash, type CoverHero, type DrawnCover } from './cover-art';

export type CoverEntity = 'community' | 'store' | 'bounty' | 'live';

export interface EntityCoverSource {
  id?: string | null;
  title?: string | null;
  /** Small line above the title, without the slashes. */
  kicker?: string | null;
  facts?: [string, string | null | undefined][];
  /** A bounty's job type. */
  type?: string | null;
}

const HEROES: Record<CoverEntity, CoverHero[]> = {
  community: ['globe', 'star', 'megaphone', 'handshake', 'rocket'],
  store: ['gift', 'card', 'coin-bag'],
  bounty: ['suitcase'],
  live: ['camera', 'mic'],
};
const JOB_HEROES: Record<string, CoverHero> = { shill: 'megaphone', clipping: 'camera' };

export function buildEntityCover(kind: CoverEntity, source: EntityCoverSource): DrawnCover {
  const title = (source.title || '').trim();
  const id = source.id || title || kind;
  const usual = HEROES[kind];
  // A bounty's object says what kind of job it is, whatever its title mentions.
  const hero = JOB_HEROES[source.type || ''] ?? (kind === 'bounty' ? usual[0] : coverHero(title, usual[hash(`${id}:hero`) % usual.length]));
  return {
    ...drawCover(id, hero),
    title,
    when: source.kicker ? `//${source.kicker}` : '',
    day: '',
    facts: (source.facts || []).filter((fact): fact is [string, string] => !!fact[1]),
  };
}
