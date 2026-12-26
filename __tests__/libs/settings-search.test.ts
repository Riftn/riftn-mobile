/**
 * The settings search's contract.
 *
 * The JOIN first: every index entry names an `anchor`, and the jump only works
 * if a `<SettingsAnchor id="…">` (or an `anchor` prop on a SettingsSection)
 * exists in that tab's panel. Nothing links the two at build time — rename a
 * section and search quietly goes back to what it used to do, which is switch
 * tab and abandon you. So the anchors are read out of the panels here.
 *
 * Then BEHAVIOUR: the ranking and the keyword table exist so someone who does
 * not know what we called a setting still lands on it. Every query below is
 * phrased the way a reader would actually type it.
 */

import { createInstance } from 'i18next';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join, resolve } from 'path';

import tr from '../../i18n/locales/tr.json';
import { SETTINGS_SEARCH_INDEX, searchSettings, revealSetting, registerSettingsAnchor, setSettingsScroller, cancelPendingSettingsReveal, resetSettingsReveal } from '../../libs/settings-search';

/** Stand-in for i18next's `t` — returns the fallback, as English does. */
const t = ((key: string, fallback?: string) => fallback ?? key) as never;

const ROOT = resolve(__dirname, '..', '..');

function collect(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) collect(full, out);
    else if (/\.tsx?$/.test(name)) out.push(readFileSync(full, 'utf8'));
  }
  return out;
}

const SOURCES = [
  ...collect(join(ROOT, 'components', 'Settings')),
  readFileSync(join(ROOT, 'screens', 'AccountSettingsScreen.tsx'), 'utf8'),
  readFileSync(join(ROOT, 'screens', 'NotificationSettingsScreen.tsx'), 'utf8'),
  readFileSync(join(ROOT, 'screens', 'PrivacySettingsScreen.tsx'), 'utf8'),
].join('\n');

const ANCHORS = new Set<string>();
for (const pattern of [/<SettingsAnchor[^>]*id="([a-z0-9-]+)"/g, /\banchor="([a-z0-9-]+)"/g]) {
  let match = pattern.exec(SOURCES);
  while (match) {
    ANCHORS.add(match[1]);
    match = pattern.exec(SOURCES);
  }
}
// The notification categories are rendered from a list, so their anchors are
// built rather than written out: `id={'notify-' + category.key}`.
if (/id=\{'notify-' \+ category\.key\}/.test(SOURCES)) {
  for (const key of ['engagement', 'social', 'monetization', 'content']) {
    ANCHORS.add(`notify-${key}`);
  }
}

describe('settings search index', () => {
  it('points every entry at an anchor that exists in a panel', () => {
    const missing = SETTINGS_SEARCH_INDEX.filter((entry) => !ANCHORS.has(entry.anchor)).map(
      (entry) => `${entry.tab}/${entry.anchor}`,
    );
    expect(missing).toEqual([]);
  });

  it('keeps one label per anchor, so the list never repeats itself', () => {
    const seen = new Set<string>();
    const duplicates: string[] = [];
    for (const entry of SETTINGS_SEARCH_INDEX) {
      const id = `${entry.anchor}:${entry.label}`;
      if (seen.has(id)) duplicates.push(id);
      seen.add(id);
    }
    expect(duplicates).toEqual([]);
  });
});

describe('searchSettings', () => {
  const top = (query: string) => searchSettings(query, t)[0];

  it('returns nothing for an empty query', () => {
    expect(searchSettings('', t)).toEqual([]);
    expect(searchSettings('   ', t)).toEqual([]);
  });

  it('puts the closest label first', () => {
    expect(top('language')?.anchor).toBe('language');
    expect(top('quiet')?.anchor).toBe('quiet-hours');
    expect(top('free dm')?.anchor).toBe('free-dm-access');
  });

  it('finds settings by what people call them, not what we called them', () => {
    expect(top('blue light')?.anchor).toBe('dim-lights');
    expect(top('nsfw')?.anchor).toBe('content-filtering');
    expect(top('2fa')?.anchor).toBe('account-security');
    expect(top('dnd')?.anchor).toBe('dm-access');
    expect(top('country')?.anchor).toBe('geo-blocking');
  });

  it('finds the badge visibility control by its translated prefix', async () => {
    const i18n = createInstance();
    await i18n.init({ lng: 'tr', resources: { tr: { translation: tr } } });
    // "Rozet" alone also starts "Rozet Müzesi" (the Badge Museum), so type one letter more.
    expect(searchSettings('rozeti', i18n.t)[0]).toMatchObject({
      tab: 'privacy', anchor: 'account-visibility', labelKey: 'settings.hideBadgeAndBalance',
    });
    expect(searchSettings('müze', i18n.t)[0]).toMatchObject({ tab: 'profile', anchor: 'badge-museum' });
  });

  it('requires every word typed to match something', () => {
    expect(searchSettings('quiet zzzz', t)).toEqual([]);
  });

  it('caps the list so it cannot push the tabs off screen', () => {
    expect(searchSettings('e', t).length).toBeLessThanOrEqual(8);
  });

  it('carries the tab, so a hit can switch to it before scrolling', () => {
    expect(top('gas')?.tab).toBe('assets');
    expect(top('report bug')?.tab).toBe('support');
    expect(top('auto-play')?.tab).toBe('appearance');
  });

  it('lands account deletion on the tab Settings opens on', () => {
    expect(top('delete account')).toMatchObject({ tab: 'profile', anchor: 'delete-account' });
    expect(top('erase data')?.anchor).toBe('delete-account');
  });
});

it('does not pull Settings back to a delayed search hit after a manual drag', () => {
  const scrollTo = jest.fn();
  setSettingsScroller({ scrollTo });
  try {
    revealSetting('late');
    cancelPendingSettingsReveal();
    registerSettingsAnchor('late', 500);
    expect(scrollTo).not.toHaveBeenCalled();
    revealSetting('late');
    expect(scrollTo).toHaveBeenCalledWith({ y: 488, animated: true });
  } finally { resetSettingsReveal(); }
});

it('finds the controls by familiar terms on both phones', () => {
  for (const [query, anchor] of [
    ['camera button', 'bottom-bar-middle'],
    ['gold bar', 'bottom-bar-colour'],
    ['font size', 'chat-text-size'],
    ['muted accounts', 'muted-notification-accounts'],
  ]) {
    expect(searchSettings(query, t).map(hit => hit.anchor)).toContain(anchor);
  }
});

describe('rows that only exist part of the year', () => {
  afterEach(() => { jest.useRealTimers(); });
  const christmas = (date: Date) => {
    jest.useFakeTimers({ now: date });
    return searchSettings('christmas', t).map(hit => hit.anchor);
  };

  it('finds the Christmas switches while they show, and not after', () => {
    expect(christmas(new Date(2026, 11, 21))).toEqual(expect.arrayContaining(['christmas-intro', 'christmas-decor']));
    expect(christmas(new Date(2027, 0, 3))).toEqual(['christmas-decor']);
    expect(christmas(new Date(2027, 1, 1))).toEqual([]);
  });
});
