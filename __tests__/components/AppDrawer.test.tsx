import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { Keyboard } from 'react-native';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import AppDrawer, { HomeShortcuts } from '../../components/Home/AppDrawer';
import { toggleHomeShortcut, writeNavOrder } from '../../libs/navOrder';
import { writeMenuFavorites } from '../../libs/menuFavorites';
import { storage } from '../../libs/storage';

const mockDispatch = jest.fn();
let mockSignedIn = true;
let mockBalance = 500;
let mockWallet = '0xmember';
let mockDigitalPurchasesEnabled = true;
let mockActiveScreen = 'DM';
const mockOpenLink = jest.fn();
const mockRequireAuth = jest.fn();
// Most cases press pages from every group, so they read the all-on-one-page layout.
let mockMenuLayout = 'sections';
let mockDrop: ((id: string, x: number, y: number) => boolean) | undefined;
let mockDraggingId: string | null = null;
jest.mock('../../components/Premium/PremiumMark', () => ({ PremiumMark: () => null }));
jest.mock('../../libs/haptics', () => { const f = jest.fn(async () => {}); return { Haptics: { impactAsync: f, selectionAsync: f, notificationAsync: f, ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy', Soft: 'soft', Rigid: 'rigid' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' } }, haptic: { tap: jest.fn(), press: jest.fn(), select: jest.fn(), success: jest.fn(), error: jest.fn() }, tapVibrationEnabled: () => true, setTapVibrationEnabled: jest.fn(), subscribeTapVibration: () => () => {} }; });
jest.mock('../../hooks/useAppPrefs', () => ({ useAppPrefs: () => ({ menuLayout: mockMenuLayout }) }));
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('../../libs/profiles', () => ({ currentProfileId: jest.fn(() => null), listProfiles: jest.fn(async () => []) }));
jest.mock('../../components/ui/GlassModal', () => ({ visible, children }: { visible: boolean; children: React.ReactNode }) => visible ? children : null);
jest.mock('../../components/Home/MenuAccountSwitcher', () => ({ __esModule: true, default: () => null }));
// The system theme, without the native modules the real provider loads.
jest.mock('../../context/ThemeContext', () => ({
  useAppTheme: () => ({ isMinimal: false, isLight: false, colors: jest.requireActual('../../theme/colors').systemColors }),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 0 }) }));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', TextInput: 'TextInput', TouchableOpacity: 'TouchableOpacity', ScrollView: 'ScrollView', Image: 'Image',
  Platform: { OS: 'android' },
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
  useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
  StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s },
  BackHandler: { addEventListener: () => ({ remove: jest.fn() }) },
  Keyboard: { dismiss: jest.fn() },
  I18nManager: { isRTL: false },
}));
jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext(undefined),
  NavigationRouteContext: require('react').createContext(undefined),
  CommonActions: { navigate: (payload: unknown) => ({ type: 'NAVIGATE', payload }) },
  useNavigation: () => ({ dispatch: mockDispatch }),
  useNavigationState: (select: (state: unknown) => unknown) => select({ index: 0, routes: [
    { name: 'App', state: { index: 0, routes: [mockActiveScreen === 'DM'
      ? { name: 'Root', state: { index: 0, routes: [{ name: 'DM' }] } }
      : { name: mockActiveScreen }] } },
  ] }),
}));
jest.mock('react-native-gesture-handler', () => ({
  GestureDetector: ({ children }: { children: React.ReactNode }) => children,
  Gesture: { Native: () => ({}), Pan: () => {
    const gesture: Record<string, unknown> = {};
    ['activeOffsetY', 'failOffsetX', 'onBegin', 'simultaneousWithExternalGesture', 'activeOffsetX', 'failOffsetY', 'enabled', 'onStart', 'onUpdate', 'onEnd', 'onFinalize'].forEach(key => { gesture[key] = () => gesture; });
    return gesture;
  } },
}));
jest.mock('../../components/common/Reorder', () => ({
  ReorderItem: ({ children }: { children: React.ReactNode }) => children,
  useReorder: ({ ids, onDropOutside }: { ids: string[]; onDropOutside?: typeof mockDrop }) => {
    if (onDropOutside) mockDrop = onDropOutside;
    return { order: ids, draggingId: onDropOutside ? mockDraggingId : null, scrollRef: undefined, onViewportLayout: undefined, ctx: { layouts: { value: {} }, scroll: { value: 0 } } };
  },
  justDropped: () => false,
}));
jest.mock('react-native-reanimated', () => ({
  __esModule: true, default: { View: 'View', ScrollView: 'ScrollView' },
  useSharedValue: (value: unknown) => ({ value }), useAnimatedStyle: () => ({}), useAnimatedReaction: () => undefined,
  withTiming: (value: unknown) => value, runOnJS: (fn: unknown) => fn,
  Easing: { bezier: jest.fn() }, interpolate: jest.fn(),
  useDerivedValue: (fn: () => unknown) => ({ value: fn() }),
  LinearTransition: { duration: () => ({ easing: () => undefined }) },
  useReducedMotion: () => false,
}));
jest.mock('../../components/Home/MenuFrost', () => {
  const R = jest.requireActual('react');
  return {
    __esModule: true, default: 'MenuFrost',
    MenuFrostAccent: R.createContext(null),
    frostKind: (theme: string, hasSkin: boolean) => (hasSkin ? (['hazy', 'osaka', 'jungle'].includes(theme) ? theme : 'plain') : null),
    frostControlFills: () => ({ idle: 'rgba(255,255,255,0.055)', active: 'rgba(200,215,235,0.16)' }),
    prewarmMenuFrost: () => undefined,
  };
});
jest.mock('../../components/common/Avatar', () => 'Avatar');
jest.mock('expo-image', () => ({ Image: Object.assign(() => null, { prefetch: async () => true }) }));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/Search/SearchRequestPrompt', () => 'SearchRequestPrompt');
jest.mock('../../components/ui/FrostedPill', () => 'FrostedPill');
jest.mock('../../components/ui/SheetGlass', () => ({ __esModule: true, default: 'SheetGlass', SheetGlassFill: 'SheetGlassFill' }));
jest.mock('../../components/ui/SheetBackdrop', () => ({
  __esModule: true, default: 'SheetBackdrop',
  useSheetBackdrop: () => ({ blur: null, blurred: false, scrim: 'rgba(0,0,0,0.55)', light: false }),
}));
jest.mock('../../config/storefront', () => ({
  get DIGITAL_PURCHASES_ENABLED() { return mockDigitalPurchasesEnabled; },
  // Off the App Store build, Tokens are spendable wherever purchases are.
  get TOKEN_SPENDING_ENABLED() { return mockDigitalPurchasesEnabled; },
}));
jest.mock('../../context/AuthContext', () => ({
  useAuthState: () => ({ isSignedIn: mockSignedIn }),
  useAuthActions: () => ({ signOut: jest.fn(), requireAuth: mockRequireAuth }),
  useUser: () => mockSignedIn ? { username: 'member', address: mockWallet, followers: 3, followings: 2, ownBadgeBalance: mockBalance } : null,
}));
const mockLedger = { enabled: false, balance: '0' };
jest.mock('../../hooks/useAppTokens', () => ({
  useAppTokensConfig: () => ({ data: { enabled: mockLedger.enabled } }),
  useAppTokens: () => ({ data: { balance: mockLedger.balance } }),
}));
jest.mock('../../libs/misc', () => ({ getAvatarUrl: () => '', getBadgeUrlFor: () => undefined, getBadgeHoverOpticalStyle: () => ({}) }));
jest.mock('../../libs', () => ({ toastError: jest.fn(), toastInfo: jest.fn() }));
jest.mock('../../libs/links.utils', () => ({ openInApp: (url: string) => mockOpenLink(url) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../components/FanBadge/FanBadgeEntry', () => ({
  FanBadgeEntry: () => require('react').createElement(require('react-native').View, { testID: 'fan-badge-entry', accessibilityLabel: 'fanBadge.title' }),
}));
jest.mock('../../components/FanBadge/FanBadgeArt', () => ({ FanBadgeArt: () => null, FlagArt: () => null }));

