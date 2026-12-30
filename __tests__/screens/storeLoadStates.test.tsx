import { storage as draftStorage } from '../../libs/storage';
import { __resetDraftCacheForTests } from '../../libs/draft-cache';
jest.mock("../../components/ui/KeyboardSpace", () => ({ __esModule: true, default: () => null, useKeyboardSpace: () => ({ value: 0 }), useKeyedHeight: () => null }));
jest.mock('../../components/ui/SheetModal', () => ({ __esModule: true, default: 'Modal' }));
jest.mock('../../components/ui/CustomSwitch', () => ({ __esModule: true, default: require('react-native').Switch }));
jest.mock('../../context/AuthContext', () => ({ useUser: () => ({ address: 'draft-test' }), useAuthState: () => ({ isSignedIn: true, needsUsername: false }) }));
jest.mock('../../hooks/useSellerTakesMessages', () => ({ useSellerTakesMessages: () => false }));
import React from 'react';
import { readdirSync, readFileSync } from 'fs';
import { join, resolve } from 'path';
import { act, create, ReactTestRenderer, ReactTestInstance } from 'react-test-renderer';

jest.mock('../../components/covers/EntityCover', () => ({ __esModule: true, default: 'EntityCover' }));
// The large picture animates and carries bundled artwork; only its words matter here.
jest.mock('../../components/page/Showroom', () => ({
  SHOW_TILE: 158,
  ShowArtwork: 'ShowArtwork',
  ShowEmpty: ({ title, action }: any) => [jest.requireActual('react').createElement('Text', { key: 'title' }, title), action ?? null],
  ShowHero: ({ slides }: any) => slides[0].content,
  ShowHeroButton: 'ShowHeroButton',
  ShowHeroText: 'Text',
  ShowHeroTitle: 'Text',
  ShowShelf: 'ShowShelf',
  ShowTile: 'ShowTile',
}));
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => {
  const R = require('react');
  const FlatList = ({ data, renderItem, refreshControl, ListHeaderComponent, ListEmptyComponent }: any) =>
    R.createElement(
      'FlatList',
      null,
      refreshControl,
      ListHeaderComponent,
      data.length
        ? data.map((item: any) => R.createElement(R.Fragment, { key: item.id }, renderItem({ item })))
        : ListEmptyComponent,
    );
  return {
    View: 'View',
    Text: 'Text',
    Pressable: 'Pressable',
    ScrollView: 'ScrollView',
    TextInput: 'TextInput',
    ActivityIndicator: 'ActivityIndicator',
    Modal: 'Modal',
    KeyboardAvoidingView: 'KeyboardAvoidingView',
    Switch: 'Switch',
    Alert: { alert: jest.fn() },
    FlatList,
    Platform: { OS: 'android', select: (o: Record<string, unknown>) => o.android },
    StyleSheet: {
      create: (s: unknown) => s,
      flatten: (s: unknown) => s,
      absoluteFill: {},
      absoluteFillObject: {},
      hairlineWidth: 1,
    },
    useWindowDimensions: () => ({ width: 400, height: 800 }),
  };
});
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }) }));
jest.mock('expo-blur', () => ({ BlurView: 'BlurView', BlurTargetView: 'BlurTargetView' }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('expo-crypto', () => ({ randomUUID: () => '00000000-0000-4000-8000-000000000000' }));
jest.mock('../../components/Stores/StoreLook', () => ({ StoreLook: 'StoreLook', StoreShelfPreview: 'StoreShelfPreview' }));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('expo-image-picker', () => ({}));
jest.mock('../../libs/date.util', () => ({ appLocale: () => 'en-US' }));
jest.mock('../../libs/pod-providers', () => ({
  POD_PROVIDERS: [],
  detectPodProvider: () => null,
  parsePodUrl: () => null,
  podProviderLabel: () => null,
}));
jest.mock('../../libs/misc', () => ({ getAvatarUrl: (u: string) => u }));
jest.mock('../../libs/permissions.util', () => ({ runWithPermissions: jest.fn() }));
jest.mock('../../libs/toast', () => ({ toastError: jest.fn(), toastSuccess: jest.fn() }));
jest.mock('../../libs/amount-input', () => ({ sanitizeAmountInput: (v: string) => v }));
jest.mock('../../theme', () => ({ theme: { colors: { accent: '#fff' } } }));
jest.mock('../../theme/minimal', () => ({
  MINIMAL_TAB_TEXT: {},
  MINIMAL_TAB_TEXT_ACTIVE: {},
  minimalRow: {},
  minimalTab: {},
  minimalTabActive: {},
  minimalTabStrip: {},
}));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ theme: 'system', isMinimal: false, colors: { foreground: '#fff', border: '#777' } }) }));
jest.mock('../../components/theme/CardFrost', () => ({ CardFrost: () => null, FrostCard: 'View', useCardFrost: () => false }));
jest.mock('../../components/DeHubLoader', () => ({ DeHubLoader: 'DeHubLoader' }));
jest.mock('../../components/common/PageContentSkeleton', () => 'PageContentSkeleton');
jest.mock('../../components/Feed/DeHubRefreshControl', () => ({
  DeHubRefreshControl: 'DeHubRefreshControl',
  DeHubRefreshMark: 'DeHubRefreshMark',
}));
jest.mock('../../components/ui/Icon', () => ({ __esModule: true, default: 'Icon' }));
jest.mock('../../components/ui/SheetGlass', () => ({ __esModule: true, default: 'SheetGlass', SheetGlassFill: 'SheetGlassFill', DrawerSurface: 'DrawerSurface' }));
jest.mock('../../components/common/Avatar', () => ({ __esModule: true, default: 'Avatar' }));
jest.mock('../../components/ScreenHeader', () => ({ __esModule: true, default: 'ScreenHeader' }));
jest.mock('../../components/common/ShareLinkButton', () => ({ __esModule: true, default: 'ShareLinkButton' }));
jest.mock('../../navigation/linking.config', () => ({
  ShareLinks: { store: (id: string) => `https://dehub.io/app/stores/${id}` },
}));

