import { readFileSync } from 'fs';
import { resolve } from 'path';
import { isBuildingTheme } from '../../theme/buildingTheme';
import { APP_THEMES } from '../../theme/colors';
import { getThemeSkin } from '../../theme/skins';
import { themeAccent, tintSkin } from '../../theme/themeColor';

it('keeps Scroller available in Settings but outside first-run choices', () => {
  expect(APP_THEMES).toContain('scroller');
  const choices = APP_THEMES.filter(value => !isBuildingTheme(value));
  expect(choices).toContain('system');
  expect(choices).not.toContain('scroller');
  expect(choices).not.toContain('colourful');
  const read = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8');
  expect(read('screens/auth/OnboardingScreen.tsx')).toContain('!isBuildingTheme(value)');
  expect(read('screens/auth/SetProfileScreen.tsx')).toContain('<ThemePicker />');
  expect(read('components/Settings/AppearancePanel.tsx')).toContain('<ThemePicker appearance />');
  expect(read('components/Settings/ThemePicker.tsx')).toContain('appearance ? APP_THEMES : setupThemes');
  expect(read('components/Settings/ThemePicker.tsx')).toContain('isBuildingTheme(value) &&');
});

it('preserves black ink on lime controls through the runtime colour pass', () => {
  const skin = tintSkin(getThemeSkin('scroller')!, themeAccent('scroller', {}, []));
  expect(skin.centre.backgroundColor).toBe('#C1FF39');
  expect(skin.centreIcon).toBe('#000000');
  expect(skin.barFill.backgroundColor).toBe('#000000');
});

it('offers page controls only on wide Scroller Home without replacing swipe paging', () => {
  const screen = readFileSync(resolve(__dirname, '../../screens/ShortsViewerScreen.tsx'), 'utf8');
  expect(screen).toContain('home && SCREEN_WIDTH >= 768 && !isLiveSlide(activeItem)');
  expect(screen).toContain('index < 0 || index >= items.length');
  expect(screen).toContain('settlePaging(offset)');
});