const destinations = [
  ['nav.profile', 'Profile'], ['nav.explore', 'Explore', true],
  ['nav.notifications', 'Notifications'], ['nav.messages', 'DM', true],
  ['nav.communities', 'Communities'], ['nav.assistant', 'AIChat', true], ['nav.settings', 'AccountSettings'],
  ['nav.leaderboard', 'Leaderboard'], ['nav.stats', 'Stats'], ['nav.bookmarks', 'MyLibrary', false, { initialTab: 'saved' }], ['myFiles.title', 'MyFiles'],
  ['nav.wallet', 'Dpay', false, { initialTab: 'wallet' }],
  ['nav.events', 'Events'], ['nav.stages', 'Stages'], ['nav.featureRequests', 'FeatureRequests'],
  ['nav.staking', 'Dpay', false, { initialTab: 'stake' }], ['nav.superpowers', 'SuperPowers'],
  ['nav.governance', 'Governance'], ['nav.dao', 'Dao'], ['screens.work', 'Work'],
  ['nav.affiliate', 'Affiliate'], ['nav.careers', 'Careers'], ['screens.stores', 'Stores'], ['nav.nfts', 'Fractions', false, { tab: 'nfts' }],
  ['nav.agents', 'Agents'], ['nav.ads', 'Ads'], ['nav.tv', 'TV'], ['nav.arcade', 'Arcade'],
  ['nav.converter', 'Converter'], ['nav.migrate', 'Migrate'], ['nav.guide', 'Guide'],
  ['nav.connectAi', 'Connect'],
] as const;

