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
  expect(skin.card.backgroundColor).toBe(skin.pillTint);
  expect(skin.pillTint).toMatch(/,0\.45\)$/);
});

it('uses the post surface for chat without a second layer over the inbox', () => {
  const source = (path: string) => readFileSync(resolve(__dirname, '../..', path), 'utf8');
  for (const path of ['components/Home/FeedCard.tsx', 'components/theme/CardFrost.tsx', 'screens/DirectMessagesScreen.tsx']) {
    expect(source(path)).toContain('skin.card');
  }
  // Both chats stand on that surface, with the wallpaper blurred under it.
  for (const path of ['screens/ChatScreen.tsx', 'screens/LiveChatScreen.tsx']) {
    expect(source(path)).toContain('<ChatFrost />');
    expect(source(path)).not.toContain('WINTER_PANEL');
  }
  expect(source('components/DM/ChatCard.tsx')).toContain('theme === "winter" && skin?.card');
  expect(source('screens/DirectMessagesScreen.tsx')).not.toContain('dm-winter-panel');
});

it('ships separate full-size Winter views and a small picker image for offline use', () => {
  for (const name of ['portrait', 'landscape', 'preview']) {
    const path = resolve(__dirname, '../../assets/winter', name + '.json');
    const { uri, width, height } = JSON.parse(readFileSync(path, 'utf8'));
    expect(width > height).toBe(name === 'landscape');
    expect(uri).toMatch(/^data:image\/webp;base64,UklGR/);
    expect(uri.length).toBeLessThan(name === 'preview' ? 32_000 : 400_000);
  }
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
  expect(winter).toContain('subscribeFeedContact(onContact)');
  expect(winter).toContain('remainingListQuietMs(300)');
  expect(winter).toContain('clearTimeout(resume)');
  for (const gate of ['reduceMotionChanged', 'isVisualActive()', 'isThemeBackdropVisible()', '!isAnyListScrolling()', 'isLowEndDevice()']) {
    expect(winter).toContain(gate);
  }
});
