import { storage as draftStorage } from '../../libs/storage';
import { __resetDraftCacheForTests } from '../../libs/draft-cache';
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import PremiumScreen from '../../screens/PremiumScreen';
import RaffleScreen from '../../screens/RaffleScreen';
import BuilderScreen from '../../screens/BuilderScreen';

const mockNavigate = jest.fn();
const mockKeyboardOffset = jest.fn((..._args: unknown[]) => 24);
// A guest: requireAuth holds the action for after sign-in instead of running it.
let mockPending: Array<() => void> = [];
const mockRequireAuth = jest.fn((action: () => void) => { mockPending.push(action); });

jest.mock('../../components/page/tileGlass', () => ({ SceneGlass: () => null, useTileGlass: () => ({ frost: null }), useTilePane: () => undefined }));
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', TextInput: 'TextInput', Pressable: 'Pressable', ScrollView: 'ScrollView',
  KeyboardAvoidingView: 'KeyboardAvoidingView', ActivityIndicator: 'ActivityIndicator',
  Platform: { OS: 'android' },
  UIManager: {},
  LayoutAnimation: { configureNext: jest.fn(), Presets: {} },
  StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s },
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 24, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@react-navigation/native', () => ({
  NavigationRouteContext: require('react').createContext(undefined), useNavigation: () => ({ navigate: mockNavigate }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../theme/sceneText', () => ({ useSceneText: () => undefined }));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/ui/LiquidGlass', () => 'LiquidGlass');
jest.mock('../../components/common/PageContentSkeleton', () => 'PageContentSkeleton');
jest.mock('../../components/Premium/PremiumMark', () => ({ __esModule: true, default: () => null, PremiumMark: () => null, PremiumTick: () => null }));
jest.mock('../../components/ScreenHeader', () => ({ __esModule: true, default: 'ScreenHeader', SCREEN_HEADER_HEIGHT: 108 }));
jest.mock('../../components/page/PageKit', () => {
  const h = require('react').createElement;
  return {
    usePageTop: (open = 0) => open,
    PageSection: ({ children }: any) => h('View', null, children),
    ScenePane: ({ children }: any) => h('View', null, children),
    PageEmpty: ({ title, body, action }: any) => h('View', null, h('Text', null, title), body ? h('Text', null, body) : null, action),
    KitButton: ({ label, onPress, disabled }: any) => h('Pressable', { onPress, disabled, accessibilityRole: 'button' }, h('Text', null, label)),
    PageTabs: () => null,
    ThemeIcon: () => null,
    useFlatPage: () => true,
    useKitColors: () => ({}),
    useSideGap: () => 16,
  };
});
jest.mock('../../hooks/useKeyboardLayout', () => ({ useKeyboardOffset: (...args: unknown[]) => mockKeyboardOffset(...args) }));
jest.mock('../../hooks/usePremium', () => ({ usePremium: () => ({ me: undefined, onSale: false }) }));
jest.mock('../../components/Premium/PremiumMembership', () => ({ PremiumMembership: () => null }));
jest.mock('../../components/Premium/PremiumInsights', () => ({ PremiumInsights: () => null }));
jest.mock('../../components/Premium/PremiumPicker', () => ({ PremiumPicker: () => null }));
jest.mock('../../components/Wallet/useTokenTopUp', () => ({ useTokenTopUp: () => ({ sheet: null }) }));
jest.mock('../../context/AuthContext', () => ({ useUser: () => null, useAuthActions: () => ({ requireAuth: mockRequireAuth }), useAuthState: () => ({ isSignedIn: false }) }));
jest.mock('../../config/storefront', () => ({ DIGITAL_PURCHASES_ENABLED: true, TOKEN_SPENDING_ENABLED: true }));
jest.mock('../../config/links', () => ({ WEBSITE_LINK: 'https://dehub.io' }));
jest.mock('../../libs/links.utils', () => ({ openInApp: jest.fn() }));
jest.mock('../../components/Builder/BuilderModelCard', () => 'BuilderModelCard');
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('@tanstack/react-query', () => ({ useQuery: () => ({ data: undefined }), useQueryClient: () => ({ invalidateQueries: jest.fn() }) }));
jest.mock('../../services/builder.service', () => ({ builderApi: { pricing: jest.fn(), setModel: jest.fn() } }));
jest.mock('../../services/miniapps.service', () => ({ fetchBuilderShowcase: jest.fn() }));

const STAKE = ['Dpay', { initialTab: 'stake' }];

beforeEach(() => {
  jest.clearAllMocks();
  mockPending = [];
});

/** The tap went through sign-in, not straight to the signed-in-only wallet route. */
function expectSignInThenStake() {
  expect(mockRequireAuth).toHaveBeenCalledTimes(1);
  expect(mockNavigate).not.toHaveBeenCalled();
  mockPending.forEach(action => action());
  expect(mockNavigate).toHaveBeenCalledWith(...STAKE);
}

describe('staking buttons for guests', () => {
  it('Premium: both staking links ask a guest to sign in first', () => {
    for (const label of ['premium.itsOnUs', 'premium.viewStakingTiers']) {
      jest.clearAllMocks();
      mockPending = [];
      const screen = render(<PremiumScreen />);
      fireEvent.press(screen.getByText(label));
      expectSignInThenStake();
      screen.unmount();
    }
  });

  it('Raffle: the stake card asks a guest to sign in, the public cards do not', () => {
    const screen = render(<RaffleScreen />);
    const [stake, arcade, stages] = screen.getAllByText('raffle.open');

    fireEvent.press(stake);
    expectSignInThenStake();

    jest.clearAllMocks();
    fireEvent.press(arcade);
    fireEvent.press(stages);
    expect(mockRequireAuth).not.toHaveBeenCalled();
    expect(mockNavigate.mock.calls).toEqual([['Arcade'], ['Stages']]);
  });

  it('Raffle: going to the feed returns to the existing tabs instead of stacking another copy', () => {
    const screen = render(<RaffleScreen />);
    fireEvent.press(screen.getByText('raffle.findLiveDraw'));
    expect(mockNavigate).toHaveBeenCalledWith('Root', { screen: 'Home' }, { pop: true });
  });

  it('Builder: the keyboard offset does not count the header twice', () => {
    render(<BuilderScreen />);
    expect(mockKeyboardOffset.mock.calls[0]).toEqual([]);
  });
});

beforeEach(() => { draftStorage.delete('dehub-drafts-v1'); __resetDraftCacheForTests(); });
