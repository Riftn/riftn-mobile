import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import SoundtrackBadge from '../../components/Post/SoundtrackBadge';
import { requestAudioFocus, revokeAudioFocus } from '../../libs/audioFocus';
import { configureForDuckedPlayback } from '../../libs/audioSession';
import { createAudioPlayer } from 'expo-audio';

jest.mock('react-native-svg', () => ({ __esModule: true, default: 'View', Circle: 'View' }));
jest.mock('dehub-jsx/jsx-runtime', () => require('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', ActivityIndicator: 'ActivityIndicator', Platform: { OS: 'android' },
  Easing: { inOut: (e: any) => e, out: (e: any) => e, sin: (t: number) => t, quad: (t: number) => t },
  Animated: {
    View: 'View',
    Value: class { interpolate() { return 1; } setValue() {} stopAnimation() {} },
    timing: () => ({ start: () => {} }),
    sequence: () => ({}),
    loop: () => ({ start: () => {}, stop: () => {} }),
  },
  TouchableOpacity: (props: any) => require('react').createElement('View', { ...props, accessible: true }),
  StyleSheet: { create: (styles: any) => styles, flatten: (styles: any) => styles },
  AppState: { currentState: 'active', addEventListener: () => ({ remove: () => {} }) },
}));

let mockStatus: (status: any) => void;
const mockPlayer = {
  playing: false,
  loop: false,
  pause: jest.fn(() => { mockPlayer.playing = false; }),
  play: jest.fn(),
  remove: jest.fn(),
  replace: jest.fn(),
  addListener: jest.fn((_event, listener) => { mockStatus = listener; return { remove: jest.fn() }; }),
};
jest.mock('expo-audio', () => ({ createAudioPlayer: jest.fn(() => mockPlayer) }));
jest.mock('@react-navigation/native', () => ({ useIsFocused: () => true }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@expo/vector-icons/Ionicons', () => () => null);
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'LinearGradient' }));
jest.mock('../../components/ui/IosGlassPill', () => () => null);
jest.mock('../../libs/audioSession', () => ({ configureForDuckedPlayback: jest.fn(() => Promise.resolve()) }));

const props = { title: 'Song', creator: 'Artist', url: 'https://example.com/song.mp3' };
const press = (view: ReturnType<typeof render>) => fireEvent.press(view.getByRole('button'), { stopPropagation: jest.fn() });

beforeEach(() => { jest.clearAllMocks(); mockPlayer.playing = false; jest.useFakeTimers(); });
afterEach(() => { act(() => revokeAudioFocus()); act(() => jest.runOnlyPendingTimers()); jest.useRealTimers(); });

it('loads on tap and waits for native playback confirmation', async () => {
  const view = render(<SoundtrackBadge {...props} />);
  expect(mockPlayer.replace).not.toHaveBeenCalled();
  await act(async () => press(view));
  expect(createAudioPlayer).toHaveBeenCalledWith({ uri: props.url });
  expect(view.getByLabelText(/^common\.cancel:/)).toBeTruthy();
  act(() => mockStatus({ isLoaded: true, isBuffering: false, playing: true }));
  expect(view.getByLabelText(/^audioPost\.pause:/)).toBeTruthy();
  view.unmount();
});

it('cancels a pending setup when another source takes audio focus', async () => {
  let resolve!: () => void;
  jest.mocked(configureForDuckedPlayback).mockImplementationOnce(() => new Promise<void>(done => { resolve = done; }));
  const view = render(<SoundtrackBadge {...props} />);
  act(() => press(view));
  act(() => requestAudioFocus(() => {}));
  await act(async () => resolve());
  expect(mockPlayer.play).not.toHaveBeenCalled();
  expect(view.getByLabelText(/^audioPost\.play:/)).toBeTruthy();
  view.unmount();
});

