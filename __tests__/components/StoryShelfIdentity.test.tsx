import React from 'react';
import { ScrollView } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import StoryCreateBar, { StoryCreatePlus, StoryCreateTile } from '../../components/Stories/StoryCreateBar';
import StoryShelf from '../../components/Stories/StoryShelf';
import { ActivityShelfMenu } from '../../components/Stories/ActivityShelfMenu';
import HoldSheet from '../../components/ui/HoldSheet';
import { markActivityViewed } from '../../libs/activity-viewed';
import { getActivityShelfPreferences, setActivityBarHidden, setActivityItemsHidden, setActivityView } from '../../libs/activity-shelf-preferences';

const mockOpenLive = jest.fn();
const mockOpenStory = jest.fn();
const mockOpenCreator = jest.fn();
const mockLive = { id: 'live-room', kind: 'stream', wallet: 'host', title: 'Trail watch', displayName: 'Maya Chen', cover: 'broadcast.jpg' };
let mockIsLight = false;
let mockThinLine = false;
let mockExtra = 0;
let mockRows: unknown[] = [];
let mockTv: unknown = null;
let mockSquare: unknown = null;
let mockRooms: { hostAddress: string }[] = [];
let mockOwnStory = false;
let mockOnAir = false;
let mockFacesReady = true;
const mockAccount = { hideBadgeAndBalance: false };
// The shelf has already checked everyone who is up.
const mockHosts = () => [...new Set(['host', ...(mockOnAir ? ['owner'] : []), ...(mockRows as { wallet: string }[]).map(row => row.wallet.toLowerCase()),
  ...mockRooms.map(room => room.hostAddress), ...((mockSquare as { faces?: { address: string }[] } | null)?.faces ?? []).map(face => face.address)])].sort().join(',');
