import { storage as draftStorage } from '../../libs/storage';
import { __resetDraftCacheForTests } from '../../libs/draft-cache';
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { Platform } from 'react-native';
import { getThemeSkin, glassTint } from '../../theme/skins';
import { APP_THEMES, type AppThemeName } from '../../theme/colors';
import FrostedPill from '../../components/ui/FrostedPill';
import { interpolate } from 'react-native-reanimated';
import AppDrawer from '../../components/Home/AppDrawer';

// The menu is a bottom sheet in every locale: parked below the screen when
// closed, dismissed by dragging or flinging it down. RTL is on here to prove
// the mirroring that the old side drawer needed no longer applies.
const SHEET_HEIGHT = 844 * 0.85;

const mockHandlers: Record<string, (e: Record<string, number>) => void> = {};
let mockTheme: AppThemeName = 'system';
jest.mock('../../libs/haptics', () => { const f = jest.fn(async () => {}); return { Haptics: { impactAsync: f, selectionAsync: f, notificationAsync: f, ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy', Soft: 'soft', Rigid: 'rigid' }, NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' } }, haptic: { tap: jest.fn(), press: jest.fn(), select: jest.fn(), success: jest.fn(), error: jest.fn() }, tapVibrationEnabled: () => true, setTapVibrationEnabled: jest.fn(), subscribeTapVibration: () => () => {} }; });
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('../../libs/profiles', () => ({ currentProfileId: jest.fn(() => null), listProfiles: jest.fn(async () => []) }));
jest.mock('../../components/ui/GlassModal', () => ({ visible, children }: { visible: boolean; children: React.ReactNode }) => visible ? children : null);
jest.mock('../../components/Home/MenuAccountSwitcher', () => ({ __esModule: true, default: () => null }));
// Exercise every theme without the native modules the real provider loads.
jest.mock('../../context/ThemeContext', () => ({
  useAppTheme: () => ({
    theme: mockTheme,
    skin: jest.requireActual('../../theme/skins').getThemeSkin(mockTheme),
    isMinimal: mockTheme === 'minimal',
    isLight: false,
    colors: jest.requireActual('../../theme/colors').systemColors,
  }),
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ bottom: 48 }) }));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', TextInput: 'TextInput', TouchableOpacity: 'TouchableOpacity', ScrollView: 'ScrollView', Image: 'Image',
  Platform: { OS: 'android' },
  Dimensions: { get: () => ({ width: 390, height: 844 }) },
  useWindowDimensions: () => ({ width: 390, height: 844, scale: 3, fontScale: 1 }),
  StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s, absoluteFill: {} },
  BackHandler: { addEventListener: () => ({ remove: jest.fn() }) },
  Keyboard: { dismiss: jest.fn() },
  I18nManager: { isRTL: true },
}));
jest.mock('@react-navigation/native', () => ({
  NavigationContext: require('react').createContext(undefined),
  NavigationRouteContext: require('react').createContext(undefined),
  CommonActions: { navigate: (payload: unknown) => ({ type: 'NAVIGATE', payload }) },
  useNavigation: () => ({ dispatch: jest.fn() }),
  useNavigationState: () => 'Home',
}));
jest.mock('react-native-gesture-handler', () => ({
  GestureDetector: ({ children }: { children: React.ReactNode }) => children,
  Gesture: { Native: () => ({}), Pan: () => {
    const gesture: Record<string, unknown> = {};
    // Only the sheet's own drag (the one with a vertical offset) is recorded;
    // the menu's sideways tab swipe is another Pan.
    let sheet = false;
    gesture.activeOffsetY = () => { sheet = true; return gesture; };
    ['failOffsetX', 'onBegin', 'simultaneousWithExternalGesture', 'activeOffsetX', 'failOffsetY', 'enabled'].forEach(key => { gesture[key] = () => gesture; });
    ['onStart', 'onUpdate', 'onEnd', 'onFinalize'].forEach(key => {
      gesture[key] = (fn: (e: Record<string, number>) => void) => { if (sheet) mockHandlers[key] = fn; return gesture; };
    });
    return gesture;
  } },
}));
jest.mock('../../components/common/Reorder', () => ({
  ReorderItem: ({ children }: { children: React.ReactNode }) => children,
  useReorder: ({ ids }: { ids: string[] }) => ({ order: ids, draggingId: null, scrollRef: undefined, onViewportLayout: undefined, ctx: { layouts: { value: {} }, scroll: { value: 0 } } }),
  justDropped: () => false,
}));
jest.mock('react-native-reanimated', () => ({
  __esModule: true, default: { View: 'View', ScrollView: 'ScrollView' },
  useSharedValue: (value: unknown) => ({ value }),
  useAnimatedStyle: (factory: () => unknown) => factory(),
  useAnimatedReaction: () => undefined,
  withTiming: (value: unknown) => value, runOnJS: (fn: unknown) => fn,
  Easing: { bezier: jest.fn() }, interpolate: jest.fn(() => 0),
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
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/Search/SearchRequestPrompt', () => 'SearchRequestPrompt');
jest.mock('../../components/ui/FrostedPill', () => 'FrostedPill');
jest.mock('../../components/theme/HudBrackets', () => 'HudBrackets');
jest.mock('../../components/ui/SheetGlass', () => ({ __esModule: true, default: 'SheetGlass', SheetGlassFill: 'SheetGlassFill' }));
let mockBackdropBlur: 'android' | 'ios' | null = null;
const mockBackdropActive: boolean[] = [];
jest.mock('../../components/ui/SheetBackdrop', () => ({
  __esModule: true, default: 'SheetBackdrop',
  useSheetBackdrop: (active: boolean) => {
    mockBackdropActive.push(active);
    const blur = active ? mockBackdropBlur : null;
    return { blur, blurred: !!blur, scrim: 'rgba(0,0,0,0.3)', light: false };
  },
}));
jest.mock('../../config/storefront', () => ({ DIGITAL_PURCHASES_ENABLED: true }));
jest.mock('../../context/AuthContext', () => ({
  useAuthState: () => ({ isSignedIn: false }),
  useAuthActions: () => ({ signOut: jest.fn() }),
  useUser: () => null,
}));
jest.mock('../../hooks/useAppTokens', () => ({
  useAppTokensConfig: () => ({ data: undefined }),
  useAppTokens: () => ({ data: undefined }),
}));
jest.mock('../../libs/misc', () => ({ getAvatarUrl: () => '', getBadgeUrlFor: () => undefined, getBadgeHoverOpticalStyle: () => ({}) }));
jest.mock('../../libs', () => ({ toastError: jest.fn(), toastInfo: jest.fn() }));
jest.mock('../../libs/links.utils', () => ({ openInApp: jest.fn() }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../components/FanBadge/FanBadgeEntry', () => ({ FanBadgeEntry: () => null }));
jest.mock('../../components/FanBadge/FanBadgeArt', () => ({ FanBadgeArt: () => null, FlagArt: () => null }));

beforeEach(() => {
  jest.clearAllMocks();
  mockTheme = 'system';
  Platform.OS = 'android';
  mockBackdropBlur = null;
  mockBackdropActive.length = 0;
});

it.each(APP_THEMES)(
  'opens %s above system navigation with its own menu material', (theme) => {
    mockTheme = theme;
    const close = jest.fn();
    const view = render(<AppDrawer visible onClose={close} />);
    const sheetStyle = Object.assign({}, ...view.getByTestId('app-menu-sheet').props.style.filter(Boolean));
    const mediaMenu = theme === 'scroller' || theme === 'immersive';
    expect(sheetStyle).toMatchObject({
      backgroundColor: mediaMenu ? '#151515' : theme === 'winter' ? '#16344D'
        : theme === 'glass' ? 'rgba(8,42,48,0.86)' : 'transparent',
      elevation: 0, overflow: 'hidden', paddingBottom: 48,
    });
    const dismiss = view.getByLabelText('common.close');
    expect(Object.assign({}, ...dismiss.props.style)).toMatchObject({ backgroundColor: 'transparent' });
    if (mediaMenu) {
      expect(sheetStyle).toMatchObject({ borderWidth: 0, borderTopLeftRadius: 16 });
      expect(view.UNSAFE_queryByType('MenuFrost' as any)).toBeNull();
      expect(view.UNSAFE_queryByType(FrostedPill)).toBeNull();
    } else if (getThemeSkin(theme)) {
      // Winter keeps the same controls on a solid sheet without the frost layer.
      expect(sheetStyle).toMatchObject({ borderWidth: 0 });
      const frost = view.UNSAFE_queryByType('MenuFrost' as any);
      if (theme === 'winter') expect(frost).toBeNull();
      else expect(frost?.props.still).toBe(theme === "cosmic");
      expect(view.UNSAFE_queryByType(FrostedPill)).toBeNull();
      expect(view.UNSAFE_queryByType('SheetBackdrop' as any)).toBeNull();
    } else {
      expect(view.UNSAFE_getByType(FrostedPill).props.tint).toBe(glassTint('#0B0B0E', 0.18));
      // The dismiss target paints nothing itself; the shared backdrop inside it
      // carries the blur and the scrim.
      expect(view.UNSAFE_getByType('SheetBackdrop' as any)).toBeTruthy();
    }
    fireEvent.press(dismiss);
    expect(close).toHaveBeenCalledTimes(1);
  },
);

it('keeps both Android capture paths off even when the feed can be sampled', () => {
  mockBackdropBlur = 'android';
  const view = render(<AppDrawer visible onClose={jest.fn()} />);
  expect(mockBackdropActive.every(active => !active)).toBe(true);
  expect(view.UNSAFE_getByType(FrostedPill).props.live).toBe(false);
  expect(view.UNSAFE_queryByType('SheetGlassFill' as any)).toBeNull();
});

it('does not keep a backdrop blur alive behind the closed menu', () => {
  render(<AppDrawer visible={false} onClose={jest.fn()} />);
  expect(mockBackdropActive.every(active => !active)).toBe(true);
});

it('blurs the backdrop from the first frame of an open, not a render later', () => {
  Platform.OS = 'ios';
  render(<AppDrawer visible onClose={jest.fn()} />);
  expect(mockBackdropActive[0]).toBe(true);
});

it.each([
  ['system', '#0B0B0E', 12],
  ['glass', 'rgba(8,42,48,0.86)', 0],
] as const)('preserves the iOS %s menu surface', (theme, backgroundColor, elevation) => {
  mockTheme = theme;
  Platform.OS = 'ios';
  const view = render(<AppDrawer visible onClose={jest.fn()} />);
  expect(view.UNSAFE_queryByType(FrostedPill)).toBeNull();
  expect(Object.assign({}, ...view.getByTestId('app-menu-sheet').props.style.filter(Boolean)))
    .toMatchObject({ backgroundColor, elevation });
});

it('parks the closed sheet below the screen, not beside it', () => {
  render(<AppDrawer visible={false} onClose={jest.fn()} />);
  expect(interpolate).toHaveBeenCalledWith(expect.anything(), [0, 1], [SHEET_HEIGHT, 0]);
});

it('closes on a drag or fling down and ignores one up', () => {
  const close = jest.fn();
  render(<AppDrawer visible onClose={close} />);

  // Halfway down and released: past the position threshold.
  mockHandlers.onStart({});
  mockHandlers.onUpdate({ translationY: SHEET_HEIGHT / 2 });
  mockHandlers.onEnd({ velocityY: 0 });
  expect(close).toHaveBeenCalledTimes(1);

  // Dragged up: stays open.
  close.mockClear();
  mockHandlers.onStart({});
  mockHandlers.onUpdate({ translationY: -SHEET_HEIGHT / 2 });
  mockHandlers.onEnd({ velocityY: 0 });
  expect(close).not.toHaveBeenCalled();

  // A short deliberate flick closes from fully open.
  mockHandlers.onStart({});
  mockHandlers.onUpdate({ translationY: 24 });
  mockHandlers.onEnd({ velocityY: 1000 });
  expect(close).toHaveBeenCalledTimes(1);

  // A fling up does not.
  close.mockClear();
  mockHandlers.onStart({});
  mockHandlers.onUpdate({ translationY: 0 });
  mockHandlers.onEnd({ velocityY: -1000 });
  expect(close).not.toHaveBeenCalled();
});

beforeEach(() => { draftStorage.delete('dehub-drafts-v1'); __resetDraftCacheForTests(); });
