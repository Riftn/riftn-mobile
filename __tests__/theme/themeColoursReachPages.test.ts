import { readFileSync } from 'node:fs';

/**
 * The gesture root is no part NativeWind knows: variables handed to it go
 * nowhere on Android, and every canvas theme drew its boxes in System's near
 * black. A plain View under it has to carry them on both platforms.
 */
it('hands the theme colours to a plain View on every platform', () => {
  const app = readFileSync('App.tsx', 'utf8');
  const layer = app.slice(app.indexOf('const ThemeVarsLayer'), app.indexOf('const ThemedToaster'));
  expect(layer).toContain('useThemeRootStyle()');
  expect(layer).toMatch(/<View style=\{style\}>/);
  expect(layer).toMatch(/\[FILL, isLight \? LIGHT_FILL : null, vars\]/);
  expect(layer).not.toContain('Platform.OS');
  // Around everything that is drawn: pages, drawers, pop-ups and toasts.
  const tree = app.slice(app.indexOf('<ThemeVarsLayer>'), app.indexOf('</ThemeVarsLayer>'));
  for (const part of ['<ThemedToaster />', '<PermissionModalProvider />']) expect(tree).toContain(part);
});

it('starts light themes from the dark values on both phones', () => {
  const context = readFileSync('context/ThemeContext.tsx', 'utf8');
  expect(context).toContain("const TURNED_LATER = Platform.OS !== 'web';");
  expect(context).toContain('if (isLight) return TURNED_LATER ? SYSTEM_ROOT_VARS : SYSTEM_LIGHT_ROOT_VARS;');
  expect(context).not.toMatch(/Platform\.OS === 'ios' \? SYSTEM/);
});