jest.mock('../../components/Stories/useFacesReady', () => ({ useFacesReady: () => mockFacesReady, warmPictures: jest.fn() }));
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  Platform: { OS: 'android' }, I18nManager: { isRTL: false },
  PixelRatio: { getFontScale: () => 1 },
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  ScrollView: 'ScrollView', Text: 'Text', TouchableOpacity: 'TouchableOpacity', View: 'View',
  Animated: { View: 'AnimatedView', Value: function MockValue() { return {}; }, loop: () => ({ start: () => {}, stop: () => {} }), sequence: () => ({}), timing: () => ({}) },
  Easing: { inOut: () => () => 0, ease: () => 0 },
  AccessibilityInfo: { isReduceMotionEnabled: () => Promise.resolve(true) },
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {}, absoluteFillObject: {}, hairlineWidth: 0.5 },
}));
jest.mock('../../components/Stories/StoryCreateBar', () => ({
  __esModule: true, default: () => null, StoryCreateTile: ({ children }: { children: React.ReactNode }) => children, StoryCreatePlus: ({ children }: { children?: React.ReactNode }) => children ?? null,
  useStoryFeedLineMode: () => mockThinLine,
}));
jest.mock('../../components/Christmas/XmasDecor', () => ({ XmasSnowCap: () => null, useXmasPageSnow: () => false }));
jest.mock('react-native-gesture-handler', () => ({ GestureDetector: 'GestureDetector' }));
jest.mock('@react-native-masked-view/masked-view', () => 'MaskedView');
jest.mock('react-native-svg', () => ({ __esModule: true, default: 'Svg', Path: 'Path', Circle: 'Circle', Defs: 'Defs', RadialGradient: 'RadialGradient', Stop: 'Stop' }));
let mockStill = true;
jest.mock('react-native-reanimated', () => ({
  __esModule: true,
  default: { View: 'View', createAnimatedComponent: (part: unknown) => part },
  Easing: { bezierFn: () => (k: number) => k, linear: (k: number) => k },
  useAnimatedProps: (read: () => unknown) => read(), useAnimatedStyle: (read: () => unknown) => read(),
  useReducedMotion: () => mockStill, useSharedValue: (value: unknown) => require('react').useRef({ value }).current, withTiming: (to: number) => to,
  withRepeat: (to: number) => to, cancelAnimation: () => {}, ReduceMotion: { Never: 'never' },
}));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'Gradient' }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string, options?: { defaultValue: string }) => options?.defaultValue || key }) }));
jest.mock('valtio', () => ({ useSnapshot: () => ({}) }));
jest.mock('@tanstack/react-query', () => ({ useQueryClient: () => ({}), useQuery: () => ({ data: { askedHosts: mockHosts(), liveHosts: ['host', 'late', 'soon', 'owner'], shelf: [...(mockOwnStory ? [{
  own: true, author: { address: 'owner', username: 'owner' }, latestAt: new Date().toISOString(),
  items: [{ id: 'mine', status: 'ready', type: 'photo', mediaUrl: 'mine.jpg', createdAt: new Date().toISOString() }],
}] : []), {
  author: { address: 'creator', username: 'the_handle', displayName: 'River Song' },
  latestAt: new Date().toISOString(),
  items: [{ id: 'opening', status: 'ready', type: 'photo', mediaUrl: 'opening.jpg', posterUrl: 'poster.jpg', createdAt: new Date().toISOString() }],
}, ...Array.from({ length: mockExtra }, (_, i) => ({
  author: { address: 'friend' + i, username: 'friend' + i },
  items: [{ id: 'photo' + i, status: 'ready', type: 'photo', mediaUrl: 'photo.jpg', createdAt: new Date().toISOString() }],
}))] } }) }));
jest.mock('../../hooks/useStoriesEnabled', () => ({ useStoriesEnabled: () => ({ storiesEnabled: true }) }));
jest.mock('../../context/AuthContext', () => ({ useUser: () => ({ address: 'owner' }), useAuthActions: () => ({ requireAuth: (run: () => void) => run() }) }));
jest.mock('../../context/PagerGestureContext', () => ({
  usePagerGestureRef: () => null,
  useHorizontalSectionGuard: () => null,
}));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ isLight: mockIsLight }) }));
jest.mock('../../components/Stories/useExtraActivity', () => ({ useExtraActivity: () => ({ rows: mockRows, loading: false }) }));
jest.mock('../../components/Stories/useShelfTv', () => ({ useShelfTv: () => ({ tv: mockTv, openTv: jest.fn() }) }));
jest.mock('../../hooks/useGameLobbies', () => ({ roomPlace: () => ({ name: 'Riftn HQ', cover: 'cover.webp', path: '/build' }), useGameLobbies: () => mockRooms, useGameLobbiesLoading: () => false }));
jest.mock('../../hooks/useSquareNow', () => ({ useSquareCrowd: () => ({ square: mockSquare, loading: false }) }));
jest.mock('../../components/games/LobbyDetails', () => ({ useLobbyDetails: () => ({ details: null }) }));
jest.mock('../../hooks/useHomePostFilter', () => ({ useHomeMatureAllowed: () => false }));
jest.mock('../../hooks/useAccountBadge', () => ({ useBadgeAccount: () => mockAccount }));
jest.mock('../../components/Home/LiveNowBar', () => ({ LiveFace: 'LiveFace', useLiveNowItems: () => ({ items: [mockLive, ...(mockOnAir ? [{ id: '6b2a692a735fe7767824e663', tokenId: 7, kind: 'stream', wallet: 'Owner', title: 'My show', playbackUrl: 'x' }] : [])], open: mockOpenLive }) }));
jest.mock('../../libs/misc', () => ({ getBadgeUrlFor: () => 42, getAvatarUrl: (uri: string) => uri }));
jest.mock('../../components/common/NameBadge', () => ({ __esModule: true, default: ({ badge }: { badge?: number }) => (badge == null ? null : require('react').createElement('Image', { source: badge })) }));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/common/Avatar', () => 'Avatar');
jest.mock('../../services/stories.service', () => ({}));
jest.mock('../../store/stories.store', () => ({ openStoryViewer: (...args: unknown[]) => mockOpenStory(...args), openStoryCreator: () => mockOpenCreator(), closeStoryViewer: jest.fn(), storiesState: {} }));
jest.mock('../../config/storefront', () => ({}));
jest.mock('../../hooks/useLiveAudience', () => ({ useLiveAudience: () => ({ data: undefined }) }));
jest.mock('../../components/ui/HoldSheet', () => 'HoldSheet');
jest.mock('../../libs/toast', () => ({ toastSuccess: jest.fn() }));
jest.mock('../../services/block.service', () => ({ blockUser: jest.fn() }));
jest.mock('../../components/Hide/HidePersonSheet', () => 'HidePersonSheet');

