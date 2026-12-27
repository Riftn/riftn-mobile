import React from 'react';
import { act, render } from '@testing-library/react-native';
import { ScrollerRoom } from '../../components/Shorts/ScrollerLive';
import { FeedPlaybackActiveContext, visualActivity } from '../../libs/visualActivity';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView', FlatList: 'FlatList', ActivityIndicator: 'ActivityIndicator',
  Animated: { FlatList: 'FlatList', View: 'View' }, BackHandler: {}, Platform: { OS: 'android' }, AppState: { addEventListener: jest.fn() },
  StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s },
}));
jest.mock('react-native-gesture-handler', () => ({ GestureDetector: 'GestureDetector' }));
jest.mock('react-native-reanimated', () => ({ __esModule: true, default: {}, Easing: { bezier: jest.fn() }, FadeIn: {}, FadeInDown: {} }));
jest.mock('@react-navigation/native', () => ({ useFocusEffect: jest.fn(), useNavigation: jest.fn() }));
jest.mock('@tanstack/react-query', () => ({ useQuery: jest.fn() }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../context/PagerGestureContext', () => ({ useHorizontalScrollGuard: jest.fn() }));
jest.mock('../../context/ThemeContext', () => ({ DarkRoomProvider: ({ children }: any) => children }));
jest.mock('../../context/AuthContext', () => ({ useAuthActions: jest.fn(), useUser: jest.fn() }));
jest.mock('../../hooks/useHomePostFilter', () => ({ useHomePostFilter: jest.fn() }));
jest.mock('../../hooks/useLiveStreams', () => ({ liveStreamRows: jest.fn(), liveStreamsQuery: {} }));
jest.mock('../../libs/blocked-authors', () => ({ isAuthorBlocked: jest.fn(), useBlockedAuthorsVersion: jest.fn() }));
jest.mock('../../libs/live-swipe-rooms', () => ({ swipeRooms: jest.fn() }));
jest.mock('../../libs/live-ingest', () => ({ liveThumbnailFor: jest.fn() }));
jest.mock('../../libs/misc', () => ({ buildCdnPath: jest.fn(), getAvatarUrl: jest.fn(), getBadgeUrlFor: jest.fn() }));
jest.mock('../../navigation/tabBarLayout', () => ({ TAB_BAR_PILL_HEIGHT: 50 }));
jest.mock('../../components/common/Avatar', () => 'Avatar');
jest.mock('../../components/common/LiveRipple', () => 'LiveRipple');
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../components/Home/LiveRailTile', () => ({ __esModule: true, default: 'LiveRailTile', LIVE_TILE_GAP: 8 }));
jest.mock('../../components/LiveViewer/LiveLoadingPoster', () => 'LiveLoadingPoster');

const mockLeft = jest.fn();
// The room keeps its options, tip and share sheets in its own state, as the real player does.
jest.mock('../../components/VideoPlayer/LiveStreamPlayer', () => ({
  __esModule: true,
  default: function MockRoom() {
    const { useEffect, useState } = require('react');
    const [sheet, setSheet] = useState(false);
    useEffect(() => mockLeft, []);
    return require('react').createElement('View', { testID: sheet ? 'sheet-open' : 'room', onPress: () => setSheet(true) });
  },
}));

const room = { streamId: 's1' };
const show = (active = true, route = true) => (
  <FeedPlaybackActiveContext.Provider value={route}>
    <ScrollerRoom room={room} active={active} height={800} onClose={jest.fn()} />
  </FeedPlaybackActiveContext.Provider>
);
let release = () => {};
const settle = () => act(() => { jest.advanceTimersByTime(1000); });

beforeEach(() => {
  jest.useFakeTimers();
  mockLeft.mockClear();
  visualActivity.setForeground(true);
  visualActivity.setFocused(true);
  visualActivity.setCall(false, false);
  visualActivity.setStoryViewerOpen(false);
  jest.advanceTimersByTime(250);
});
afterEach(() => { release(); release = () => {}; jest.clearAllTimers(); jest.useRealTimers(); });

it('keeps the live room and the sheet it opened when Android moves focus to that sheet', () => {
  const view = render(show());
  settle();
  act(() => view.getByTestId('room').props.onPress());
  act(() => visualActivity.setFocused(false));
  settle();
  expect(view.getByTestId('sheet-open')).toBeTruthy();
  act(() => visualActivity.setFocused(true));
  settle();
  expect(view.getByTestId('sheet-open')).toBeTruthy();
  expect(mockLeft).not.toHaveBeenCalled();
});

it.each<[string, () => void]>([
  ['the app goes to the background', () => visualActivity.setForeground(false)],
  ['a call starts', () => visualActivity.setCall(true, false)],
  ['a story opens over it', () => visualActivity.setStoryViewerOpen(true)],
  ['this phone goes live', () => { release = visualActivity.holdLivePublisher(); }],
])('still closes the room when %s', (_name, change) => {
  const view = render(show());
  settle();
  act(change);
  expect(view.queryByTestId('room')).toBeNull();
});

it('still closes the room when it is swiped away or another page covers it', () => {
  const view = render(show());
  settle();
  view.rerender(show(false));
  expect(view.queryByTestId('room')).toBeNull();
  view.rerender(show());
  settle();
  expect(view.getByTestId('room')).toBeTruthy();
  view.rerender(show(true, false));
  expect(view.queryByTestId('room')).toBeNull();
});
