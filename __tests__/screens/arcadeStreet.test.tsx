import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Linking } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ArcadeScreen from '../../screens/ArcadeScreen';
import { getArcadeGame } from '../../config/arcade-games';

const mockInject = jest.fn();
const mockNavigate = jest.fn(), mockBack = jest.fn(), mockProfile = jest.fn(), mockOptions = jest.fn();
const mockOwnEdge = jest.fn();
let mockKids = false;
let mockHardwareBack: (() => boolean) | undefined;
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  BackHandler: { addEventListener: (_: string, handler: () => boolean) => {
    mockHardwareBack = handler;
    return { remove: () => { mockHardwareBack = undefined; } };
  } },
  View: 'View', Text: 'Text', Pressable: 'Pressable', TextInput: 'TextInput', ScrollView: 'ScrollView', ActivityIndicator: 'ActivityIndicator', StatusBar: 'StatusBar',
  StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s, absoluteFill: {}, absoluteFillObject: {}, hairlineWidth: 1 },
  Platform: { OS: 'android', Version: 36, select: (o: Record<string, unknown>) => o.android ?? o.default },
  Linking: { openURL: jest.fn(async () => true) }, useWindowDimensions: () => ({ width: 390, height: 844 }),
}));
jest.mock('@react-native-async-storage/async-storage', () => ({ __esModule: true, default: { getItem: jest.fn(async () => null), setItem: jest.fn(async () => undefined) } }));
jest.mock('react-native-svg', () => ({
  __esModule: true, default: 'Svg', Circle: 'Circle', Defs: 'Defs', LinearGradient: 'LinearGradient',
  Path: 'Path', RadialGradient: 'RadialGradient', Rect: 'Rect', Stop: 'Stop',
}));
jest.mock('react-native-webview', () => ({ WebView: 'WebView' }));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('react-native-reanimated', () => ({ __esModule: true, default: { View: 'Animated.View' }, FadeOut: { duration: () => undefined } }));
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true, useNavigation: () => ({ navigate: mockNavigate, setOptions: mockOptions, goBack: mockBack, canGoBack: () => true }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'tr' } }) }));
jest.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data: undefined }), useMutation: () => ({}), useQueryClient: () => ({}) }));
jest.mock('../../components/common/Avatar', () => 'Avatar');
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/DeHubLoader', () => ({ ButtonLoader: 'ButtonLoader' }));
jest.mock('../../components/ui/PrimaryButton', () => 'PrimaryButton');
jest.mock('../../components/ScreenHeader', () => 'ScreenHeader');
jest.mock('../../components/Stages/SquareDoor', () => ({ SquareWorld: 'SquareWorld' }));
jest.mock('../../components/DM/BuilderSpaceSheet', () => 'BuilderSpaceSheet');
jest.mock('../../components/page/PageKit', () => ({ PageSection: 'PageSection', PageEmpty: 'PageEmpty', SceneGlass: 'SceneGlass' }));
jest.mock('../../components/Arcade/ArcadeFilterSheet', () => ({ __esModule: true, default: 'ArcadeFilterSheet', Ways: 'Ways', badgeUser: () => null }));
jest.mock('../../components/common/NameBadge', () => 'NameBadge');
jest.mock('../../hooks/useSearchFieldMaterial', () => ({ useSearchFieldMaterial: () => ({}), SEARCH_INPUT_CLEAR: {} }));
jest.mock('../../screens/ArcadePricing', () => ({ ArcadePricing: 'ArcadePricing' }));
jest.mock('../../context/UserProfileSheetContext', () => ({ useUserProfileSheet: () => ({ showUserProfile: mockProfile }) }));
jest.mock('../../hooks/useSwipeBack', () => ({ useOwnEdgeSwipe: () => mockOwnEdge() }));
jest.mock('../../context/AuthContext', () => ({ useUser: () => null }));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ theme: 'system' }) }));
jest.mock('../../context/RouteBusyContext', () => ({ useRouteBusy: () => undefined }));
jest.mock('../../theme/sceneText', () => ({ useSceneText: () => null }));
jest.mock('../../hooks/useKidsModeLock', () => ({ useKidsModeLock: () => mockKids }));
jest.mock('../../hooks/useSquareNow', () => ({ useSquareNow: () => undefined }));
jest.mock('../../services/user.service', () => ({}));
jest.mock('../../services/builder-arcade.service', () => ({}));
jest.mock('../../services/games.service', () => ({}));
jest.mock('../../libs/toast', () => ({ toastError: jest.fn() }));
jest.mock('../../libs/misc', () => ({ getAvatarUrl: (url: string) => url }));