it('lets the first post supply the gap below the activity row in thin-line mode', () => {
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<StoryShelf />); });
  expect(tree.root.findByType(ScrollView).props.style).toContainEqual(expect.objectContaining({ marginBottom: 8 }));
  expect(tree.root.findByType(ScrollView).props).toMatchObject({
    horizontal: true, nestedScrollEnabled: true, scrollEnabled: true, decelerationRate: 0.99,
  });

  mockThinLine = true;
  try {
    act(() => tree.update(<StoryShelf key="thin-line" />));
    expect(tree.root.findByType(ScrollView).props.style).toContainEqual({ marginBottom: 0 });
  } finally {
    mockThinLine = false;
    act(() => tree.unmount());
  }
});

it('names each pill and respects badge visibility', () => {
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<StoryShelf />); });
  const nodes = () => tree.root.findAll(node => typeof node.type === 'string');
  for (const label of ['Maya Chen', '@the_handle']) {
    expect(nodes().some(node => String(node.type) === 'Text' && node.props.children === label)).toBe(true);
  }
  expect(nodes().some(node => node.props.source === 42)).toBe(true);
  act(() => tree.unmount());
  mockAccount.hideBadgeAndBalance = true;
  act(() => { tree = create(<StoryShelf />); });
  expect(nodes().some(node => node.props.source === 42)).toBe(false);
  act(() => tree.unmount());
  mockAccount.hideBadgeAndBalance = false;
});

it('hides pill text only above six activities, keeping Create and live access', () => {
  let tree!: ReactTestRenderer;
  try {
    mockExtra = 4;
    act(() => { tree = create(<StoryShelf />); });
    expect(tree.root.findAllByType(StoryCreateTile)).toHaveLength(1);
    // One more while someone looks: the row keeps its shape until it opens again.
    const names = () => tree.root.findAll(node => node.props.children === '@the_handle').length;
    mockExtra = 5;
    act(() => tree.update(<StoryShelf {...({ redraw: 1 } as object)} />));
    expect(names()).toBeGreaterThan(0);
    act(() => tree.update(<StoryShelf key="seven" />));
    // Faces only: the + sits on your own picture.
    expect(tree.root.findAllByType(StoryCreateTile)).toHaveLength(0);
    expect(tree.root.findAllByType(StoryCreatePlus)).toHaveLength(1);
    expect(tree.root.findAll(node => node.props.children === '@the_handle')).toHaveLength(0);
    expect(tree.root.findByProps({ accessibilityLabel: 'Trail watch, stages.live' })).toBeTruthy();
  } finally {
    mockExtra = 0;
    act(() => tree?.unmount());
  }
});

it('draws the row once, when everything is in, on empty seats of the same shape', () => {
  mockFacesReady = false;
  try {
    let tree!: ReactTestRenderer;
    act(() => { tree = create(<StoryShelf />); });
    const seats = tree.root.findAllByType('Avatar' as never).length;
    // Only your own circle, with the +, has its picture already.
    expect(seats).toBe(1);
    expect(tree.root.findAllByType(ScrollView)).toHaveLength(1);
    mockFacesReady = true;
    act(() => { tree.update(<StoryShelf key="ready" />); });
    expect(tree.root.findAllByType('TouchableOpacity' as never).length).toBeGreaterThan(1);
  } finally {
    mockFacesReady = true;
  }
});

it('puts what is on air first, then the rest closest to now', () => {
  const row = (id: string, kind: string, minutes: number) => ({
    id, kind, wallet: id, name: id, at: new Date(Date.now() + minutes * 60_000).toISOString(), open: jest.fn(),
  });
  mockRows = [row('late', 'replay', -600), row('soon', 'scheduledStage', 30)];
  let tree!: ReactTestRenderer;
  try {
    act(() => { tree = create(<StoryShelf />); });
    const labels = tree.root.findAll(node => typeof node.type === 'string' && node.props.accessibilityRole === 'button')
      .map(node => String(node.props.accessibilityLabel).split(',')[0]);
    expect(labels).toEqual(['Trail watch', '@the_handle', 'soon', 'late']);
  } finally {
    mockRows = [];
    act(() => tree?.unmount());
  }
});

