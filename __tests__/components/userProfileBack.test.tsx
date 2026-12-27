import React from 'react';
import { act, create } from 'react-test-renderer';
import UserProfileBottomSheet from '../../components/UserProfile/UserProfileBottomSheet';

jest.mock("../../components/theme/CardFrost", () => ({ FrostAt: () => null, useCardFrost: () => false }));
jest.mock("../../components/Profile/ProfilePane", () => ({ __esModule: true, default: ({ children }: { children: unknown }) => children, PROFILE_PANE_END: 16 }));
jest.mock("../../navigation/RouteLoadingShell", () => ({ __esModule: true, default: () => null }));
jest.mock("../../components/ui/NavPillSurface", () => ({ __esModule: true, default: () => null }));
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native-reanimated', () => ({ useReducedMotion: () => false }));
jest.mock('../../navigation/ShellCover', () => 'ShellCover');
jest.mock('../../navigation/UnderShell', () => ({ __esModule: true, default: (props: any) => require('react').createElement('UnderShell', props, props.children) }));
jest.mock('react-native', () => ({ View: 'View', TouchableOpacity: 'TouchableOpacity', useWindowDimensions: () => ({ width: 390, height: 844 }), StyleSheet: { create: (styles: any) => styles, absoluteFill: {}, absoluteFillObject: {} }, Platform: { OS: 'ios', select: (o: any) => o.ios ?? o.default } }));
jest.mock('../../components/Profile/ProfilePullRefresh', () => ({
  ProfilePullFrame: ({ children }: { children: unknown }) => children,
  useProfilePullRefresh: () => ({}),
}));
jest.mock('../../libs/cdnImage', () => ({ storageImage: (url: string) => url }));
jest.mock('react-native-gesture-handler', () => ({ GestureHandlerRootView: 'GestureHandlerRootView' }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0 }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({}) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../components/Profile/CollapsingProfileHeader', () => 'ScreenHeader');
jest.mock('../../components/Profile/useProfileCollapse', () => ({ useProfileCollapse: () => ({ scrollY: { value: 0 }, identityBottom: { value: 220 }, onIdentityBottom: jest.fn() }) }));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/UserProfile/UserProfileSheetContent', () => 'ProfileContent');
jest.mock('../../components/UserProfile/ProfileSurface', () => 'ProfileSurface');
jest.mock('../../components/common/SwipeBackBoundary', () => 'SwipeBackBoundary');
jest.mock('../../components/ui/FrostedBackdrop', () => ({ FrostedBackground: 'FrostedBackground' }));
jest.mock('../../components/UserProfile/UnfollowSheet', () => 'UnfollowSheet');
jest.mock('../../components/common/ImageViewerModal', () => 'ImageViewerModal');
jest.mock('../../context/AuthContext', () => ({ useAuthState: () => ({ isSignedIn: false }) }));
jest.mock('../../services/premium.service', () => ({ countProfileVisit: jest.fn() }));
jest.mock('../../context/TabBarHideContext', () => ({ TabBarHideProvider: 'TabBarHideProvider' }));
jest.mock('../../navigation/StandaloneTabBar', () => 'StandaloneTabBar');
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ theme: 'osaka' }) }));

let mockProfileState: Record<string, unknown>;
jest.mock('../../hooks/useUserProfileData', () => ({ useUserProfileData: () => mockProfileState }));

it.each([
  ['loading', { loading: true }],
  ['failed', { loading: false, error: new Error('Request failed') }],
  ['loaded', { loading: false, profileData: { username: 'creator' } }],
])('can leave an embedded %s profile without the Home header', (_label, state) => {
  mockProfileState = state;
  const close = jest.fn();
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<UserProfileBottomSheet embedded visible usernameOrAddress="creator" onClose={close} />); });
  const header = tree.root.findByType('ScreenHeader' as any);
  const swipe = tree.root.findByType('SwipeBackBoundary' as any);
  expect(swipe.props.onBack).toBe(close);
  expect(swipe.props.enabled).toBe(true);
  expect(header.props.canGoBack).toBe(true);
  act(() => header.props.onBackPress());
  expect(close).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
});
