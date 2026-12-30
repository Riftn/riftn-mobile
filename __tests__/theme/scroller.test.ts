import { SCROLLER_COLORS, isMonoAccent, luminance, onAccent, scrollerColor, softAccent } from '../../theme/scrollerColors';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { isBuildingTheme, isSetupTheme } from '../../theme/buildingTheme';
import { APP_THEMES, LIGHT_PAIRS, effectiveTheme, isLightChoice } from '../../theme/colors';
import { getThemeSkin } from '../../theme/skins';
import { themeAccent, tintSkin } from '../../theme/themeColor';

it('keeps Minimal layout when light mode is enabled', () => {
  expect(effectiveTheme('minimal-light')).toBe('minimal');
  expect(isLightChoice('minimal-light')).toBe(true);
  expect(isLightChoice('minimal')).toBe(false);
});

it('keeps the saved theme registry compatible and offers every family in setup', () => {
  expect(APP_THEMES.slice(-4)).toEqual(['scroller', 'scroller-light', 'immersive', 'immersive-light']);
  const choices = APP_THEMES.filter(isSetupTheme);
  expect(choices).toContain('system');
  expect(choices).toContain('scroller');
  expect(isBuildingTheme('scroller')).toBe(true);
  expect(choices).toContain('scroller-light');
  expect(choices).toContain('immersive');
  expect(choices).toContain('immersive-light');
  expect(choices).not.toContain('colourful');
  const read = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8');
  expect(read('screens/auth/OnboardingScreen.tsx')).toContain('<ThemePicker />');
  expect(read('components/Settings/ThemePicker.tsx')).toContain('APP_THEMES.filter(isSetupTheme)');
  expect(read('screens/auth/SetProfileScreen.tsx')).toContain('<ThemePicker />');
  expect(read('components/Settings/AppearancePanel.tsx')).toContain('<ThemePicker appearance />');
  expect(read('components/Settings/ThemePicker.tsx')).toContain('appearance ? APP_THEMES : setupThemes');
  expect(read('components/Settings/ThemePicker.tsx')).toContain('isBuildingTheme(value) &&');
});

it('keeps the Messages tab count readable on every theme accent', () => {
  expect(softAccent([255, 255, 255])).toBe('#FFFFFF');
  expect(onAccent(softAccent([255, 255, 255]))).toBe('#000000');
  for (const theme of APP_THEMES) {
    const fill = softAccent(themeAccent(theme, {}, []));
    const [a, b] = [luminance(fill), luminance(onAccent(fill))];
    expect((Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)).toBeGreaterThanOrEqual(4.5);
  }
});

it('preserves black ink on lime controls through the runtime colour pass', () => {
  const skin = tintSkin(getThemeSkin('scroller')!, themeAccent('scroller', { scroller: 79 }, []));
  expect(skin.centre.backgroundColor).toBe('#C1FF39');
  expect(skin.centreIcon).toBe('#000000');
  expect(skin.barFill.backgroundColor).toBe('#000000');
});

it('starts Scroller on black and white with black ink on the white centre key', () => {
  const skin = tintSkin(getThemeSkin('scroller')!, themeAccent('scroller', {}, []));
  expect(skin.centre.backgroundColor).toBe('#FFFFFF');
  expect(skin.centreIcon).toBe('#000000');
  expect(isMonoAccent(scrollerColor().hex)).toBe(true);
  expect(onAccent('#FFFFFF')).toBe('#000000');
  expect(onAccent('#0B0B0D')).toBe('#FFFFFF');
});

it('offers page controls only on wide Scroller Home without replacing swipe paging', () => {
  const screen = readFileSync(resolve(__dirname, '../../screens/ShortsViewerScreen.tsx'), 'utf8');
  expect(screen).toContain('home && SCREEN_WIDTH >= 768 && !isLiveSlide(activeItem)');
  expect(screen).toContain('index < 0 || index >= items.length');
  expect(screen).toContain('settlePaging(offset)');
});