beforeEach(() => { jest.clearAllMocks(); mockSignedIn = true; mockWallet = '0xmember'; mockBalance = 500; mockDigitalPurchasesEnabled = true; mockActiveScreen = 'DM'; mockMenuLayout = 'sections'; mockLedger.enabled = false; mockLedger.balance = '0'; });

it('keeps Main visible when the first tile is dropped on Favorites', () => {
  mockMenuLayout = 'tabs';
  writeMenuFavorites([]);
  mockDraggingId = 'nav.profile';
  const view = render(<AppDrawer visible onClose={jest.fn()} />, {
    createNodeMock: ({ props }) => ({
      measureInWindow: (measure: (x: number, y: number, w: number, h: number) => void) =>
        measure((props as { accessibilityLabel?: string }).accessibilityLabel === 'nav.groups.favorites' ? 0 : 100, 0, 40, 40),
    }),
  });
  mockDraggingId = null;
  act(() => { expect(mockDrop?.('nav.profile', 20, 20)).toBe(true); });
  expect(view.getByLabelText('nav.explore')).toBeTruthy();
  expect(view.queryByTestId('menu-favorite-toggle-nav.profile')).toBeNull();
  fireEvent.press(view.getByLabelText('nav.groups.favorites'));
  expect(view.getByLabelText('nav.profile')).toBeTruthy();
  act(() => writeMenuFavorites([]));
});

it.each([false, true])('opens the Favorites editor only from its pencil (populated: %s)', (populated) => {
  mockMenuLayout = 'tabs';
  writeMenuFavorites(populated ? ['nav.profile'] : []);
  const view = render(<AppDrawer visible onClose={jest.fn()} />);
  fireEvent.press(view.getByLabelText('nav.groups.favorites'));
  // An empty page explains itself; one with icons keeps the bare pencil.
  expect(!!view.queryByText('nav.favorites.emptyTitle')).toBe(!populated);
  expect(!!view.queryByText('nav.favorites.edit')).toBe(!populated);
  expect(view.queryByTestId('menu-favorite-toggle-nav.profile')).toBeNull();
  fireEvent.press(view.getByRole('button', { name: 'nav.favorites.edit' }));
  expect(view.getByTestId('menu-favorite-toggle-nav.profile').props.accessibilityState.selected).toBe(populated);
  fireEvent.press(view.getByText('common.done'));
  expect(view.queryByTestId('menu-favorite-toggle-nav.profile')).toBeNull();
  act(() => writeMenuFavorites([]));
});

it('falls back to Main when the active profile hydrates without favorites', () => {
  mockMenuLayout = 'tabs';
  writeMenuFavorites(['nav.profile']);
  const view = render(<AppDrawer visible onClose={jest.fn()} />);
  act(() => writeMenuFavorites([]));
  expect(view.queryByTestId('menu-favorites-empty')).toBeNull();
  fireEvent.press(view.getByLabelText('nav.groups.favorites'));
  expect(view.getByTestId('menu-favorites-empty')).toBeTruthy();
});

it('keeps the Feed Builder out of the menu for now', () => {
  const view = render(<AppDrawer visible onClose={jest.fn()} />);
  expect(view.queryByLabelText('nav.prompt')).toBeNull();
  expect(view.queryByLabelText('nav.feedBuilder')).toBeNull();
});

it.each(['nav.governance', 'nav.tv', 'nav.converter'])('leaves %s out of the App Store build', (label) => {
  mockDigitalPurchasesEnabled = false;
  const view = render(<AppDrawer visible onClose={jest.fn()} />);
  expect(view.queryByLabelText(label)).toBeNull();
});

