import { APP_THEMES } from '../../theme/colors';
import { getThemeSkin } from '../../theme/skins';
import { DEFAULT_THEME_HUES, themeAccent, tintSkin } from '../../theme/themeColor';

/* The owner's order of 27 December: every picture theme wears Winter's glass.
   Only the colour changes, and War and Hacker keep their square corners. */
const alpha = (colour: unknown) => Number(String(colour).match(/,\s*([\d.]+)\)$/)?.[1] ?? 1);
const SCENES = ['winter', 'war', 'osaka', 'island', 'jungle', 'glass', 'cosmic', 'hazy', 'swarms', 'lavalamp', 'hacker', 'horror'] as const;
const skinOf = (theme: any) => {
  const base = getThemeSkin(theme);
  return base ? tintSkin(base, themeAccent(theme, {}, [])) : null;
};
const winter = skinOf('winter')!;

it.each(SCENES)('%s is the same pane as Winter', (theme) => {
  const skin = skinOf(theme)!;
  expect(skin.material).toBe('scene');
  expect(alpha(skin.card.backgroundColor)).toBe(alpha(winter.card.backgroundColor));
  for (const edge of ['borderColor', 'borderTopColor'] as const) {
    expect(alpha(skin.card[edge])).toBe(alpha(winter.card[edge]));
    expect(alpha(skin.barBorder[edge])).toBe(alpha(winter.barBorder[edge]));
  }
  expect(skin.pillTint).toBe(skin.card.backgroundColor);
  expect(skin.card.borderWidth).toBe(1);
  expect(skin.card.borderRadius).toBe(skin.square ? 0 : winter.card.borderRadius);
  expect(skin.navigationBase).toMatch(/^#/);
  expect(skin.quiet).toBeTruthy();
});

it('leaves every other theme out of it', () => {
  const others = Object.keys(DEFAULT_THEME_HUES).concat(APP_THEMES.map((t: any) => (typeof t === 'string' ? t : t.name)));
  for (const theme of new Set(others)) {
    if ((SCENES as readonly string[]).includes(theme)) continue;
    expect(getThemeSkin(theme as any)?.material).not.toBe('scene');
  }
});
