import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { getThemeColors } from '../../theme/colors';
import { getThemeSkin } from '../../theme/skins';
import { themeAccent, tintSkin } from '../../theme/themeColor';
import { snowCount, snowDots, winterSwatch } from '../../theme/winterSky';

it('matches the Winter sample and keeps a dark page under frosted controls', () => {
  const palette = getThemeColors('winter');
  const skin = tintSkin(getThemeSkin('winter')!, themeAccent('winter', {}, []));
  expect(skin.page).toBe(palette.background);
  expect(skin.page).toBe(winterSwatch.page);
  expect(skin.tabIcon).toBe(palette.mutedForeground);
  expect(skin.barIconActive).toBe(palette.foreground);
  expect(skin.card.backgroundColor).toMatch(/,0\.64\)$/);
});

it('ships separate full-size Winter views as bundled files and a small picker image for offline use', () => {
  for (const name of ['portrait', 'landscape']) {
    const file = readFileSync(resolve(__dirname, '../../assets/winter', name + '.webp'));
    expect(file.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(file.subarray(8, 12).toString('ascii')).toBe('WEBP');
    expect(file.length).toBeLessThan(160_000);
  }
  const winter = readFileSync(resolve(__dirname, '../../components/theme/WinterBackdrop.tsx'), 'utf8');
  expect(winter).not.toMatch(/winter\/(landscape|portrait)\.json/);
  const { uri, width, height } = JSON.parse(readFileSync(resolve(__dirname, '../../assets/winter/preview.json'), 'utf8'));
  expect(width > height).toBe(false);
  expect(uri).toMatch(/^data:image\/webp;base64,UklGR/);
  expect(uri.length).toBeLessThan(32_000);
});

it('keeps a repeatable field at rest and sizes the live layers by area', () => {
  expect(snowCount(390, 844)).toBe(snowCount(844, 390));
  expect(snowCount(390, 844)).toBeLessThan(snowCount(768, 1024));
  expect(snowCount(3840, 2160)).toBe(230);
  const field = snowDots(420, 453, 24, 241, 1.25);
  expect(field.match(/M/g)).toHaveLength(24);
  expect(field).toEqual(snowDots(420, 453, 24, 241, 1.25));
  expect(field).not.toEqual(snowDots(420, 453, 24, 937, 1.25));
  expect(field).not.toMatch(/NaN|Infinity/);
});

it('runs Winter outside the bundled web scene and honours native motion gates', () => {
  const source = (name: string) => readFileSync(resolve(__dirname, '../../components/theme', name), 'utf8');
  const backdrop = source('ThemeBackdrop.tsx');
  expect(backdrop).toContain("theme !== 'winter'");
  expect(backdrop).toContain("if (theme === 'winter') return <WinterBackdrop />");
  const winter = source('WinterBackdrop.tsx');
  for (const gate of ['reduceMotionChanged', 'isVisualActive()', 'isThemeBackdropVisible()', '!isAnyListScrolling()', 'isLowEndDevice()']) {
    expect(winter).toContain(gate);
  }
});