it.each([['nav.arcade', 'Arcade'], ['nav.guide', 'Guide'], ['nav.superpowers', 'SuperPowers'], ['nav.stages', 'Stages']])(
  'keeps %s accessible with no token balance and iOS purchases disabled', (label, screen) => {
    mockDigitalPurchasesEnabled = false;
    mockBalance = 0;
    const view = render(<AppDrawer visible onClose={jest.fn()} />);
    expect(view.queryByLabelText('nav.wallet')).toBeNull();
    fireEvent.press(view.getByLabelText(label));
    expect(mockDispatch).toHaveBeenCalledWith({ type: 'NAVIGATE', payload: {
      name: 'App', params: { screen, params: undefined },
    } });
  },
);

it.each(destinations)('%s immediately closes and targets its registered nested screen', (label, screen, tab = false, params = undefined) => {
  if (screen === 'Agents') mockWallet = '0x9324840523a5d17dd12a2f11a9472e5a199c1937';
  const close = jest.fn();
  const view = render(<AppDrawer visible onClose={close} />);
  fireEvent.press(view.getByLabelText(label));
  expect(close).toHaveBeenCalledTimes(1);
  expect(Keyboard.dismiss).toHaveBeenCalledTimes(1);
  expect(mockDispatch).toHaveBeenCalledTimes(1);
  expect(mockDispatch).toHaveBeenCalledWith({ type: 'NAVIGATE', payload: {
    name: 'App', params: tab ? { screen: 'Root', params: { screen, params }, pop: true } : { screen, params },
  } });
  const navigator = readFileSync(resolve(__dirname, '../../navigation', tab ? 'BottomTabNavigator.tsx' : 'AppNavigator.tsx'), 'utf8');
  expect(navigator).toContain(`name={ScreenNames.${screen}}`);
});

it('shows agent management to any signed-in account, including menu search', () => {
  const view = render(<AppDrawer visible onClose={jest.fn()} />);
  fireEvent.changeText(view.getByLabelText('sidebar.searchMenu'), 'nav.agents');
  expect(view.queryByLabelText('nav.agents')).not.toBeNull();
});

it('routes the profile header and balance chip through App', () => {
  const view = render(<AppDrawer visible onClose={jest.fn()} />);
  fireEvent.press(view.getByText('member'));
  expect(mockDispatch).toHaveBeenLastCalledWith({ type: 'NAVIGATE', payload: { name: 'App', params: { screen: 'Profile', params: undefined } } });
  fireEvent.press(view.getByLabelText('nav.wallet 500'));
  expect(mockDispatch).toHaveBeenLastCalledWith({ type: 'NAVIGATE', payload: { name: 'App', params: { screen: 'Dpay', params: { initialTab: 'wallet' } } } });
});

it('keeps Move a shortcut and Reset behind the footer gear, not under the tiles', () => {
  const view = render(<AppDrawer visible onClose={jest.fn()} />);
  expect(view.queryByTestId('menu-move-shortcut')).toBeNull();
  expect(view.queryByLabelText('sidebar.post')).toBeNull();
  fireEvent.press(view.getByTestId('menu-settings'));
  expect(view.getByTestId('menu-move-shortcut')).toBeTruthy();
  expect(view.getByTestId('menu-reset')).toBeTruthy();
});

it('hides the balance chip when the wallet holds no DHB', () => {
  mockBalance = 0;
  const view = render(<AppDrawer visible onClose={jest.fn()} />);
  expect(view.queryByLabelText('nav.wallet 0')).toBeNull();
});

it('masks the balance from the eye without opening the wallet and remembers the choice', () => {
  const close = jest.fn();
  const view = render(<AppDrawer visible onClose={close} />);
  fireEvent.press(view.getByLabelText('wallet.hideBalance'));

  expect(view.getByText('••••')).toBeTruthy();
  expect(view.queryByLabelText('nav.wallet 500')).toBeNull();
  expect(mockDispatch).not.toHaveBeenCalled();
  expect(close).not.toHaveBeenCalled();
  expect(storage.getBoolean('riftn.hideBalance')).toBe(true);

  view.rerender(<AppDrawer visible={false} onClose={close} />);
  view.rerender(<AppDrawer visible onClose={close} />);
  expect(view.getByText('••••')).toBeTruthy();
  fireEvent.press(view.getByLabelText('wallet.showBalance'));
  expect(view.getByLabelText('nav.wallet 500')).toBeTruthy();
  expect(storage.getBoolean('riftn.hideBalance')).toBe(false);
});

