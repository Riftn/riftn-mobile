import { storage as draftStorage } from '../../libs/storage';
import { __resetDraftCacheForTests } from '../../libs/draft-cache';
import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';

jest.mock('../../navigation/tabBarPageEnd', () => ({ TAB_BAR_PAGE_END: 96 }));
jest.mock("../../components/ui/KeyboardSpace", () => ({ __esModule: true, default: () => null, useKeyboardSpace: () => ({ value: 0 }), useKeyedHeight: () => null }));
jest.mock('../../components/common/PageContentSkeleton', () => ({ __esModule: true, default: 'PageContentSkeleton' }));
jest.mock('../../components/page/tileGlass', () => ({ SceneGlass: () => null, SceneLine: ({ children }: any) => children, useTileGlass: () => ({ frost: null }), useTilePane: () => undefined }));
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));

// Hardware-back listeners currently registered, newest last.
const mockBackHandlers = new Set<() => boolean>();
jest.mock('react-native', () => {
  const R = require('react');
  const slot = (c: any) => (c == null ? null : R.isValidElement(c) ? c : R.createElement(c));
  return {
    View: 'View',
    Text: 'Text',
    TouchableOpacity: 'TouchableOpacity',
    Pressable: 'Pressable',
    ActivityIndicator: 'ActivityIndicator',
    Modal: 'Modal',
    TextInput: 'TextInput',
    KeyboardAvoidingView: 'KeyboardAvoidingView',
    ScrollView: 'ScrollView',
    I18nManager: { isRTL: false },
    useWindowDimensions: () => ({ width: 390, height: 844 }),
    StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s },
    Platform: { OS: 'android', select: (o: Record<string, unknown>) => o.android },
    Alert: { alert: jest.fn() },
    BackHandler: {
      addEventListener: (_event: string, cb: () => boolean) => {
        mockBackHandlers.add(cb);
        return { remove: () => mockBackHandlers.delete(cb) };
      },
    },
    FlatList: (props: any) =>
      R.createElement(
        'FlatList',
        null,
        slot(props.ListHeaderComponent),
        props.data.length === 0
          ? slot(props.ListEmptyComponent)
          : props.data.map((item: any, index: number) =>
              R.createElement(R.Fragment, { key: index }, props.renderItem({ item, index })),
            ),
      ),
  };
});

// Runs the effect only while the screen is focused, and cleans it up on blur,
// like the real hook does when a post is pushed on top.
let mockSetFocused: (focused: boolean) => void = () => {};
let mockRouteParams: Record<string, unknown> | undefined;
jest.mock('@react-navigation/native', () => ({
  NavigationRouteContext: require('react').createContext(undefined),
  useRoute: () => ({ params: mockRouteParams }),
  useFocusEffect: (effect: () => void | (() => void)) => {
    const R = require('react');
    const [focused, setFocused] = R.useState(true);
    mockSetFocused = setFocused;
    R.useEffect(() => (focused ? effect() : undefined), [effect, focused]);
  },
}));
// Stable like the real t: fetchFoldersList depends on it.
const mockT = (key: string) => key;
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: mockT }) }));
jest.mock('../../components/ui/GlassModal', () => ({ __esModule: true, default: ({ visible, children }: any) => (visible ? children : null) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0 }) }));
jest.mock('../../context/AuthContext', () => ({ useUser: () => ({ address: 'draft-test' }), useAuthState: () => ({ isSignedIn: true, needsUsername: false }) }));
jest.mock('../../hooks/useGateToHome', () => ({ useGateToHome: () => {} }));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ isMinimal: false }) }));
jest.mock('../../theme/minimal', () => ({
  MINIMAL_HAIRLINE: '#333',
  MINIMAL_INSET: 16,
  MINIMAL_TAB_TEXT: '#999',
  MINIMAL_TAB_TEXT_ACTIVE: '#fff',
  minimalFlat: {},
  minimalTab: {},
  minimalTabActive: {},
  minimalTabStrip: {},
}));
jest.mock('../../components/DeHubLoader', () => ({ DeHubLoader: () => null }));
jest.mock('../../components/Feed/DeHubRefreshControl', () => ({
  DeHubRefreshControl: () => null,
  DeHubRefreshMark: () => null,
}));
jest.mock('../../components/ui/LoadErrorState', () => () => null);
jest.mock('../../components/ScreenHeader', () => ({ tabs, children, ...props }: any) =>
  require('react').createElement('ScreenHeader', props, tabs, children));