it('resolves saved Scroller colors and falls back to black and white for missing or unknown values', () => {
  expect(SCROLLER_COLORS[0].hue).toBe(-1);
  expect(SCROLLER_COLORS[0].label).toBe('settings.scrollerMono');
  expect(scrollerColor().hex).toBe('#FFFFFF');
  expect(scrollerColor(-1)).toBe(scrollerColor());
  expect(scrollerColor(12345)).toBe(scrollerColor());
  expect(scrollerColor(79).hex).toBe('#C1FF39');
  expect(new Set(SCROLLER_COLORS.map(c => c.hue)).size).toBe(SCROLLER_COLORS.length);
  for (const color of SCROLLER_COLORS) {
    expect(scrollerColor(color.hue)).toBe(color);
    const channels = [1, 3, 5].map(i => parseInt(color.hex.slice(i, i + 2), 16) / 255)
      .map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    const luminance = channels[0] * 0.2126 + channels[1] * 0.7152 + channels[2] * 0.0722;
    expect((luminance + 0.05) / 0.05).toBeGreaterThan(7);
    const skin = tintSkin(getThemeSkin('scroller')!, themeAccent('scroller', { scroller: color.hue }, []));
    expect(skin.centre.backgroundColor).toBe(color.hex);
    expect(skin.centreIcon).toBe('#000000');
    expect(skin.tabIconActive).toBe(color.hex);
    expect(skin.barFill.backgroundColor).toBe('#000000');
  }
});

