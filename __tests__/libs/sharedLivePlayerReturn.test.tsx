import React, { act } from 'react';
import { create } from 'react-test-renderer';

const mockMade: { url: unknown; released: boolean }[] = [];
jest.mock('react-native', () => ({ Platform: { OS: 'android' }, AppState: { addEventListener: () => ({ remove: () => {} }) } }));
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('expo-video', () => ({
  createVideoPlayer: (url: unknown) => {
    const player = { url, released: false, addListener: () => ({ remove: () => {} }), pause: () => {}, release() { this.released = true; } };
    mockMade.push(player);
    return player;
  },
}));
jest.mock('../../libs/pictureInPicture', () => ({ releaseAfterPictureInPicture: (_player: unknown, done: () => void) => done() }));
jest.mock('../../libs/videoAudioMixing', () => ({ shareAudioWhenSilent: () => {} }));
jest.mock('../../libs/perfTrace', () => ({ perfMark: () => {} }));
jest.mock('../../libs/liveWatchMeter', () => ({ measureLiveWatch: () => () => {} }));
jest.mock('../../libs/live-source', () => ({ setLiveSourceSuspended: () => {} }));
jest.mock('../../libs/liveStallSignal', () => ({ noteLiveStall: () => {} }));
jest.mock('../../libs/visualActivity', () => ({ visualActivity: { isPublishingLive: () => false, subscribe: () => () => {} } }));

import { useSharedLivePlayer } from '../../libs/sharedLivePlayer';

const URL = 'https://live.example/stream.m3u8';
let shown: any = null;
let slow = true;
function Card() {
  shown = useSharedLivePlayer(URL);
  // The page takes so long to draw that the player nobody holds yet is let go.
  if (slow) { slow = false; jest.advanceTimersByTime(60_000); }
  return null;
}

it('never leaves a card with a player that was let go before it was shown', async () => {
  jest.useFakeTimers();
  let root: any;
  await act(async () => { root = create(<Card />); });
  expect(mockMade).toHaveLength(2);
  expect(mockMade[0].released).toBe(true);
  expect(shown).toBe(mockMade[1]);
  expect(shown.released).toBe(false);
  await act(async () => { jest.advanceTimersByTime(60_000); });
  expect(shown.released).toBe(false);
  await act(async () => { root.unmount(); });
  await act(async () => { jest.advanceTimersByTime(60_000); });
  expect(mockMade[1].released).toBe(true);
  jest.useRealTimers();
});
