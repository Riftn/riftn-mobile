import React from 'react';
import { act, create, type ReactTestInstance } from 'react-test-renderer';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', TextInput: 'TextInput', Pressable: 'Pressable', ScrollView: 'ScrollView',
  ActivityIndicator: 'ActivityIndicator', KeyboardAvoidingView: 'KeyboardAvoidingView',
  Platform: { OS: 'ios', select: (o: Record<string, unknown>) => o.ios },
  StyleSheet: { create: (s: unknown) => s, hairlineWidth: 1 },
}));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('@react-navigation/native', () => ({ useNavigation: () => ({ setParams: jest.fn() }), useRoute: () => ({ params: { kind: 'gif' } }) }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@tanstack/react-query', () => ({ useMutation: () => ({ mutate: jest.fn() }) }));
jest.mock('../../config/storefront', () => ({ IS_APP_STORE_BUILD: true }));
jest.mock('../../components/common/PageContentSkeleton', () => 'PageContentSkeleton');
jest.mock('../../components/ScreenHeader', () => 'ScreenHeader');
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/page/PageKit', () => ({ KitButton: 'KitButton', PageSection: 'PageSection', PageTabs: 'PageTabs' }));
jest.mock('../../components/packs/PackPickerParts', () => ({ PackCover: 'PackCover' }));
jest.mock('../../hooks/useKeyboardLayout', () => ({ useKeyboardOffset: () => 0 }));
jest.mock('../../hooks/useSurfaceDraft', () => ({ useSurfaceDraft: () => ['', jest.fn()] }));
jest.mock('../../context/AuthContext', () => ({ useAuthState: () => ({ isSignedIn: true }), useAuthActions: () => ({ requireAuth: jest.fn() }) }));
jest.mock('../../libs/toast', () => ({ toastError: jest.fn(), toastSuccess: jest.fn() }));
jest.mock('../../components/packs/PackGate', () => ({
  PackLocked: 'PackLocked', packErrorMessage: jest.fn(), usePackWallet: () => '0x1', usePacksNavigation: () => ({ openPack: jest.fn() }),
}));
let mockPacks = 2;
jest.mock('../../libs/creator-packs/api', () => ({
  useInvalidatePacks: () => jest.fn(),
  useOwnedPacks: () => ({ data: [] }),
  useSavedPacks: () => ({ data: [] }),
  usePopularPacks: () => ({ data: [] }),
  usePackStatus: () => ({ data: { tier: 'Piranha', limits: { packs: mockPacks, items: { emoji: 1, sticker: 1, gif: 1 } } } }),
}));

import PacksScreen from '../../screens/PacksScreen';

const textOf = (node: ReactTestInstance): string => node.children.map((c) => (typeof c === 'string' ? c : textOf(c))).join('');
const screenText = () => {
  let tree: any;
  act(() => { tree = create(<PacksScreen />); });
  return textOf(tree.root);
};

it('lets an iPhone create a pack when the person may, without a word about badges', () => {
  mockPacks = 2;
  expect(screenText()).toContain('creatorPacks.createPack');
  expect(screenText()).not.toMatch(/yourTier|tierTable|packLimit/);
});

it('shows no create row to someone who may not create', () => {
  mockPacks = 0;
  expect(screenText()).not.toContain('creatorPacks.createPack');
});