jest.mock('../../components/page/PageKit', () => ({
  useSideGap: () => 8,
  // Tabs as plain pressable labels, so the test can still tap "Collections".
  PageTabs: ({ tabs, onChange }: { tabs: { id: string; label: string }[]; onChange: (id: string) => void }) => {
    const R = require('react');
    return tabs.map((tab) =>
      R.createElement('TouchableOpacity', { key: tab.id, onPress: () => onChange(tab.id) }, R.createElement('Text', null, tab.label)),
    );
  },
  PageEmpty: () => null,
  PaneRow: ({ children }: any) => children,
  useKitColors: () => ({ flat: true }),
  KitButton: ({ label, disabled, onPress }: any) =>
    require('react').createElement('TouchableOpacity', { disabled, onPress }, require('react').createElement('Text', null, label)),
}));
jest.mock('../../components/Profile/PostsInfiniteList', () => 'PostsInfiniteList');
jest.mock('../../components/Profile/PlaylistPlayRow', () => 'PlaylistPlayRow');
jest.mock('../../libs/playlistPlay', () => ({ loadAllFolderItems: jest.fn(() => Promise.resolve([])) }));
jest.mock('react-native-gesture-handler', () => {
  const pan: any = new Proxy({}, { get: () => () => pan });
  return { Gesture: { Pan: () => pan }, GestureDetector: ({ children }: any) => children };
});
jest.mock('react-native-reanimated', () => ({
  runOnJS: (fn: any) => fn,
  useSharedValue: (value: unknown) => ({ value }),
}));
jest.mock('../../hooks/useSwipeBack', () => ({ SwipeBackPan: require('react').createContext(null) }));
jest.mock('../../libs/swipe-back', () => ({ pageSwipeAllowed: () => true, SWIPE_BACK_EDGE: 24 }));
jest.mock('../../services/user.service', () => ({ clearWatchHistory: jest.fn() }));
jest.mock('../../components/ui/Icon', () => () => null);
jest.mock('../../components/ui/CustomSwitch', () => () => null);
jest.mock('../../components/ui/Dropdown', () => 'Dropdown');
jest.mock('../../libs', () => ({ toastError: jest.fn(), toastSuccess: jest.fn() }));
jest.mock('../../services/bookmark.service', () => ({
  getFolders: jest.fn(),
  createFolder: jest.fn(),
  updateFolder: jest.fn(),
  deleteFolder: jest.fn(),
}));

import SavedPostsScreen from '../../screens/SavedPostsScreen';
import { Alert } from 'react-native';
import { createFolder, deleteFolder, getFolders } from '../../services/bookmark.service';

const fetchFolders = getFolders as jest.Mock;
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)); });

const pressText = (tree: ReactTestRenderer, label: string) => {
  let node = tree.root.find((n) => n.type === 'Text' && n.props.children === label);
  while (node.type !== 'TouchableOpacity' && node.type !== 'Pressable') node = node.parent!;
  act(() => { node.props.onPress(); });
};
const openCollection = (tree: ReactTestRenderer) =>
  tree.root.findAll((n) => n.type === 'PostsInfiniteList' && n.props.variant === 'folder');
const pressBack = () => {
  const handlers = [...mockBackHandlers];
  let handled = false;
  act(() => { handled = handlers.length > 0 && handlers[handlers.length - 1](); });
  return handled;
};

let tree: ReactTestRenderer;

beforeEach(() => {
  mockRouteParams = undefined;
  mockBackHandlers.clear();
  fetchFolders.mockReset();
  fetchFolders.mockResolvedValue({ result: [{ _id: 'f1', name: 'Road trip', itemCount: 3 }] });
});

afterEach(() => act(() => tree?.unmount()));

it('leaves an open collection on Android back and refetches the list once', async () => {
  act(() => { tree = create(<SavedPostsScreen />); });
  pressText(tree, 'bookmarks.folders');
  await flush();
  expect(fetchFolders).toHaveBeenCalledTimes(1);

  // On the collections list back is left to the stack.
  expect(mockBackHandlers.size).toBe(0);

  pressText(tree, 'Road trip');
  expect(openCollection(tree)).toHaveLength(1);
  expect(mockBackHandlers.size).toBe(1);

  expect(pressBack()).toBe(true);
  await flush();
  expect(openCollection(tree)).toHaveLength(0);
  expect(tree.root.findAll((n) => n.type === 'Text' && n.props.children === 'Road trip')).toHaveLength(1);
  expect(mockBackHandlers.size).toBe(0);
  expect(fetchFolders).toHaveBeenCalledTimes(2);
});

const lists = (tree: ReactTestRenderer) =>
  tree.root.findAll((n) => n.type === 'PostsInfiniteList').map((n) => n.props.variant);

const pick = (tree: ReactTestRenderer, value: string) => {
  const menu = tree.root.find((n) => n.type === 'Dropdown' && n.props.options.some((o: any) => o.value === value));
  act(() => { menu.props.onChange(value); });
};

it('requests each publication order and keeps it with a type picked', () => {
  act(() => { tree = create(<SavedPostsScreen />); });
  const list = () => tree.root.find((n) => n.type === 'PostsInfiniteList').props;
  expect(list().postOrder).toBeUndefined();
  pick(tree, 'oldest');
  expect(list().postOrder).toBe('oldest');
  pick(tree, 'music');
  expect(list().postOrder).toBe('oldest');
  expect(list().filter({ postType: 'feed-audio' })).toBe(true);
  expect(list().filter({ postType: 'video' })).toBe(false);
  pick(tree, 'newest');
  expect(list().postOrder).toBe('newest');
  act(() => tree.unmount());
});

