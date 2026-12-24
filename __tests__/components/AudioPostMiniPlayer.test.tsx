import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import AudioPostMiniPlayer from '../../components/Home/AudioPostMiniPlayer';
import { setAudioPostVolume, stopAudioPost, toggleAudioPost } from '../../libs/audio-post-playback';
import { setVolume } from '../../libs/video-preferences';

jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', TouchableOpacity: 'TouchableOpacity', Platform: { OS: 'ios' },
  StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s },
}));
jest.mock('react-native-reanimated', () => ({
  Easing: {}, useSharedValue: () => ({ value: 0 }), withTiming: (n: number) => n,
}));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({}) }));
jest.mock('../../context/StageContext', () => ({ useStages: () => ({}) }));
jest.mock('../../theme/skins', () => ({}));
jest.mock('../../components/ui/Icon', () => 'Icon');
jest.mock('../../libs/audioHueState', () => ({ getCachedHue: () => 0 }));
jest.mock('../../libs/storage', () => ({ storage: { getString: jest.fn(), set: jest.fn() } }));
jest.mock('../../components/Home/AudioPostPlayer', () => ({
  ScrubSurface: 'View', SeekBar: 'View', useSeekSurface: jest.fn(), fmtDuration: () => '0:00',
}));
jest.mock('../../components/Home/AudioNowPlayingSheet', () => 'NowPlayingSheet');
jest.mock('../../libs/audio-post-playback', () => ({
  useAudioPostPlayback: () => ({ tokenId: '42', track: { title: 'Song' }, isPlaying: true }),
  setAudioPostVolume: jest.fn(), toggleAudioPost: jest.fn(), stopAudioPost: jest.fn(),
}));

it('mutes and restores the level without the source card, pause or close', () => {
  setVolume(0.35);
  const screen = render(<AudioPostMiniPlayer />);
  fireEvent.press(screen.getByLabelText('common.mute'));
  expect(setAudioPostVolume).toHaveBeenLastCalledWith(0);
  fireEvent.press(screen.getByLabelText('common.unmute'));
  expect(setAudioPostVolume).toHaveBeenLastCalledWith(0.35);
  expect(toggleAudioPost).not.toHaveBeenCalled();
  expect(stopAudioPost).not.toHaveBeenCalled();
  fireEvent.press(screen.getByLabelText('audioPost.pause'));
  expect(toggleAudioPost).toHaveBeenCalledTimes(1);
  fireEvent.press(screen.getByLabelText('audioPost.stopAndClose'));
  expect(stopAudioPost).toHaveBeenCalledTimes(1);
});

it('restores an audible level when the volume slider was at zero', () => {
  setVolume(0);
  const screen = render(<AudioPostMiniPlayer />);
  fireEvent.press(screen.getByLabelText('common.unmute'));
  expect(setAudioPostVolume).toHaveBeenLastCalledWith(0.8);
});

it('opens the full player from a tap on the song, and closes it again', () => {
  const screen = render(<AudioPostMiniPlayer />);
  const sheet = () => screen.UNSAFE_getByType('NowPlayingSheet' as any).props;
  expect(sheet().visible).toBe(false);
  fireEvent.press(screen.getByLabelText('stages.nowPlaying: Song'));
  expect(sheet().visible).toBe(true);
  act(() => sheet().onClose());
  expect(sheet().visible).toBe(false);
});
