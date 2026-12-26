import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import LiveViewerScreen from '../../screens/LiveViewerScreen';

let mockParams: { streamId?: string; tokenId?: number; poster?: string };
jest.mock('expo-image', () => ({
  Image: ({ source }: { source: { uri: string } }) => {
    const { View } = require('react-native');
    return <View testID="live-cover" source={source} />;
  },
}));
jest.mock('../../components/LiveViewer/LiveBufferRing', () => () => null);
const mockGetNFT = jest.fn();
jest.mock('../../services/nft.service', () => ({ getNFT: (...args: unknown[]) => mockGetNFT(...args) }));
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', Pressable: 'Pressable', StatusBar: 'StatusBar',
  ActivityIndicator: 'ActivityIndicator', Platform: { OS: 'android' }, StyleSheet: { flatten: (style: unknown) => style, create: (styles: unknown) => styles },
}));
jest.mock('@react-navigation/native', () => ({ useRoute: () => ({ params: mockParams }), useFocusEffect: () => {}, useNavigation: () => ({ setParams: jest.fn() }) }));
jest.mock('../../context/ThemeContext', () => ({
  useAppTheme: () => ({ isLight: true }),
  DarkRoomProvider: ({ children }: { children: React.ReactNode }) => children,
}));
jest.mock('react-native-reanimated', () => {
  const { View } = require('react-native');
  const slide = { duration: () => ({}) };
  return { __esModule: true, default: { View }, SlideInDown: slide, SlideInUp: slide };
});
jest.mock('../../modules/system-bars', () => ({ setNavigationBarDarkIcons: jest.fn() }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('../../components/VideoPlayer/LiveStreamPlayer', () => {
  const React = require('react');
  const { Pressable, Text } = require('react-native');
  return function Player({ streamId }: { streamId?: string }) {
    const [ended, setEnded] = React.useState(false);
    return <Pressable onPress={() => setEnded(true)}><Text>{ended ? 'Ended' : `Live ${streamId ?? ''}`.trim()}</Text></Pressable>;
  };
});

it('keeps the same stream state but resets it when navigation opens another stream', () => {
  mockParams = { streamId: 'first' };
  const screen = render(<LiveViewerScreen />);
  fireEvent.press(screen.getByText(/^Live/));
  screen.rerender(<LiveViewerScreen />);
  expect(screen.getByText('Ended')).toBeTruthy();

  mockParams = { streamId: 'second' };
  screen.rerender(<LiveViewerScreen />);
  expect(screen.getByText(/^Live/)).toBeTruthy();
  expect(screen.queryByText('Ended')).toBeNull();
});

it('opens the stream behind a post when a notification only knows the post', async () => {
  mockGetNFT.mockResolvedValue({ result: { tokenId: 6988, stream: { _id: '6ae1295ac8079cd2f39287a7' } } });
  mockParams = { tokenId: 6988, poster: 'https://example.com/room.jpg' };
  const screen = render(<LiveViewerScreen />);
  expect(screen.getByTestId('live-cover').props.source.uri).toBe(mockParams.poster);
  expect(screen.queryByText(/^Live/)).toBeNull();
  expect(mockGetNFT).toHaveBeenCalledWith(6988);
  expect(await screen.findByText('Live 6ae1295ac8079cd2f39287a7')).toBeTruthy();
  expect(screen.queryByTestId('live-cover')).toBeNull();
});