const mockNavigation = { canGoBack: jest.fn(() => true), goBack: jest.fn(), navigate: jest.fn() };
jest.mock('@react-navigation/native', () => ({
  NavigationRouteContext: require('react').createContext(undefined),
  useNavigation: () => mockNavigation,
  useRoute: () => ({ params: { storeId: 'store-1' } }),
}));

let mockStore: any;
let mockListings: any;
let mockMyStores: any;
const mutation = () => ({ mutate: jest.fn(), mutateAsync: jest.fn(), isPending: false });
jest.mock('../../hooks/usePrintShop', () => ({ usePrintShops: () => ({ data: undefined }), usePrintShopActions: jest.fn(), usePrintShopProducts: jest.fn(), useListPrintShopProduct: jest.fn() }));
jest.mock('../../hooks/useStores', () => ({
  STORE_CATEGORIES: [],
  STORE_SORTS: [],
  useBrowseListings: () => ({ data: [], refetch: jest.fn() }),
  useStoreById: () => mockStore,
  useStoreListing: () => ({ data: undefined, isLoading: false }),
  useStoreListings: () => mockListings,
  useMyStores: () => mockMyStores,
  useMyListings: () => ({ data: [] }),
  useMyOrders: () => ({ data: [] }),
  useCreateStore: mutation,
  useStoreImport: mutation,
  useUpdateStore: mutation,
  useCreateListing: mutation,
  useUpdateListing: mutation,
  useUpdateOrderStatus: mutation,
  uploadStoreMedia: jest.fn(),
}));

// An iPhone that sells Token packs: no outside checkout, but its own store.
jest.mock('../../config/storefront', () => ({ DIGITAL_PURCHASES_ENABLED: false, TOKEN_SPENDING_ENABLED: true }));
jest.mock('../../components/ui/GlassModal', () => ({ __esModule: true, default: 'GlassModal' }));
jest.mock('../../components/common/WebPurchaseLink', () => ({ __esModule: true, default: 'WebPurchaseLink' }));
jest.mock('../../components/NftMarket/MarketChips', () => ({ ChipRow: 'ChipRow', MarketChip: 'MarketChip' }));
jest.mock('../../hooks/useSearchFieldMaterial', () => ({ SEARCH_INPUT_CLEAR: {}, useSearchFieldMaterial: () => ({}) }));

