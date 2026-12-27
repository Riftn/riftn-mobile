import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { APP_THEMES } from '../../theme/colors';
import { themeIconUrl, THEME_ICON_REVISION, THEME_ICON_KEYS } from '../../theme/icons';
import { PAGE_IDENTITY_ICONS, pageIdentityIcon } from '../../theme/pageIdentity';

it('uses the transparent power artwork in the same active theme pack', () => {
  expect(themeIconUrl('hazy', 'boost')).toContain(`/theme-icons/hazy/boost.png?v=${THEME_ICON_REVISION}`);
  expect(themeIconUrl('winter', 'comment-anchor')).toContain('/theme-icons/winter/comment-anchor.png');
});

it('requests the active raster family with one shared cache revision', () => {
  for (const theme of APP_THEMES) {
    for (const key of ['home', 'usernames', 'stages', 'tv', 'accounts', 'arcade', 'fractions', 'staking', 'command', 'superpowers', 'paint']) {
      const vector = theme === 'glass';
      const pack = theme === 'scroller' ? 'minimal' : theme === 'scroller-light' || theme === 'minimal-light' ? 'light'
        : theme === 'system-light' || theme === 'immersive' || theme === 'immersive-light' ? 'system' : theme;
      expect(themeIconUrl(theme, key)).toContain(`/theme-icons/${pack}/${key}.${vector ? 'svg' : 'webp'}?v=${THEME_ICON_REVISION}`);
    }
  }
});

it('uses each custom pack instead of System artwork or generic glyphs', () => {
  for (const theme of ['war', 'hacker', 'island', 'horror']) {
    expect(themeIconUrl(theme, 'usernames')).toContain(`/theme-icons/${theme}/usernames.webp`);
  }
  expect(themeIconUrl('unknown-theme', 'usernames')).toBeUndefined();
});

it('uses published artwork for every routed page and rejects missing artwork', () => {
  for (const [route, key] of Object.entries(PAGE_IDENTITY_ICONS)) {
    expect(THEME_ICON_KEYS).toContain(key);
    expect(pageIdentityIcon(route)).toBe(key);
    for (const theme of APP_THEMES) expect(themeIconUrl(theme, key!)).toBeDefined();
  }
  expect(themeIconUrl('hazy', 'creator')).toContain('/hazy/wand.webp');
  expect(themeIconUrl('hazy', 'unpublished-key')).toBeUndefined();
  expect(pageIdentityIcon('unknown-page')).toBeUndefined();
});

it('draws a published picture on every empty page', () => {
  const root = join(__dirname, '../..');
  const files = ['components', 'screens'].flatMap((dir) =>
    (readdirSync(join(root, dir), { recursive: true }) as string[]).filter((f) => f.endsWith('.tsx')).map((f) => join(root, dir, f)));
  const missing = files.flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(/<(?:PageEmpty|EmptyArt)\s+icon="([^"]+)"/g)]
      .filter(([, key]) => !themeIconUrl('winter', key)).map(([, key]) => `${file.slice(root.length + 1)}: ${key}`));
  expect(missing).toEqual([]);
});