it('stops offscreen and never auto-resumes on return', async () => {
  const view = render(<SoundtrackBadge {...props} />);
  await act(async () => press(view));
  view.rerender(<SoundtrackBadge {...props} isVisible={false} />);
  expect(view.getByLabelText(/^audioPost\.play:/)).toBeTruthy();
  view.rerender(<SoundtrackBadge {...props} isVisible />);
  expect(mockPlayer.play).toHaveBeenCalledTimes(1);
  view.unmount();
});

it('offers retry when loading never completes', async () => {
  const view = render(<SoundtrackBadge {...props} />);
  await act(async () => press(view));
  act(() => jest.advanceTimersByTime(15000));
  expect(view.getByLabelText(/^common\.retry:/)).toBeTruthy();
  await act(async () => press(view));
  expect(mockPlayer.replace).toHaveBeenCalledTimes(1);
  view.unmount();
});

it('keeps the native soundtrack playing through a second surface and back', async () => {
  const view = render(<><SoundtrackBadge {...props} /><React.Fragment /></>);
  await act(async () => press(view));
  mockPlayer.playing = true;
  act(() => mockStatus({ isLoaded: true, isBuffering: false, playing: true }));
  mockPlayer.pause.mockClear();
  view.rerender(<><SoundtrackBadge {...props} /><SoundtrackBadge {...props} /></>);
  expect(mockPlayer.pause).not.toHaveBeenCalled();
  expect(createAudioPlayer).toHaveBeenCalledTimes(1);
  view.rerender(<><SoundtrackBadge {...props} /><React.Fragment /></>);
  expect(mockPlayer.pause).not.toHaveBeenCalled();
  expect(view.getByLabelText(/^audioPost\.pause:/)).toBeTruthy();
  view.unmount();
});

it.each([
  [true, '#F0F0F4', '#0b0b0f', '#41414B'],
  [false, '#202026', '#fff', '#D0D0D8'],
] as const)('keeps the photo overlay readable with light mode %s', async (isLight, surface, ink, secondary) => {
  const view = render(<SoundtrackBadge {...props} variant="overlay" isLight={isLight} />);
  expect(view.getByTestId('photo-live-bars')).toBeTruthy();
  await act(async () => press(view));
  act(() => mockStatus({ isLoaded: true, isBuffering: false, playing: true }));
  expect(view.getByTestId('photo-live-bars')).toBeTruthy();
  const panel = view.UNSAFE_getAllByProps({ className: 'dark-surface' })[0];
  expect(panel.props.style).toContainEqual(expect.objectContaining({ backgroundColor: surface }));
  expect(view.getByText('Song').props.style).toContainEqual({ color: ink });
  expect(view.getByText('Artist').props.style).toContainEqual({ color: secondary });
  expect(view.getByRole('adjustable')).toBeTruthy();
  act(() => { jest.advanceTimersByTime(3000); });
  expect(view.queryByRole('adjustable')).toBeNull();
  expect(view.getByTestId('photo-live-bars')).toBeTruthy();
  view.unmount();
});

it("runs its clock over the post's part of the song, not the whole song", async () => {
  Object.assign(mockPlayer, { duration: 108, currentTime: 40, seekTo: jest.fn(() => Promise.resolve()) });
  const view = render(<SoundtrackBadge {...props} url="https://example.com/song.mp3#t=33&end=48" variant="overlay" />);
  await act(async () => press(view));
  act(() => mockStatus({ isLoaded: true, isBuffering: false, playing: true, currentTime: 40 }));
  act(() => { jest.advanceTimersByTime(300); });
  expect(view.getByText('0:07')).toBeTruthy();
  expect(view.getByText('0:15')).toBeTruthy();
  expect(view.queryByText('1:48')).toBeNull();
  const bar = view.getByLabelText('spotify.seek');
  act(() => bar.props.onAccessibilityAction({ nativeEvent: { actionName: 'increment' } }));
  expect((mockPlayer as any).seekTo).toHaveBeenLastCalledWith(45);
  view.unmount();
});
