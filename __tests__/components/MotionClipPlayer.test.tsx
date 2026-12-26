import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import MotionClipPlayer from '../../components/Assistant/MotionClipPlayer';
import { FEED_BUFFER_OPTIONS } from '../../libs/videoBuffering';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView',
  StyleSheet: { create: (styles: unknown) => styles, flatten: (styles: unknown) => styles },
  Animated: { View: 'View', Value: class { interpolate() { return 150; } setValue() {} } },
}));

const mockPlayers = new Set<any>();
jest.mock('expo-video', () => ({
  VideoView: (props: object) => require('react').createElement('Video', props),
  useVideoPlayer: (_source: string, setup: (player: any) => void) => {
    const React = require('react');
    const [player] = React.useState(() => {
      const instance = { muted: false, playing: false, currentTime: 0, play: jest.fn(), pause: jest.fn(), addListener: jest.fn(() => ({ remove: jest.fn() })) };
      setup(instance);
      return instance;
    });
    React.useEffect(() => { mockPlayers.add(player); return () => { mockPlayers.delete(player); }; }, [player]);
    return player;
  },
}));
jest.mock('../../components/common/SmartImage', () => ({ __esModule: true, default: () => null }));
jest.mock('../../components/page/PageKit', () => ({ useKitColors: () => ({ isMinimal: false, hairline: '#333', chipBg: '#222', activeBg: '#fff', activeInk: '#000' }) }));
jest.mock('@react-native-community/slider', () => require('react-native').View);
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

it('allocates the capped original only for comparison and releases players on close', () => {
  const clip = { url: 'https://media.test/original.mp4', variants: [{ url: 'https://media.test/result.mp4' }] } as any;
  const screen = render(<MotionClipPlayer clip={clip} width={300} />);
  expect(mockPlayers.size).toBe(1);
  fireEvent.press(screen.getByText('motionLibrary.compare'));
  expect(mockPlayers.size).toBe(2);
  for (const player of mockPlayers) expect(player.bufferOptions).toEqual(FEED_BUFFER_OPTIONS);
  fireEvent.press(screen.getByText('motionLibrary.compare'));
  expect(mockPlayers.size).toBe(1);
  screen.unmount();
  expect(mockPlayers.size).toBe(0);
});

it('keeps the poster up, without video buttons, until the clip has a picture of its own', () => {
  const clip = { url: 'https://media.test/original.mp4', poster: 'https://media.test/poster.jpg', variants: [] } as any;
  const screen = render(<MotionClipPlayer clip={clip} width={300} />);
  const video = () => screen.UNSAFE_getByType('Video' as any);
  expect(video().props.nativeControls).toBe(false);
  act(() => video().props.onFirstFrameRender());
  expect(video().props.nativeControls).toBe(true);
});