it('hides the Moment cover and keeps separate Live, Story, and Create controls', () => {
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<StoryShelf />); });
  const tap = (label: string) => {
    const button = tree.root.findByProps({ accessibilityRole: 'button', accessibilityLabel: label });
    act(() => button.props.onPress());
  };
  // A live plays in the Moments viewer first; Join live there opens the room.
  tap('Trail watch, stages.live');
  expect(mockOpenStory).toHaveBeenLastCalledWith(expect.arrayContaining([
    expect.objectContaining({ items: [expect.objectContaining({ id: 'activity:stream:live-room' })] }),
  ]), 0);
  const storyMedia = tree.root.findAll(node => ['opening.jpg', 'poster.jpg'].includes(node.props.source?.uri));
  expect(storyMedia).toHaveLength(0);
  const card = tree.root.findByProps({ accessibilityRole: 'button', accessibilityLabel: '@the_handle' });
  expect(card.findAll(node => String(node.type) === 'Text').map(node => node.props.children)).toContain('@the_handle');
  expect(card.findAll(node => String(node.type) === 'Text' && node.props.children === 'Story')).toHaveLength(1);
  tap('@the_handle');
  expect(mockOpenStory).toHaveBeenLastCalledWith([
    expect.objectContaining({ items: [expect.objectContaining({ id: 'activity:stream:live-room' })] }),
    expect.objectContaining({ items: [expect.objectContaining({ id: 'opening', mediaUrl: 'opening.jpg' })] }),
  ], 1);
  const createTile = tree.root.findByType(StoryCreateTile);
  const plus = createTile.findByProps({ name: 'Plus' });
  expect(tree.root.findByProps({ name: '@the_handle', size: 36, radius: 18 })).toBeTruthy();
  expect(createTile.props.height).toBe(52);
  expect(plus.props.size).toBe(18);
  expect(plus.parent?.props.style).toContainEqual(expect.objectContaining({ width: 52, height: 52, borderRadius: 26, borderWidth: 1 }));
  expect(mockOpenStory).toHaveBeenCalledTimes(2);
  act(() => tree.unmount());
});

it('offers the activity actions on long press and hides only the selected story', () => {
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<StoryShelf />); });
  const pill = (name: string) => tree.root.findByProps({ accessibilityRole: 'button', accessibilityLabel: name });
  const select = (key: string) => {
    const sheet = tree.root.findByType(HoldSheet);
    expect(sheet.props.visible).toBe(true);
    const tile = (sheet.props.tiles as { key: string; onPress: () => void }[]).find(item => item.key === key);
    expect(tile).toBeDefined();
    act(() => tile?.onPress());
    act(() => sheet.props.onDismiss());
  };
  try {
    act(() => pill('Trail watch, stages.live').props.onLongPress());
    select('open');
    expect(mockOpenLive).toHaveBeenCalledWith(mockLive);
    act(() => pill('@the_handle').props.onLongPress());
    expect(tree.root.findByType(HoldSheet).props.tiles.map((tile: { label: string }) => tile.label)).toEqual([
      'Hide activity bar', 'Compact activity bar', 'Hide story', 'Watch story', 'hidePerson.menu', 'Block creator',
    ]);
    select('hide-item');
    expect(tree.root.findAllByProps({ accessibilityLabel: '@the_handle' })).toHaveLength(0);
    expect(pill('Trail watch, stages.live')).toBeTruthy();
    act(() => pill('Trail watch, stages.live').props.onLongPress());
    select('hide-bar');
    expect(tree.root.findByType(StoryCreateBar)).toBeTruthy();
    expect(tree.root.findAllByType(StoryCreateTile)).toHaveLength(0);
    expect(tree.root.findAllByProps({ accessibilityLabel: 'Trail watch, stages.live' })).toHaveLength(0);
  } finally {
    act(() => tree.unmount());
    setActivityBarHidden(false);
    setActivityItemsHidden(['story:opening'], false);
  }
});