let tree: ReactTestRenderer;
const all = (type: string) => tree.root.findAll((node) => (node.type as unknown) === type);
const open = async () => { await act(async () => { tree = create(<ArcadeScreen />, { createNodeMock: () => ({ injectJavaScript: mockInject, reload: jest.fn() }) }); }); };
const say = (data: string, url = 'https://riftn.com/arcade/street?top=47') => act(() => { all('WebView')[0].props.onMessage({ nativeEvent: { url, data } }); });

beforeEach(() => { jest.useFakeTimers(); jest.clearAllMocks(); mockKids = false; });
afterEach(() => { act(() => tree.unmount()); jest.useRealTimers(); });

it('opens the regular Build prompt for ideas and keeps playable submissions separate', async () => {
  await open();
  expect(all('WebView')[0].props.source.uri).toContain('&make=1&');
  say('arcade:ready');
  say('arcade:build', 'https://example.com');
  expect(mockNavigate).not.toHaveBeenCalled();
  say('arcade:build');
  expect(mockNavigate).toHaveBeenCalledWith('FeatureRequests', { composeRequest: true });
  say('arcade:submit');
  expect(Linking.openURL).toHaveBeenCalledWith(expect.stringMatching(/\/arcade\?submit=1$/));
});

it('opens the games and people the street names on the app\'s own screens', async () => {
  await open();
  say('arcade:ready');
  say('arcade:game:tide-crown:/arcade/tide-crown');
  expect(mockNavigate).toHaveBeenLastCalledWith('ArcadeGame', { slug: 'tide-crown' });
  say('arcade:game:tide-crown:/arcade/tide-crown?manual=1');
  expect(mockNavigate).toHaveBeenLastCalledWith('ArcadeGame', { slug: 'tide-crown', manual: true });
  say('arcade:game:okey:/arcade/okey');
  expect(mockNavigate).toHaveBeenLastCalledWith('Okey');
  say('arcade:game:kings-gambit:/arcade/kings-gambit/online');
  expect(mockNavigate).toHaveBeenLastCalledWith('ArcadeChessOnline');
  say('arcade:game:kings-gambit:/arcade/correspondence-chess?play=computer');
  expect(mockNavigate).toHaveBeenLastCalledWith('CorrespondenceChess', { play: 'computer' });
  say('arcade:person:arnoud');
  expect(mockProfile).toHaveBeenLastCalledWith('arnoud');
  say('arcade:person:https://github.com/alexngdev99');
  expect(Linking.openURL).toHaveBeenCalledWith('https://github.com/alexngdev99');
  say('arcade:game:square:/square');
  expect(all('SquareWorld')).toHaveLength(1);
  say('arcade:game:frostline:https://frostline-tatry.onrender.com/');
  expect(Linking.openURL).toHaveBeenLastCalledWith('https://frostline-tatry.onrender.com/');
  say('arcade:home');
  expect(mockOptions).toHaveBeenLastCalledWith({ animation: 'fade' });
  act(() => { jest.advanceTimersByTime(50); });
  expect(mockNavigate).toHaveBeenLastCalledWith('Root', { screen: 'Home' }, { pop: true });
  say('arcade:back');
  expect(mockBack).toHaveBeenCalled();
});