it('shows the spendable ledger amount in the wallet chip even with legacy holdings', () => {
  mockBalance = 3_550_000;
  mockLedger.enabled = true;
  const view = render(<AppDrawer visible onClose={jest.fn()} />);
  expect(view.getByLabelText('nav.wallet 0')).toBeTruthy();
  expect(view.queryByText('3.6M')).toBeNull();
});

it('opens the sign-in sheet and hides protected entries when signed out', () => {
  mockSignedIn = false;
  const view = render(<AppDrawer visible onClose={jest.fn()} />);
  expect(view.queryByLabelText('nav.profile')).toBeNull();
  expect(view.queryByLabelText('nav.messages')).toBeNull();
  fireEvent.press(view.getByText('screens.signIn'));
  expect(mockRequireAuth).toHaveBeenCalledTimes(1);
  expect(mockDispatch).not.toHaveBeenCalledWith(expect.objectContaining({ payload: expect.objectContaining({ params: expect.objectContaining({ screen: 'SignIn' }) }) }));
});

it('searches Explore with the menu query and opens documentation links', () => {
  const close = jest.fn();
  const view = render(<AppDrawer visible onClose={close} />);
  for (const label of ['nav.docs', 'nav.blog']) fireEvent.press(view.getByLabelText(label));
  expect(mockOpenLink.mock.calls.map(call => call[0])).toEqual([expect.stringMatching(/\/docs$/), expect.stringMatching(/\/docs\/blog$/)]);
  fireEvent.changeText(view.getByLabelText('sidebar.searchMenu'), 'hello');
  fireEvent(view.getByLabelText('sidebar.searchMenu'), 'submitEditing');
  expect(mockDispatch).toHaveBeenCalledWith({ type: 'NAVIGATE', payload: { name: 'App', params: { screen: 'Root', params: {
    screen: 'Explore', params: { q: 'hello', ts: expect.any(Number) },
  }, pop: true } } });
});

it('shows Glossary in the drawer and opens it through search', () => {
  const view = render(<AppDrawer visible onClose={jest.fn()} />);
  expect(view.getByLabelText('nav.glossary')).toBeTruthy();
  fireEvent.changeText(view.getByLabelText('sidebar.searchMenu'), 'nav.glossary');
  fireEvent.press(view.getByLabelText('nav.glossary'));
  expect(mockDispatch).toHaveBeenCalledWith({ type: 'NAVIGATE', payload: {
    name: 'App', params: { screen: 'Glossary', params: undefined },
  } });
});

it('opens Music as a page of its own, so Back returns to the menu', () => {
  const view = render(<AppDrawer visible onClose={jest.fn()} />);
  fireEvent.changeText(view.getByLabelText('sidebar.searchMenu'), 'nav.music');
  fireEvent.press(view.getByLabelText('nav.music'));
  expect(mockDispatch).toHaveBeenCalledWith({ type: 'NAVIGATE', payload: {
    name: 'App', params: { screen: 'Music', params: undefined },
  } });
});

it('opens Books from the menu search', () => {
  const view = render(<AppDrawer visible onClose={jest.fn()} />);
  fireEvent.changeText(view.getByLabelText('sidebar.searchMenu'), 'books.navTile');
  fireEvent.press(view.getByLabelText('books.navTile'));
  expect(mockDispatch).toHaveBeenCalledWith({ type: 'NAVIGATE', payload: {
    name: 'App', params: { screen: 'Books', params: undefined },
  } });
});

it('leaves Home and the feed tabs off the resting menu but finds Home by search', () => {
  const view = render(<AppDrawer visible onClose={jest.fn()} />);
  for (const label of ['nav.home', 'feed.videos', 'feed.images', 'feed.music', 'feed.live']) expect(view.queryByLabelText(label)).toBeNull();
  fireEvent.changeText(view.getByLabelText('sidebar.searchMenu'), 'nav.home');
  fireEvent.press(view.getByLabelText('nav.home'));
  expect(mockDispatch).toHaveBeenCalledWith({ type: 'NAVIGATE', payload: { name: 'App', params: { screen: 'Root', params: { screen: 'Home', params: undefined }, pop: true } } });
});

