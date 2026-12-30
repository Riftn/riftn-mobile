import en from '../../i18n/locales/en.json';
import { exploreDestinations, filterNavRows, NAV_ENGLISH_NAMES, NAV_FIND_WORDS, NAV_KEYWORDS } from '../../libs/navSearch';

/** Resolve a key against the English bundle, falling back like the app does. */
const lookup = (bundle: unknown, key: string): string | undefined => {
  const value = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)?.[part], bundle);
  return typeof value === 'string' ? value : undefined;
};
const t = (key: string, defaultValue: string) => lookup(en, key) ?? defaultValue;

const ROWS = Object.keys(NAV_ENGLISH_NAMES).map((labelKey) => ({
  labelKey,
  // The same rows the menu sheet keeps out of the resting menu.
  searchOnly: ['nav.home', 'nav.premium', 'nav.pricing', 'top100.title', 'work.myBounties',
    'buyCoins.title', 'publicChat.title', 'planned.title', 'liveStudio.title', 'launchpad.title'].includes(labelKey),
}));
const search = (query: string, translate = t) => filterNavRows(ROWS, query, translate).map((row) => row.labelKey);

describe('app menu search', () => {
  it('leaves the resting menu alone when nothing is typed', () => {
    expect(search('')).toEqual(ROWS.filter((row) => !row.searchOnly).map((row) => row.labelKey));
    expect(search('   ')).not.toContain('top100.title');
  });

  it('puts Requests first for "build" and finds it from the words around it', () => {
    expect(search('build')[0]).toBe('nav.featureRequests');
    for (const query of ['builders', 'building', 'bug', 'bugs', 'report a bug', 'ideas', 'roadmap', 'requests']) {
      expect(search(query)).toContain('nav.featureRequests');
    }
  });

  it.each(['voicerooms', 'voice rooms', 'voice room', 'voiceroom'])('finds Stages once for "%s" regardless of case', (alias) => {
    for (const query of [alias, alias.toUpperCase()]) {
      expect(search(query).filter(label => label === 'nav.stages')).toHaveLength(1);
    }
  });

  it('finds pages by what they do', () => {
    expect(search('games')).toContain('nav.arcade');
    expect(search('dm')).toContain('nav.messages');
    expect(search('money')).toContain('nav.wallet');
    expect(search('dark mode')).toContain('nav.settings');
    expect(search('emoji')).toContain('creatorPacks.title');
    expect(search('global chat')).toContain('publicChat.title');
    expect(search('market cap')).toContain('top100.title');
    for (const query of ['market', 'fractions', 'nft']) expect(search(query)).toContain('nav.nfts');
    expect(search('market')).not.toContain('nav.market');
  });

  it('matches the English name even when the label reads differently', () => {
    expect(search('feature requests')).toContain('nav.featureRequests');
    expect(search('command centre')).toContain('nav.command');
  });

  it('survives small typos and ranks a name match first', () => {
    expect(search('setings')).toContain('nav.settings');
    expect(search('arcde')).toContain('nav.arcade');
    expect(search('wallet')[0]).toBe('nav.wallet');
    expect(search('zzzzz')).toEqual([]);
  });

  it('matches the translated label and translated search words', () => {
    const spanish: Record<string, string> = {
      'nav.featureRequests': 'Solicitudes',
      'nav.findWords.featureRequests': 'construir, constructores, ideas, reportar un error, errores',
    };
    const es = (key: string, fallback: string) => spanish[key] ?? t(key, fallback);
    expect(search('solicitudes', es)).toContain('nav.featureRequests');
    expect(search('construir', es)).toContain('nav.featureRequests');
    const japanese: Record<string, string> = { 'nav.findWords.featureRequests': 'ビルド、バグ、アイデア' };
    const ja = (key: string, fallback: string) => japanese[key] ?? t(key, fallback);
    expect(search('バグ', ja)).toContain('nav.featureRequests');
  });

  it('keeps every table keyed to a row that exists, with English search words for translators', () => {
    const findWords = (en as { nav: { findWords: Record<string, string> } }).nav.findWords;
    for (const labelKey of Object.keys(NAV_ENGLISH_NAMES)) {
      expect(NAV_KEYWORDS[labelKey]?.length).toBeGreaterThan(0);
      expect(findWords[NAV_FIND_WORDS[labelKey]]).toBeTruthy();
    }
  });
});

describe('app menu search: Turkish and other-language Live TV', () => {
  it.each(['canlı tv', 'canli tv', 'Canlı TV', 'televizyon', 'tv en vivo'])('"%s" finds Live TV in an English menu', (query) => {
    expect(search(query)).toContain('nav.tv');
  });
});

describe('Explore destinations', () => {
  const games = [
    { slug: 'kings-gambit', title: 'Crownfall' },
    { slug: 'smashed', title: 'Smashed' },
  ];
  const results = (query: string) => exploreDestinations(ROWS, games, query, t)
    .map(item => 'slug' in item ? item.slug : item.labelKey);

  it.each(['arcade', ' GAMES ', 'arcade games'])('lists %s once, with playable titles first', query => {
    const found = results(query);
    expect(found.slice(0, 3)).toEqual(['nav.arcade', 'kings-gambit', 'smashed']);
    expect(new Set(found).size).toBe(found.length);
  });

  it('uses menu keywords, game names and the supplied access list', () => {
    expect(results('video')).toEqual(expect.arrayContaining(['creator.editor', 'commandCentre.creator']));
    expect(results('creator')[0]).toBe('commandCentre.creator');
    expect(results('editor')[0]).toBe('creator.editor');
    expect(results('chess')).toContain('kings-gambit');
    expect(results('Crownfall')[0]).toBe('kings-gambit');
    expect(results('chess')).not.toContain('smashed');
    expect(results('explore')).not.toContain('nav.explore');
    expect(exploreDestinations([{ labelKey: 'nav.arcade', disabled: true }], games, 'games', t)).toEqual([]);
  });

  it.each(['', '...', '@creator', '@name games', '#arcade', '$games', 'zzxxqqxx'])('omits the row for "%s"', query => {
    expect(results(query)).toEqual([]);
  });
});