it('waits with a way back, and keeps its buttons just above the home line', async () => {
  await open();
  expect(all('WebView')[0].props.source.uri).toContain('?top=0&bottom=34&');
  expect(all('ButtonLoader')).toHaveLength(0);
  expect(all('Svg')).toHaveLength(1);
  act(() => { all('Pressable').find((node) => node.props.accessibilityLabel === 'common.goBack')!.props.onPress(); });
  expect(mockBack).toHaveBeenCalledTimes(1);
  say('arcade:ready');
  expect(all('Svg')).toHaveLength(0);
  expect(all('ButtonLoader')).toHaveLength(0);
});

it('steps back once the street lights itself, and keeps the way out', async () => {
  await open();
  const page = all('WebView')[0];
  say('arcade:lights');
  expect(all('Svg')).toHaveLength(0);
  expect(all('WebView')[0]).toBe(page);
  expect(all('ButtonLoader')).toHaveLength(0);
  act(() => { all('Pressable').find((node) => node.props.accessibilityLabel === 'common.goBack')!.props.onPress(); });
  expect(mockBack).toHaveBeenCalledTimes(1);
});

it('restores moonlight on renderer recovery without starting a second street', async () => {
  await open();
  say('arcade:lights');
  say('arcade:ready');
  act(() => { all('WebView')[0].props.onRenderProcessGone(); });
  expect(all('Svg')).toHaveLength(1);
  expect(all('WebView')).toHaveLength(1);
  say('arcade:lights');
  expect(all('Svg')).toHaveLength(0);
});

it.each(['https://riftn.com', 'https://riftn.com/'])('accepts Android street events from %s before the timeout', async (origin) => {
  await open();
  const page = all('WebView')[0];
  expect(page.props.onShouldStartLoadWithRequest({ url: origin })).toBe(false);
  expect(page.props.onShouldStartLoadWithRequest({ url: page.props.source.uri })).toBe(true);
  say('arcade:lights', origin);
  expect(all('Svg')).toHaveLength(0);
  say('arcade:ready', origin);
  act(() => { jest.advanceTimersByTime(21_000); });
  expect(all('WebView')[0]).toBe(page);
  say('arcade:game:square:/square', origin);
  expect(mockInject).toHaveBeenLastCalledWith("window.dispatchEvent(new Event('arcade:covered'));window.dispatchEvent(new Event('blur'));true;");
});

it('only listens to its own page', async () => {
  await open();
  say('arcade:game:tide-crown:/arcade/tide-crown', 'https://example.com/arcade/street');
  say('arcade:game:tide-crown:/arcade/tide-crown', 'https://riftn.com.example.com');
  say('arcade:game:tide-crown:/arcade/tide-crown', 'https://riftn.com/arcade/street-other');
  say('arcade:game:tide-crown:/arcade/tide-crown', 'http://riftn.com');
  expect(mockNavigate).not.toHaveBeenCalled();
});

it('remembers who prefers the list, and has a way back to the street', async () => {
  await open();
  say('arcade:ready');
  say('arcade:list');
  expect(all('WebView')).toHaveLength(0);
  expect(AsyncStorage.setItem).toHaveBeenLastCalledWith('riftn.arcade.list', '1');
  act(() => { all('PrimaryButton').find((node) => node.props.title === 'arcade.walkStreet')!.props.onPress(); });
  expect(all('WebView')).toHaveLength(1);
});

it('allows a retry after a transient failure without saving a list preference', async () => {
  await open();
  say('arcade:list');
  expect(all('WebView')).toHaveLength(0);
  expect(AsyncStorage.setItem).not.toHaveBeenCalled();
  act(() => { all('PrimaryButton').find((node) => node.props.title === 'arcade.walkStreet')!.props.onPress(); });
  expect(all('WebView')).toHaveLength(1);
  act(() => { jest.advanceTimersByTime(21_000); });
  expect(all('WebView')).toHaveLength(0);
});

it('allows time for the first frame after the lights appear but bounds the wait', async () => {
  await open();
  act(() => { jest.advanceTimersByTime(15_000); });
  say('arcade:lights');
  act(() => { jest.advanceTimersByTime(10_000); });
  expect(all('WebView')).toHaveLength(1);
  say('arcade:lights');
  act(() => { jest.advanceTimersByTime(11_000); });
  expect(all('WebView')).toHaveLength(0);
});