it('waits for native dismissal before opening a status and keeps status visibility separate', () => {
  const open = jest.fn();
  const close = jest.fn();
  const view = <ActivityShelfMenu visible bar="status" onClose={close}
    target={{ kind: 'status', ids: ['status:one'], creator: 'creator', open }} />;
  let tree!: ReactTestRenderer;
  act(() => { tree = create(view); });
  const sheet = tree.root.findByType(HoldSheet);
  const tiles = sheet.props.tiles as { key: string; label: string; onPress: () => void }[];
  try {
    expect(tiles.map(tile => tile.label)).toEqual(['Hide status bar', 'Hide status', 'View status', 'hidePerson.menu', 'Block creator']);
    act(() => tiles.find(tile => tile.key === 'open')?.onPress());
    expect(close).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
    act(() => sheet.props.onDismiss());
    expect(open).toHaveBeenCalledTimes(1);
    act(() => tiles.find(tile => tile.key === 'hide-bar')?.onPress());
    act(() => sheet.props.onDismiss());
    expect(getActivityShelfPreferences()).toMatchObject({ statusesHidden: true, hidden: false });
  } finally {
    act(() => tree.unmount());
    setActivityBarHidden(false, 'status');
  }
});

it('outlines live and moment pills with no grey fill in light mode', () => {
  let tree!: ReactTestRenderer;
  mockIsLight = true;
  try {
    act(() => { tree = create(<StoryShelf />); });
    const pills = tree.root.findAll(node => String(node.type) === 'View' && Array.isArray(node.props.style) && node.props.style.some((style: { width?: number } | undefined) => style?.width === 176) && node.props.style.some(
      (style: { borderColor?: string } | undefined) => style?.borderColor === 'hsla(240,8%,4%,0.08)',
    ));
    expect(pills).toHaveLength(2);
    for (const pill of pills) {
      expect(pill.props.style).toContainEqual({ borderColor: 'hsla(240,8%,4%,0.08)', backgroundColor: 'transparent' });
    }
  } finally {
    act(() => tree?.unmount());
    mockIsLight = false;
  }
});

it('shows no time chip on moment tiles; the time lives inside the moment', () => {
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<StoryShelf />); });
  const flatten = (style: unknown): Record<string, unknown> =>
    Array.isArray(style) ? Object.assign({}, ...style.filter(Boolean).map(flatten)) : (style as Record<string, unknown>) ?? {};
  const rims = tree.root.findAll(node => typeof node.type === 'string'
    && flatten(node.props.style).borderColor === 'rgba(255,255,255,0.55)');
  expect(rims).toHaveLength(0);
  act(() => tree.unmount());
});

it('offers the look the row does not have, and keeps the choice', () => {
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<StoryShelf />); });
  const faces = () => tree.root.findAll(node => (node.type as unknown) === 'MaskedView').length;
  const tile = () => {
    if (!tree.root.findAllByType(ActivityShelfMenu).length) {
      act(() => tree.root.findAll(node => (node.type as unknown) === 'TouchableOpacity' && !!node.props.onLongPress)[0].props.onLongPress());
    }
    return tree.root.findByType(HoldSheet).props.tiles.find((item: { key: string }) => item.key === 'expand');
  };
  const pick = () => {
    act(() => tile().onPress());
    act(() => tree.root.findByType(HoldSheet).props.onDismiss());
  };
  try {
    expect(faces()).toBe(0);
    expect(tile().label).toBe('Compact activity bar');
    pick();
    expect(faces()).toBeGreaterThan(0);
    expect(tile().label).toBe('Expand activity info');
    pick();
    expect(faces()).toBe(0);
    expect(getActivityShelfPreferences().view).toBe('full');
  } finally {
    act(() => setActivityView('auto'));
    act(() => tree.unmount());
  }
});

