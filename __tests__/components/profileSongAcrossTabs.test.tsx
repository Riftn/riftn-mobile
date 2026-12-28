import React, { Activity } from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import ProfileSongRow, { ProfileSongProvider } from '../../components/Profile/ProfileSongRow';

const mockPlayers: any[] = [];
jest.mock('dehub-jsx/jsx-runtime', () => require('react/jsx-runtime'));
jest.mock('react-native', () => {
  class Value { interpolate() { return 0; } }
  const anim = () => ({ start() {}, stop() {} });
  return {
    View: 'View', Text: 'Text', TouchableOpacity: 'TouchableOpacity',
    AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
    Animated: { View: 'AnimatedView', Value, loop: anim, sequence: anim, timing: anim },
    Easing: { inOut: () => 0, quad: 0 },
  };
});
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('@react-navigation/native', () => ({ NavigationContext: require('react').createContext(undefined) }));
jest.mock('expo-audio', () => ({
  createAudioPlayer: () => {
    const player = { currentTime: 0, volume: 1, play: jest.fn(), pause: jest.fn(), release: jest.fn(), seekTo: jest.fn(), addListener: () => ({ remove() {} }) };
    mockPlayers.push(player);
    return player;
  },
}));
jest.mock('../../components/ui/MediaActionIcon', () => 'Icon');
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ isLight: false }) }));
jest.mock('../../components/page/PageKit', () => ({ useKitColors: () => ({}) }));
jest.mock('../../libs/jsx/tone', () => ({ KeepDark: require('react').createContext(false) }));
jest.mock('../../libs/audio-post-playback', () => ({ getAudioPostPlaybackState: () => ({ isPlaying: false }), pauseAudioPost: jest.fn() }));
jest.mock('../../libs/visualActivity', () => ({ ProfileSongVisibleContext: require('react').createContext(true) }));
jest.mock('../../libs/videoMutedState', () => ({ getCachedMuted: () => false }));
jest.mock('../../libs/storage', () => ({ storage: { getString: () => undefined, set() {}, delete() {} } }));

const customs = { profileSong: JSON.stringify({ u: 'https://songs.example/a.mp3', t: 'Song', s: 0, e: 30, p: 0 }) };

function Page({ tab }: { tab: string }) {
  return (
    <ProfileSongProvider customs={customs}>
      {['home', 'videos'].map((key) => (
        <Activity key={key} mode={key === tab ? 'visible' : 'hidden'}><ProfileSongRow customs={customs} /></Activity>
      ))}
    </ProfileSongProvider>
  );
}

const rows = (tree: ReactTestRenderer) => tree.root.findAll((node) => (node.type as unknown) === 'TouchableOpacity');

it('keeps the song playing when the visitor changes profile tab', () => {
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<Page tab="home" />); });
  expect(mockPlayers).toHaveLength(1);
  act(() => rows(tree)[0].props.onPress());
  expect(mockPlayers[0].play).toHaveBeenCalledTimes(1);

  act(() => tree.update(<Page tab="videos" />));
  expect(mockPlayers).toHaveLength(1);
  expect(mockPlayers[0].pause).not.toHaveBeenCalled();
  expect(rows(tree)[1].props.accessibilityState).toEqual({ selected: true });

  act(() => rows(tree)[1].props.onPress());
  expect(mockPlayers[0].pause).toHaveBeenCalled();
  expect(rows(tree)[1].props.accessibilityState).toEqual({ selected: false });

  act(() => tree.unmount());
  expect(mockPlayers[0].release).toHaveBeenCalledTimes(1);
});