it('keeps the square off the street in Kids Mode', async () => {
  mockKids = true;
  await open();
  expect(all('WebView')[0].props.source.uri).toContain('without=square,hq');
  expect(all('WebView')[0].props.source.uri).toContain('&make=0&');
  say('arcade:build');
  say('arcade:submit');
  expect(mockNavigate).not.toHaveBeenCalled();
  expect(Linking.openURL).not.toHaveBeenCalled();
});

it('lets the board consume Back only while open on the trusted street', async () => {
  await open();
  say('arcade:ready');
  say('arcade:boards:open', 'https://example.com');
  expect(mockHardwareBack?.()).toBeFalsy();
  say('arcade:boards:open');
  expect(mockHardwareBack?.()).toBe(true);
  expect(mockInject).toHaveBeenLastCalledWith(expect.stringContaining('arcade:boards-back'));
  say('arcade:boards:closed');
  expect(mockHardwareBack?.()).toBeFalsy();
  expect(mockBack).not.toHaveBeenCalled();
});

it('opens rankings without 3D and leaves the list preference alone', async () => {
  await open();
  say('arcade:ready');
  say('arcade:list');
  const boards = () => all('PrimaryButton').find(node => node.props.title === 'leaderboard.title');
  act(() => boards()!.props.onPress());
  expect(all('WebView')[0].props.source.uri).toContain('&boards=1');
  say('arcade:boards:ready');
  say('arcade:back');
  expect(boards()).toBeTruthy();
  expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);
});

it('walks into HQ from the street', async () => {
  await open();
  expect(all('WebView')[0].props.source.uri).toContain('&hq=1&');
  say('arcade:game:hq:/build?hq=1');
  expect(mockNavigate).toHaveBeenCalledWith('FeatureRequests', { hqFrom: 'arcade' });
});

it('tells the street which newer games it can open, and only names ones it has', async () => {
  await open();
  const opens = new URL(all('WebView')[0].props.source.uri).searchParams.get('opens')!.split(',');
  expect(opens).toEqual(['smashed', 'last-chad-standing']);
  opens.forEach((slug) => expect(getArcadeGame(slug)).toBeTruthy());
  say('arcade:game:last-chad-standing:/arcade/last-chad-standing');
  expect(mockNavigate).toHaveBeenCalledWith('ArcadeGame', { slug: 'last-chad-standing' });
});

it('stays in the street when a swipe looks round, and leaves with the back button', async () => {
  await open();
  say('arcade:ready');
  expect(mockOwnEdge).toHaveBeenCalled();
  expect(mockOptions).toHaveBeenCalledWith({ gestureEnabled: false });
  const surface = tree.root.findAll((node) => (node.type as unknown) === 'View' && node.props.onTouchCancel)[0];
  act(() => { surface.props.onTouchStart(); surface.props.onTouchCancel(); });
  expect(mockHardwareBack!()).toBe(true);
  expect(mockBack).not.toHaveBeenCalled();
  act(() => { jest.advanceTimersByTime(4000); });
  expect(mockHardwareBack!()).toBe(false);
  act(() => { surface.props.onTouchCancel(); surface.props.onTouchStart(); });
  expect(mockHardwareBack!()).toBe(false);
  say('arcade:list');
  expect(mockOptions).toHaveBeenLastCalledWith({ gestureEnabled: true });
});

it('leaves a street the phone has ended alone until the game over it is closed', async () => {
  await open();
  say('arcade:ready');
  say('arcade:game:square:/square');
  act(() => { all('WebView')[0].props.onRenderProcessGone(); });
  expect(all('WebView')).toHaveLength(0);
  act(() => { all('SquareWorld')[0].props.onLeave(); });
  expect(all('WebView')).toHaveLength(1);
  act(() => { all('WebView')[0].props.onRenderProcessGone(); });
  expect(all('WebView')).toHaveLength(1);
});