it('shows your own live as your tile, with your Moments behind it', () => {
  mockOwnStory = true;
  mockOnAir = true;
  let tree!: ReactTestRenderer;
  try {
    act(() => { tree = create(<StoryShelf />); });
    const live = tree.root.findAll(node => node.props.item?.tokenId === 7 && typeof node.props.onOpen === 'function')[0];
    expect(live).toBeTruthy();
    mockOpenStory.mockClear();
    act(() => live.props.onOpen());
    const [playlist, index] = mockOpenStory.mock.calls[0];
    expect(playlist[index].author.address).toBe('owner');
    expect(playlist[index].items[0].activity).toMatchObject({ heart: '7', live: { tokenId: 7 } });
    expect(playlist[index].items[1].id).toBe('mine');
  } finally {
    mockOwnStory = false;
    mockOnAir = false;
    act(() => tree.unmount());
  }
});

it('puts live TV after everything else and before the replays, with who is watching', () => {
  mockRows = [
    { id: 'r1', kind: 'replay', wallet: 'late', name: 'Rae', at: new Date(Date.now() - 60_000).toISOString(), open: jest.fn() },
    { id: 'm1', kind: 'mint', wallet: 'soon', name: 'Otto', at: new Date(Date.now() - 36e5).toISOString(), open: jest.fn() },
  ];
  mockTv = { id: 'ch-1', name: 'Botflix TV', streamUrl: 'https://x/tv.m3u8', watching: 1200 };
  let tree!: ReactTestRenderer;
  try {
    act(() => { tree = create(<StoryShelf />); });
    const labels = tree.root.findAll(node => typeof node.props.label === 'string' && typeof node.props.onPress === 'function' && node.props.onMenu).map(node => node.props.label.split(',')[0]);
    const order = labels.filter((label, i) => labels.indexOf(label) === i);
    expect(order.slice(-3)).toEqual(['Otto', 'Botflix TV', 'Rae']);
    expect(JSON.stringify(tree.toJSON())).toContain('watching');
    const tile = tree.root.findAll(node => String(node.props.label).startsWith('Botflix TV') && node.props.onPress)[0];
    mockOpenStory.mockClear();
    act(() => tile.props.onPress());
    const [playlist, index] = mockOpenStory.mock.calls[0];
    expect(playlist[index].items[0].activity).toMatchObject({ kind: 'tv', show: { type: 'tv', url: 'https://x/tv.m3u8' } });
    expect(playlist[index + 1].items[0].activity.kind).toBe('replay');
  } finally {
    mockRows = [];
    mockTv = null;
    act(() => tree.unmount());
  }
});