it('opens LIVE from Home with the room playing under discovery and keeps the first snap separate', () => {
  const read = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8');
  const home = read('screens/ShortsViewerScreen.tsx');
  expect(home).toContain('onPress={home.openLive}');
  const toolbar = home.slice(home.indexOf('<View style={railStyles.toolbar}'), home.indexOf('const railStyles'));
  expect(toolbar).toMatch(/\{filters\}[\s\S]*dehub-mark\.png[\s\S]*\{search\}[\s\S]*\{tabs\}/);
  // Under an iPhone's island or notch: one row, no logo.
  expect(home).toContain('{oneRow ? <>{filters}{tabs}{search}</> : (');
  expect(home).toMatch(/const filters = \([\s\S]*home\.openMenu[\s\S]*const search = \([\s\S]*ScreenNames\.Explore[\s\S]*const tabs = <HomeCategories/);
  expect(home.slice(home.indexOf('function HomeCategories'), home.indexOf('function ScrollerHomeHeader'))).toMatch(/home\.openLive[\s\S]*"following"[\s\S]*filters\.forYou[\s\S]*homeTypes\.slice\(1\)/);
  expect(home.slice(home.indexOf('function HomeCategories'), home.indexOf('function ScrollerHomeHeader'))).not.toContain('name="Settings"');
  expect(home).toContain('homeTypes.slice(1).map');
  // One header above the feed: a tab switch rebuilds only the slides, and Activity has no label of its own.
  expect(home).toContain('<ScrollerHomeHeader home={mode} hidden={liveSlide} />');
  expect(home).not.toContain('"Activity")} {activityOpen');
  expect(home).toContain('selected && railStyles.current');
  expect(home).toContain('style={railStyles.line}');
  const live = read('components/Shorts/ScrollerLive.tsx');
  expect(live).toContain('intro + height * i');
  expect(live).toContain('swipeRooms(liveStreamRows(query.data).filter(publicPost), isAuthorBlocked)');
  expect(live).toContain('useSettledAutoplay(allowed && active, room.streamId');
  expect(live).toContain('key={room.streamId}');
  expect(live).toContain('roomPreview={preview}');
  expect(live).toContain('outputRange: [-intro / 2, 0]');
  expect(live).toContain('onScroll={trackRoom}');
  expect(live).toContain('useNativeDriver: true');
  expect(live).toContain('translateY: lift');
  expect(live).toContain('rooms.length ? 112 : 44');
  expect(live).toContain('disabled={query.isFetching}');
  expect(read('components/Upload/ScheduleSheet.tsx')).toContain('compact={kind === "live"}');
  expect(read('components/Upload/TimeWheel.tsx')).toContain('if (moving.current) settle(');
  // Live rooms play inline; only a finished replay from Recent streams opens the full viewer.
  expect(live.split('ScreenNames.LiveViewer').length - 1).toBe(1);
  expect(live).toContain('const openReplay = (r: Replay) => navigation.navigate(ScreenNames.LiveViewer');
  expect(home).toContain('onClose={leaveInlineRoom}');
  const player = read('components/VideoPlayer/LiveStreamPlayer.tsx');
  expect(player).toContain('if (embedded) return Gesture.Race(tap)');
  expect(player).toContain('if (!embedded) navigation.setOptions');
  expect(player).toContain('onCloseRoom={onCloseRoom}');
  expect(live).toContain('snapToOffsets={stops}');
  expect(live).toContain('expanded ? rooms : rooms.slice(0, 1)');
  expect(live).toContain('onMomentumScrollEnd={e => settle(e.nativeEvent.contentOffset.y)}');
  expect(live).toContain('ScreenNames.Upload, { live: true }');
});

it('keeps Home in the pager and reserves the root safe area once', () => {
  const read = (path: string) => readFileSync(resolve(__dirname, '../..', path), 'utf8');
  const viewer = read('screens/ShortsViewerScreen.tsx');
  expect(read('screens/HomeScreen.tsx')).not.toContain('onBrowse');
  expect(viewer).toContain('onFeedMenu={home?.openMenu}');
  expect(viewer).toContain('followingOnly: home.following');
  expect(viewer).toContain('postType: home.postType');
  expect(viewer).toContain('(home || overBar) && { paddingBottom: TAB_BAR_PILL_HEIGHT }');
  // A Short opened from anywhere else keeps the same bar in Scroller, only there.
  expect(viewer).toContain('const overBar = !home && theme === "scroller"');
  expect(viewer).toContain('<StandaloneTabBar docked overViewer');
  expect(read('navigation/FloatingBottomTabBar.tsx')).toContain('const edgeBar = scroller ||');
  expect(read('navigation/FloatingBottomTabBar.tsx')).toContain('edgeBar && { bottom: 0, paddingHorizontal: 0, paddingBottom: lift');
});

it('opens the current post from the picture, caption and action rail while keeping filters available', () => {
  const read = (path: string) => readFileSync(resolve(__dirname, '../..', path), 'utf8');
  const viewer = read('screens/ShortsViewerScreen.tsx');
  expect(viewer).toContain('onFeedMenu={home ? openOptions : undefined}');
  expect(viewer).toContain('Gesture.Race(makeScrollerHold(), hidePan)');
  expect(viewer).toContain('const hold = onFeedMenu ? makeScrollerHold()');
  expect(viewer).toContain('onPress={home.openMenu} onLongPress={openOptions}');
  expect(viewer).toContain('onLongPress={() => tray.open({ tokenId })}');
  expect(viewer).toContain('!home && !preferSide && (toolsVisible || paused)');
  expect(viewer).toContain('scrollerActions={(home || overBar) && index === activeIndex ? scrollerActions : undefined}');
  expect(read('components/common/PostOptionsMenu.tsx')).toContain('scroller?.filters ??');
  expect(read('components/Shorts/ScrollerControls.tsx')).toContain('onValueChange={onVolume}');
});

it('leaves live previews and warnings on filters and keeps video tools off still posts', () => {
  const viewer = readFileSync(resolve(__dirname, '../../screens/ShortsViewerScreen.tsx'), 'utf8');
  expect(viewer).toContain('!isLiveSlide(activeItem) && !isMatureCovered(activeItem) && !activeWarning');
  expect(viewer).toContain('showOptionsMenu && !hasPost');
  expect(viewer).toContain('isReelVideo(activeItem) && !reelStillOf(activeItem)');
  expect(viewer).toContain('player={(home ? scrollerVideo');
  expect(viewer).toContain('scrollerVideo || scrollerSoundtrack ? volume : undefined');
});

it('keeps selected menu tiles distinct at every Scroller accent', () => {
  for (const color of SCROLLER_COLORS) {
    const skin = tintSkin(getThemeSkin('scroller')!, themeAccent('scroller', { scroller: color.hue }, []));
    expect(skin.stripActive.borderColor).toBe(skin.tabIconActive);
    expect(skin.card.backgroundColor).not.toBe(skin.page);
    expect(skin.stripActive.backgroundColor).not.toBe(skin.strip.backgroundColor);
  }
});

it('gives Scroller a light half and keeps the light toggle inside a theme', () => {
  expect(effectiveTheme('scroller-light')).toBe('scroller');
  expect(isLightChoice('scroller-light')).toBe(true);
  expect(LIGHT_PAIRS).toEqual({ system: 'system-light', minimal: 'minimal-light', scroller: 'scroller-light', immersive: 'immersive-light' });
  const read = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8');
  const settings = read('screens/AccountSettingsScreen.tsx');
  expect(settings).toContain('rightContent={canToggleMode ? (');
  expect(settings).not.toContain('"system-light"');
});

it('uses the selected accent for tabs and search and a neutral surface after following', () => {
  const read = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8');
  expect(read('components/ui/GlassFollowButton.tsx')).toContain('scroller && settled ? skin?.strip : skin?.centre');
  expect(read('components/ui/GlowTabs.tsx')).toContain('backgroundColor: skin?.tabIconActive');
  expect(read('hooks/useSearchFieldMaterial.ts')).toContain('borderColor: focused ? skin.tabIconActive');
  for (const color of SCROLLER_COLORS) {
    const skin = tintSkin(getThemeSkin('scroller')!, themeAccent('scroller', { scroller: color.hue }, []));
    expect(skin.strip.backgroundColor).not.toBe(skin.centre.backgroundColor);
    expect(skin.tabIcon).toBe('#FFFFFF');
  }
});

it('shares the Shorts layout choice between the post menu and the visible slides', () => {
  const viewer = readFileSync(resolve(__dirname, '../../screens/ShortsViewerScreen.tsx'), 'utf8');
  expect(viewer).toContain('shortsLayout={{ side: preferSide, toggle: toggleLayout }}');
  expect(viewer).toContain('preferSide={preferSide}');
  expect(viewer).toContain('AsyncStorage.setItem(SHORTS_LAYOUT, next)');
  // Immersive keeps its own choice, on the side until the reader changes it.
  expect(viewer).toContain('AsyncStorage.setItem(IMMERSIVE_SHORTS_LAYOUT, next)');
  expect(viewer).toContain('useState(savedImmersiveSide ?? true)');
  expect(viewer).toContain('const immersiveRail = appTheme.theme === "immersive";');
  expect(viewer).toContain('right: side ? (immersiveRail ? railRight + 60 : EDGE + 56) : EDGE');
  expect(viewer).toContain('style={side ? [styles.actionCell, scrollerAction && styles.scrollerCell] : styles.actionRowCell}');
  // One size for the whole side rail, the heart included, on every theme.
  expect(viewer).toContain('const RAIL_ICON = 25;');
  expect(viewer).toContain('<HeartIcon liked={thumbMine} size={side ? RAIL_ICON : scroller ? 25 : 20}');
});

it('gives Scroller a light half and keeps the light toggle inside a theme', () => {
  expect(effectiveTheme('scroller-light')).toBe('scroller');
  expect(isLightChoice('scroller-light')).toBe(true);
  expect(LIGHT_PAIRS).toEqual({ system: 'system-light', minimal: 'minimal-light', scroller: 'scroller-light', immersive: 'immersive-light' });
  const read = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8');
  const settings = read('screens/AccountSettingsScreen.tsx');
  expect(settings).toContain('rightContent={canToggleMode ? (');
  expect(settings).not.toContain('"system-light"');
});

it('gives selectable preview themes the same localized badge and accessible status', () => {
  const picker = readFileSync(resolve(__dirname, '../../components/Settings/ThemePicker.tsx'), 'utf8');
  expect(picker).toContain('isBuildingTheme(value) ? `${label}: ${previewLabel}` : label');
  expect(picker).toContain('>{previewLabel}</Text>');
  expect(picker).not.toContain('settings.themeBuilding');
});

it('pairs filters with the centre foreground and uses flat search headers in Scroller', () => {
  const read = (file: string) => readFileSync(resolve(__dirname, '../..', file), 'utf8');
  expect(read('components/Home/FeedFilterPanel.tsx')).toContain('color: skin.centreIcon');
  expect(read('components/ui/FeedPillSurface.tsx')).toContain('StyleSheet.absoluteFill, skin.strip]');
  expect(read('components/Search/ExploreCleanList.tsx')).toContain('active && { backgroundColor: scroller.centre.backgroundColor }');
  for (const color of SCROLLER_COLORS) {
    const skin = tintSkin(getThemeSkin('scroller')!, themeAccent('scroller', { scroller: color.hue }, []));
    expect(skin.centreIcon).not.toBe(skin.centre.backgroundColor);
  }
});