import StoresScreen from '../../screens/StoresScreen';
import StoreDetailScreen from '../../screens/StoreDetailScreen';
import MyStoreTab from '../../components/Stores/MyStoreTab';

const query = (over: Record<string, unknown> = {}) => ({
  data: undefined,
  isLoading: false,
  isError: false,
  // Failed with nothing cached, the way the query library tells it.
  isLoadingError: !!over.isError && over.data === undefined,
  isRefetching: false,
  refetch: jest.fn(() => Promise.resolve()),
  ...over,
});

const textOf = (node: ReactTestInstance): string =>
  node.children.map((c) => (typeof c === 'string' ? c : textOf(c))).join('');
const texts = (tree: ReactTestRenderer) => tree.root.findAll((n) => n.type === 'Text').map(textOf);
const press = (tree: ReactTestRenderer, label: string) =>
  tree.root.find((n) => n.type === 'Pressable' && textOf(n) === label).props.onPress();

const mounted: ReactTestRenderer[] = [];
afterEach(() => {
  act(() => {
    for (const tree of mounted.splice(0)) tree.unmount();
  });
});

const render = (el: React.ReactElement) => {
  let tree!: ReactTestRenderer;
  act(() => {
    tree = create(el);
    mounted.push(tree);
  });
  return tree;
};

const STORE = { id: 'store-1', name: 'Corner Shop', avatar_url: null, banner_url: null, description: null };

beforeEach(() => {
  mockNavigation.canGoBack.mockReturnValue(true);
  mockNavigation.goBack.mockClear();
  mockNavigation.navigate.mockClear();
});

describe('store detail load states', () => {
  it('says the store was not found and offers a way back for a deleted store', () => {
    mockStore = query({ data: null });
    mockListings = query({ data: [] });
    const tree = render(<StoreDetailScreen />);
    expect(tree.root.findAll((n) => n.type === 'ScreenHeader')).toHaveLength(1);
    expect(texts(tree)).toContain('stores.storeNotFound');
    expect(texts(tree)).not.toContain('stores.noActiveListings');
    press(tree, 'common.goBack');
    expect(mockNavigation.goBack).toHaveBeenCalled();
  });

  it('shows a retry that reloads both queries when the store read fails', () => {
    mockStore = query({ isError: true });
    mockListings = query({ isError: true });
    const tree = render(<StoreDetailScreen />);
    expect(tree.root.findAll((n) => n.type === 'ScreenHeader')).toHaveLength(1);
    expect(texts(tree)).toContain('common.failedToLoad');
    expect(texts(tree)).not.toContain('stores.storeNotFound');
    press(tree, 'common.retry');
    expect(mockStore.refetch).toHaveBeenCalled();
    expect(mockListings.refetch).toHaveBeenCalled();
  });

  it('shows a listings failure instead of an empty shop, and pull-to-refresh reloads the store too', () => {
    mockStore = query({ data: STORE });
    mockListings = query({ isError: true });
    const tree = render(<StoreDetailScreen />);
    expect(texts(tree)).toContain('common.failedToLoad');
    expect(texts(tree)).not.toContain('stores.noActiveListings');
    act(() => {
      tree.root.find((n) => n.type === 'DeHubRefreshControl').props.onRefresh();
    });
    expect(mockStore.refetch).toHaveBeenCalled();
    expect(mockListings.refetch).toHaveBeenCalled();
  });

  it('keeps the placeholder up while listings are still loading after the store arrives', () => {
    mockStore = query({ data: STORE });
    mockListings = query({ isLoading: true });
    const tree = render(<StoreDetailScreen />);
    expect(tree.root.findAll((n) => n.type === 'PageContentSkeleton')).toHaveLength(1);
    expect(texts(tree)).not.toContain('stores.noActiveListings');
  });
});