describe('a place with many people in it', () => {
  const person = (address: string) => ({ address, name: '@' + address, avatar: null });
  const room = (hostAddress: string, more = {}) => ({ code: 'AAAAAA-' + hostAddress, hqFloor: 'AAAAAA', name: 'Open floor', host: '@' + hostAddress, hostAddress, hostAvatar: null, players: 2, max: 16, ...more });
  const tileOf = (tree: ReactTestRenderer, name: string) => tree.root.findAll(node => String(node.props.label).startsWith(name + ',') && node.props.onPress)[0];
  const facesIn = (tile: ReactTestRenderer['root']) => tile.findAll(node => String(node.props.name).startsWith('@') && !!node.props.radius).map(node => node.props.name).filter((name, i, all) => all.indexOf(name) === i);
  let tree!: ReactTestRenderer;
  const draw = () => act(() => { tree = create(<StoryShelf />); });
  afterEach(() => { mockSquare = null; mockRooms = []; act(() => tree.unmount()); });

  it.each([1, 2, 3])('shows %i public pictures', people => {
    const names = ['host', 'late', 'soon'].slice(0, people);
    mockSquare = { people, halls: [], faces: names.map(a => ({ ...person(a), avatar: '/' + a + '.jpg' })) };
    draw();
    expect(facesIn(tileOf(tree, 'Town Hall'))).toEqual(names.map(a => '@' + a));
  });

  it('shows three public pictures and counts everyone once', () => {
    mockSquare = { people: 12, halls: [{ name: '@host', title: 'New Year chat' }], faces: ['young', 'host', 'late', 'soon', 'owner'].map(a => ({ ...person(a), avatar: '/' + a + '.jpg' })) };
    draw();
    const tile = tileOf(tree, 'Town Hall');
    expect(facesIn(tile)).toEqual(['@host', '@late', '@soon']);
    expect(tile.findAll(node => String(node.props.children).endsWith('+9'))).toHaveLength(0);
    mockOpenStory.mockClear();
    act(() => tile.props.onPress());
    const [playlist, index] = mockOpenStory.mock.calls[0];
    expect(playlist[index].items[0].activity).toMatchObject({ kind: 'square', title: 'New Year chat', hideIds: ['square'], show: { type: 'lobby', players: 12, max: Infinity } });
  });

  it('shows the picture of the square when nobody in it can be shown', () => {
    mockSquare = { people: 5, halls: [], faces: [person('host')] };
    draw();
    const tile = tileOf(tree, 'Town Hall');
    expect(facesIn(tile)).toEqual([]);
    expect(tile.findAll(node => String(node.props.uri).startsWith('https://riftn.com/square/door')).length).toBeGreaterThan(0);
  });

  it('makes one tile of a floor of HQ, and keeps the usual one for someone alone', () => {
    mockRooms = [room('late'), room('soon')];
    draw();
    expect(facesIn(tileOf(tree, 'Riftn HQ'))).toEqual(['@late', '@soon']);
    act(() => tree.unmount());
    mockRooms = [room('late', { players: 1 })];
    draw();
    expect(tileOf(tree, 'Riftn HQ')).toBeUndefined();
    expect(tileOf(tree, '@late')).toBeDefined();
  });

  it('leaves the row once hidden', () => {
    mockSquare = { people: 2, halls: [], faces: [] };
    act(() => setActivityItemsHidden(['square'], true));
    draw();
    expect(tileOf(tree, 'Town Hall')).toBeUndefined();
    act(() => setActivityItemsHidden(['square'], false));
  });
});

it('keeps the ring on a live after it was watched, for as long as it is on', () => {
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<StoryShelf />); });
  const seen = (kind: string) => tree.root.findAll(node => typeof node.type === 'function' && node.type.name === 'PillFace' && node.props.kind === kind).map(node => node.props.seen);
  expect(seen('moment')).toContain(false);
  act(() => markActivityViewed(['stream:live-room', 'story:opening']));
  expect(seen('stream')).toEqual([false]);
  expect(seen('moment')).not.toContain(false);
  act(() => tree.unmount());
});

it('grows a viewed face into the place of its ring, and live TV always keeps its ring', () => {
  mockTv = { id: 'ch-1', name: 'Botflix TV', streamUrl: 'https://x/tv.m3u8', watching: 1200 };
  mockRows = [{ id: 'grow', kind: 'mint', wallet: 'soon', name: 'Otto', at: new Date().toISOString(), open: jest.fn() }];
  let tree!: ReactTestRenderer;
  try {
    act(() => { tree = create(<StoryShelf />); });
    const face = (name: string) => tree.root.findAll(node => (node.type as unknown) === 'Avatar' && node.props.name === name)[0].props;
    expect(face('Otto')).toMatchObject({ size: 36, radius: 18 });
    act(() => markActivityViewed(['mint:grow', 'tv:ch-1']));
    expect(face('Otto')).toMatchObject({ size: 43, radius: 21.5 });
    expect(face('TV')).toMatchObject({ size: 36, radius: 18 });
  } finally {
    mockRows = [];
    mockTv = null;
    act(() => tree.unmount());
  }
});

it('draws the first row of a launch in once, then leaves the plain tiles', () => {
  mockStill = false;
  jest.useFakeTimers();
  let tree!: ReactTestRenderer;
  try {
    act(() => { tree = create(<StoryShelf />); });
    const rings = () => tree.root.findAll(node => (node.type as unknown) === 'Circle').length;
    expect(rings()).toBeGreaterThan(0);
    act(() => { jest.advanceTimersByTime(3000); });
    expect(rings()).toBe(0);
    // Coming back to Home shows it at once.
    act(() => tree.update(<StoryShelf key="again" />));
    expect(rings()).toBe(0);
  } finally {
    mockStill = true;
    act(() => tree?.unmount());
    jest.useRealTimers();
  }
});