it('clears the filter and dismisses the keyboard while keeping the menu open', () => {
  const close = jest.fn();
  const view = render(<AppDrawer visible onClose={close} />);
  const field = () => view.getByLabelText('sidebar.searchMenu');
  fireEvent.changeText(field(), 'wallet');
  fireEvent.press(view.getByLabelText('sidebar.clearSearch'));
  expect(field().props.value).toBe('');
  expect(Keyboard.dismiss).toHaveBeenCalledTimes(1);
  expect(close).not.toHaveBeenCalled();

  fireEvent.changeText(field(), 'wallet');
  view.rerender(<AppDrawer visible={false} onClose={close} />);
  view.rerender(<AppDrawer visible onClose={close} />);
  expect(field().props.value).toBe('');
});

describe('tabs layout (the default)', () => {
  beforeEach(() => { mockMenuLayout = 'tabs'; });

  it('opens on Main and switches groups from the tab row', () => {
    const view = render(<AppDrawer visible onClose={jest.fn()} />);
    // Every group is drawn side by side; only the one on show is reachable.
    const shown = { includeHiddenElements: false };
    expect(view.queryByLabelText('nav.profile', shown)).not.toBeNull();
    expect(view.queryByLabelText('nav.dao', shown)).toBeNull();
    fireEvent.press(view.getByText('nav.groups.riftn'));
    expect(view.queryByLabelText('nav.dao', shown)).not.toBeNull();
    expect(view.queryByLabelText('nav.profile', shown)).toBeNull();
  });

  it('keeps every page\'s icons drawn when the tab changes', () => {
    const view = render(<AppDrawer visible onClose={jest.fn()} />);
    const all = { includeHiddenElements: true };
    const own = view.getAllByLabelText('nav.profile', all);
    fireEvent.press(view.getByText('nav.groups.create'));
    const next = view.getAllByLabelText('nav.stages', all);
    // The page left behind and the one arrived at are the same views, not new ones.
    expect(view.getAllByLabelText('nav.profile', all)).toEqual(own);
    view.getAllByLabelText('nav.profile', all).forEach((tile, i) => expect(tile).toBe(own[i]));
    fireEvent.press(view.getByText('nav.groups.main'));
    view.getAllByLabelText('nav.stages', all).forEach((tile, i) => expect(tile).toBe(next[i]));
  });

  it('shows Stages in Discover and keeps it searchable by voice rooms', () => {
    const view = render(<AppDrawer visible onClose={jest.fn()} />);
    fireEvent.press(view.getByText('nav.groups.discover'));
    expect(view.getByLabelText('nav.stages', { includeHiddenElements: false })).toBeTruthy();
    fireEvent.press(view.getByLabelText('sidebar.searchMenu'));
    fireEvent.changeText(view.getByLabelText('sidebar.searchMenu'), 'voice rooms');
    expect(view.getByLabelText('nav.stages')).toBeTruthy();
  });

  it('keeps the fan badge row on the Money page once it is on show', () => {
    const view = render(<AppDrawer visible onClose={jest.fn()} />);
    const shown = { includeHiddenElements: false };
    fireEvent.press(view.getByText('nav.groups.money'));
    expect(view.queryByLabelText('fanBadge.title', shown)).not.toBeNull();
  });

  it('turns the tab row into the search field, and the X back into tabs', () => {
    const view = render(<AppDrawer visible onClose={jest.fn()} />);
    fireEvent.press(view.getByLabelText('sidebar.searchMenu'));
    expect(view.queryByText('nav.groups.main')).toBeNull();
    fireEvent.changeText(view.getByLabelText('sidebar.searchMenu'), 'nav.dao');
    expect(view.queryByLabelText('nav.dao')).not.toBeNull();
    fireEvent.press(view.getByLabelText('sidebar.clearSearch'));
    expect(view.queryByText('nav.groups.main')).not.toBeNull();
  });
});


it('opens pinned Home pages with their original parameters and respects storefront restrictions', () => {
  writeNavOrder('home', []);
  toggleHomeShortcut('nav.staking');
  const view = render(<HomeShortcuts />);
  fireEvent.press(view.getByText('nav.staking'));
  expect(mockDispatch).toHaveBeenLastCalledWith({ type: 'NAVIGATE', payload: {
    name: 'App', params: { screen: 'Dpay', params: { initialTab: 'stake' } },
  } });
  mockDigitalPurchasesEnabled = false;
  mockWallet = '0xother';
  view.rerender(<HomeShortcuts />);
  expect(view.queryByText('nav.staking')).toBeNull();
  act(() => toggleHomeShortcut('nav.staking'));
  mockDigitalPurchasesEnabled = true;
  mockWallet = '0xmember';
  view.rerender(<HomeShortcuts />);
  expect(view.queryByText('nav.staking')).toBeNull();
});