describe('my store tab load states', () => {
  const tab = () => render(<MyStoreTab isAuthed onSignIn={jest.fn()} />);

  it('offers a retry, not the setup flow, when the store list fails with nothing cached', () => {
    mockMyStores = query({ isError: true });
    const tree = tab();
    expect(texts(tree)).toContain('common.failedToLoad');
    expect(texts(tree)).not.toContain('stores.openStore');
    press(tree, 'common.retry');
    expect(mockMyStores.refetch).toHaveBeenCalled();
  });

  it('keeps showing cached stores when a background refresh fails', () => {
    mockMyStores = query({ data: [STORE], isError: true });
    const tree = tab();
    expect(texts(tree)).not.toContain('common.failedToLoad');
    expect(texts(tree)).not.toContain('stores.openStore');
  });

  it('still shows the setup flow to a seller with no store', () => {
    mockMyStores = query({ data: [] });
    const tree = tab();
    expect(texts(tree)).toContain('stores.openStore');
    expect(tree.root.findAll((n) => n.type === 'StoreLook')).toHaveLength(1);
  });
});

describe('opening a store', () => {
  const forms = (tree: ReactTestRenderer) => tree.root.findAll((n) => n.type === 'Modal' && n.props.visible);

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('lets an iPhone seller open a store, after the + sheet has gone', () => {
    mockMyStores = query({ data: [] });
    const tree = render(<StoresScreen />);
    const header = render(tree.root.find((n) => n.type === 'ScreenHeader').props.rightContent);
    act(() => header.root.find((n) => n.props.accessibilityLabel === 'stores.plusLabel').props.onPress());
    const plus = tree.root.find((n) => n.type === 'GlassModal' && n.props.visible);
    act(() => plus.find((n) => n.type === 'Pressable' && textOf(n).includes('stores.openStore')).props.onPress());
    expect(forms(tree)).toHaveLength(0);
    act(() => plus.props.onDismiss());
    // The page itself is the form; no sheet opens over it.
    expect(forms(tree)).toHaveLength(0);
    expect(tree.root.findAll((n) => n.type === 'StoreLook')).toHaveLength(1);
  });

  it('opens the product form once the first store arrives', () => {
    mockMyStores = query({ data: [] });
    const tab = <MyStoreTab isAuthed onSignIn={jest.fn()} intent={{ kind: 'product', at: 1 }} />;
    const tree = render(tab);
    expect(forms(tree)).toHaveLength(0);
    mockMyStores = query({ data: [STORE] });
    act(() => tree.update(React.cloneElement(tab)));
    act(() => { jest.advanceTimersByTime(1000); });
    expect(forms(tree)).toHaveLength(1);
    expect(texts(tree)).toContain('stores.newListing');
  });
});

describe('store and mini app strings', () => {
  const dir = resolve(__dirname, '../../i18n/locales');
  const read = (file: string) => JSON.parse(readFileSync(join(dir, file), 'utf8'));
  const en = read('en.json');

  it('translates store-not-found and the mini app host controls in every locale', () => {
    for (const file of readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'en.json')) {
      const locale = read(file);
      const values = {
        storeNotFound: locale.stores?.storeNotFound,
        close: locale.miniApps?.host?.close,
        backToStore: locale.miniApps?.host?.backToStore,
        notFound: locale.miniApps?.host?.notFound,
      };
      const english = {
        storeNotFound: en.stores.storeNotFound,
        close: en.miniApps.host.close,
        backToStore: en.miniApps.host.backToStore,
        notFound: en.miniApps.host.notFound,
      };
      for (const [key, value] of Object.entries(values)) {
        expect([file, key, typeof value]).toEqual([file, key, 'string']);
        expect([file, key, value]).not.toEqual([file, key, english[key as keyof typeof english]]);
      }
    }
  });
});

beforeEach(() => { draftStorage.delete('dehub-drafts-v1'); __resetDraftCacheForTests(); });