it('shows purchases under Paid, without an order menu', () => {
  act(() => { tree = create(<SavedPostsScreen />); });
  pick(tree, 'paid');
  expect(lists(tree)).toEqual(['unlocked']);
  expect(tree.root.findAll((n) => n.type === 'Dropdown')).toHaveLength(1);
});

it('opens on saved posts with search and filters, wherever it is opened from', async () => {
  act(() => { tree = create(<SavedPostsScreen />); });
  expect(lists(tree)).toEqual(['saved']);
  expect(tree.root.findAll((n) => n.type === 'TextInput' && n.props.placeholder === 'bookmarks.searchPlaceholder')).toHaveLength(1);
  act(() => tree.unmount());

  // The bar and menu ask for the saved tab by name: same screen, same tab.
  mockRouteParams = { initialTab: 'saved' };
  act(() => { tree = create(<SavedPostsScreen />); });
  expect(lists(tree)).toEqual(['saved']);
  expect(tree.root.findAll((n) => n.type === 'TextInput' && n.props.placeholder === 'bookmarks.searchPlaceholder')).toHaveLength(1);
});

it('has liked and history tabs, and history says what it is', () => {
  act(() => { tree = create(<SavedPostsScreen />); });
  pressText(tree, 'bookmarks.liked');
  expect(lists(tree)).toEqual(['liked']);
  pressText(tree, 'bookmarks.history');
  expect(lists(tree)).toEqual(['watched']);
  expect(tree.root.findAll((n) => n.type === 'Text' && n.props.children === 'bookmarks.historyNote')).toHaveLength(1);
});

it('opens straight on collections when asked', async () => {
  mockRouteParams = { initialTab: 'folders' };
  act(() => { tree = create(<SavedPostsScreen />); });
  await flush();
  expect(fetchFolders).toHaveBeenCalledTimes(1);
  expect(tree.root.findAll((n) => n.type === 'Text' && n.props.children === 'Road trip')).toHaveLength(1);
});

it('does not catch back on a post opened from the collection', async () => {
  act(() => { tree = create(<SavedPostsScreen />); });
  pressText(tree, 'bookmarks.folders');
  await flush();
  pressText(tree, 'Road trip');

  // A post pushed on top blurs this screen: its back must close the post.
  act(() => mockSetFocused(false));
  expect(mockBackHandlers.size).toBe(0);

  // Coming back to the collection re-arms it.
  act(() => mockSetFocused(true));
  expect(mockBackHandlers.size).toBe(1);
  expect(openCollection(tree)).toHaveLength(1);
});

beforeEach(() => { draftStorage.delete('dehub-drafts-v1'); __resetDraftCacheForTests(); });

const nameField = () => tree.root.find((n) => n.type === 'TextInput' && n.props.placeholder === 'savedPosts.namePlaceholder').props;
const pressMenu = () => act(() => {
  tree.root.find((n) => n.type === 'TouchableOpacity' && n.props.accessibilityLabel === 'savedPosts.collectionOptions').props.onPress();
});

it('starts a new folder empty after another one was opened for editing', async () => {
  mockRouteParams = { initialTab: 'folders' };
  act(() => { tree = create(<SavedPostsScreen />); });
  await flush();
  pressMenu();
  pressText(tree, 'savedPosts.editCollection');
  expect(nameField().value).toBe('Road trip');
  pressText(tree, 'savedPosts.newCollection');
  expect(nameField().value).toBe('');
  act(() => nameField().onChangeText('Sea'));
  (createFolder as jest.Mock).mockResolvedValue({ status: true, result: { _id: 'f2', name: 'Sea' } });
  pressText(tree, 'communities.create');
  await flush();
  expect(createFolder).toHaveBeenCalledWith('Sea', '', false);
  expect(tree.root.findAll((n) => n.type === 'TextInput')).toHaveLength(0);
});

it('stays in the open folder until it is really deleted', async () => {
  mockRouteParams = { initialTab: 'folders' };
  act(() => { tree = create(<SavedPostsScreen />); });
  await flush();
  pressText(tree, 'Road trip');
  expect(openCollection(tree)).toHaveLength(1);
  (deleteFolder as jest.Mock).mockResolvedValue({ status: true });
  const header = tree.root.find((n) => n.props.rightContent && n.props.canGoBack);
  act(() => header.props.rightContent.props.onPress());
  pressText(tree, 'savedPosts.deleteCollection');
  expect(openCollection(tree)).toHaveLength(1);
  const [, , buttons] = (Alert.alert as jest.Mock).mock.calls.at(-1)!;
  await act(async () => { await buttons[1].onPress(); });
  expect(openCollection(tree)).toHaveLength(0);
});
