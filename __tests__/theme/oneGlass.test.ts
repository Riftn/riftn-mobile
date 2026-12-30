import { readFileSync } from 'fs';
import { resolve } from 'path';
import { FROST_BLUR_PT, FROST_SATURATE } from '../../libs/backdropFrostScript';
import { APP_THEMES } from '../../theme/colors';
import { getThemeSkin } from '../../theme/skins';
import { DEFAULT_THEME_HUES, themeAccent, tintSkin } from '../../theme/themeColor';

/* The owner's order of 27 December: every picture theme wears the clear glass of
   the first Winter Drops. Only the colour changes, and War and Hacker keep their
   square corners. */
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

// Glass, not frost: it was made milkier twice, and twice it had to come back.
// Words that are hard to read need a darker copy of the scene (skin dim), not
// more blur or a fill over it.
describe('stays clear', () => {
  const read = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8');

  it("blurs by the website's five points", () => {
    expect([FROST_BLUR_PT, FROST_SATURATE]).toEqual([5, 1.2]);
    expect(read('components/theme/GlassPoolLight.tsx')).toMatch(/const sigma = FROST_BLUR_PT \* FROST_WIDTH \/ size\.width;/);
  });

  it('lays nothing over the picture behind a card or a bar', () => {
    const source = read('components/theme/CardFrost.tsx');
    // The sheet's smoke, and what stands in while there is no picture.
    expect(source.match(/backgroundColor: (?!'transparent')[\w.! ]+/g)).toEqual([
      'backgroundColor: tint as string ', 'backgroundColor: skin.page ', 'backgroundColor: skin.card.backgroundColor ', 'backgroundColor: skin.veil ', 'backgroundColor: tint ',
    ]);
    expect(source).not.toContain('LinearGradient');
  });

  it("keeps the mountains in Winter's ready-made pictures", () => {
    // Blurred until they are gone, pictures of this kind pack into 2 KB.
    for (const name of ['portrait', 'landscape']) {
      const { uri } = JSON.parse(read(`assets/winter/${name}-frost.json`));
      expect(uri).toMatch(/^data:image\/webp;base64,/);
      expect(uri.length).toBeGreaterThan(8000);
    }
  });
});

it('leaves every other theme out of it', () => {
  const others = Object.keys(DEFAULT_THEME_HUES).concat(APP_THEMES.map((t: any) => (typeof t === 'string' ? t : t.name)));
  for (const theme of new Set(others)) {
    if ((SCENES as readonly string[]).includes(theme)) continue;
    expect(getThemeSkin(theme as any)?.material).not.toBe('scene');
  }
});
