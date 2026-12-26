const mockSystemRing = jest.fn();
jest.mock('../../modules/call-screen', () => ({
  ringerMode: () => 'normal',
  setSystemRingtone: (...args: unknown[]) => mockSystemRing(...args),
}));
const mockPlayer = { play: jest.fn(), pause: jest.fn(), seekTo: jest.fn(), loop: false, volume: 0 };
const mockVibrate = jest.fn();
const mockCancel = jest.fn();
jest.mock('../../libs/call-ringback', () => ({ ringbackUri: jest.fn(async () => 'file:///ring.wav') }));
jest.mock('expo-audio', () => ({ createAudioPlayer: jest.fn(() => mockPlayer) }));
jest.mock('expo-notifications', () => ({
  getPresentedNotificationsAsync: jest.fn(() => Promise.resolve([])),
  dismissNotificationAsync: jest.fn(() => Promise.resolve()),
}));
jest.mock('react-native', () => ({ Platform: { OS: 'ios' }, Vibration: { vibrate: (...a: unknown[]) => mockVibrate(...a), cancel: () => mockCancel() } }));

const mockLoop = jest.fn((..._args: unknown[]) => jest.fn());
jest.mock('../../libs/ring-player', () => ({
  savedRing: async ({ pick }: { pick: string }) => ({ uri: pick }),
  loopRing: (...args: unknown[]) => mockLoop(...args),
}));

import * as Notifications from 'expo-notifications';
import { createAudioPlayer } from 'expo-audio';
import { ringbackUri } from '../../libs/call-ringback';
import { startCallRingtone, stopCallRingtone } from '../../libs/call-ringtone';

describe('incoming call ring', () => {
  it('leaves sound and vibration to the phone even when the phone stays silent', async () => {
    mockSystemRing.mockReturnValue(true);
    try {
      startCallRingtone('one', true);
      startCallRingtone('one', true);
      await Promise.resolve();
      expect(mockSystemRing.mock.calls).toEqual([['one', true, true]]);
      expect(mockVibrate).not.toHaveBeenCalled();
      expect(createAudioPlayer).not.toHaveBeenCalled();
      stopCallRingtone();
      stopCallRingtone();
      expect(mockSystemRing).toHaveBeenLastCalledWith('one', true, false);
      expect(mockSystemRing).toHaveBeenCalledTimes(2);
    } finally {
      stopCallRingtone();
      mockSystemRing.mockReturnValue(false);
    }
  });

  it('does not play a late tone after the call stops', async () => {
    startCallRingtone('old', false);
    stopCallRingtone();
    await Promise.resolve();
    expect(mockPlayer.play).not.toHaveBeenCalled();
  });

  it('keeps the existing ring on older builds without native support', async () => {
    startCallRingtone('old', false);
    expect(ringbackUri).toHaveBeenCalledWith('ringing');
    await Promise.resolve();
    expect(createAudioPlayer).toHaveBeenCalledWith({ uri: 'file:///ring.wav' });
    expect(mockPlayer.loop).toBe(true);
    expect(mockPlayer.play).toHaveBeenCalledTimes(1);
    expect(mockVibrate).toHaveBeenCalledWith(expect.any(Array), true);

    // A second start while ringing does not restart it.
    startCallRingtone('old', false);
    expect(mockPlayer.play).toHaveBeenCalledTimes(1);

    stopCallRingtone();
    expect(mockPlayer.pause).toHaveBeenCalled();
    expect(mockCancel).toHaveBeenCalled();
  });
});

describe('incoming call ordering', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockSystemRing.mockReturnValue(true);
  });

  function coldStart(platform: 'ios' | 'android') {
    let finish!: (text: string) => void;
    const pending = new Promise<string>(resolve => { finish = resolve; });
    let ring!: typeof import('../../libs/call-ringtone');
    jest.isolateModules(() => {
      require('react-native').Platform.OS = platform;
      require('@react-native-async-storage/async-storage').default.getItem.mockReturnValueOnce(pending);
      ring = require('../../libs/call-ringtone');
    });
    return { ...ring, finish };
  }

  it('keeps an incoming iOS call on CallKit when a custom choice arrives late', async () => {
    const ring = coldStart('ios');
    ring.startCallRingtone('pushed', true);
    ring.finish('{"pick":"aurora"}');
    await new Promise(resolve => setImmediate(resolve));
    expect(mockSystemRing.mock.calls).toEqual([['pushed', true, true]]);
    expect(mockLoop).not.toHaveBeenCalled();
    expect(mockVibrate).not.toHaveBeenCalled();
    ring.stopCallRingtone();
    ring.stopCallRingtone();
    expect(mockSystemRing.mock.calls).toEqual([['pushed', true, true], ['pushed', true, false]]);

    ring.startCallRingtone('next', false);
    await new Promise(resolve => setImmediate(resolve));
    expect(mockLoop).toHaveBeenCalledWith({ uri: 'aurora' }, expect.any(Function));
    expect(mockSystemRing).toHaveBeenCalledTimes(2);
    ring.stopCallRingtone();
  });

  it.each(['ios', 'android'] as const)('does not restart a stopped %s call after storage resolves', async platform => {
    const ring = coldStart(platform);
    ring.startCallRingtone('first', false);
    ring.stopCallRingtone();
    ring.finish('{"pick":"aurora"}');
    await new Promise(resolve => setImmediate(resolve));
    expect(mockSystemRing.mock.calls).toEqual(platform === 'ios'
      ? [['first', false, true], ['first', false, false]] : []);
    expect(mockLoop).not.toHaveBeenCalled();
    expect(mockVibrate).not.toHaveBeenCalled();
  });

  it('honours a saved custom tone when the first call beats the storage read', async () => {
    const ring = coldStart('android');
    ring.startCallRingtone('first', false);
    ring.finish('{"pick":"aurora"}');
    await new Promise(resolve => setImmediate(resolve));
    expect(mockSystemRing).not.toHaveBeenCalledWith('first', false, true);
    expect(mockLoop).toHaveBeenCalledWith({ uri: 'aurora' }, expect.any(Function));
    ring.stopCallRingtone();
  });

  it('only starts the replacement if the first call ends while loading', async () => {
    const ring = coldStart('android');
    ring.startCallRingtone('first', false);
    ring.stopCallRingtone();
    ring.startCallRingtone('next', true);
    ring.finish('{"pick":"phone"}');
    await new Promise(resolve => setImmediate(resolve));
    expect(mockSystemRing.mock.calls).toEqual([['next', true, true]]);
    ring.stopCallRingtone();
    expect(mockSystemRing).toHaveBeenLastCalledWith('next', true, false);
  });

  it('falls back once if storage stalls and never starts a late second tone', async () => {
    jest.useFakeTimers();
    try {
      const ring = coldStart('android');
      ring.startCallRingtone('one', false);
      await jest.advanceTimersByTimeAsync(200);
      expect(mockSystemRing).toHaveBeenCalledWith('one', false, true);
      ring.finish('{"pick":"aurora"}');
      await jest.advanceTimersByTimeAsync(0);
      expect(mockLoop).not.toHaveBeenCalled();
      expect(mockSystemRing).toHaveBeenCalledTimes(1);
      ring.stopCallRingtone();
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not clear the replacement notification when the earlier lookup finishes', async () => {
    let finish!: (rows: unknown[]) => void;
    (Notifications.getPresentedNotificationsAsync as jest.Mock).mockReturnValueOnce(
      new Promise(resolve => { finish = resolve; }),
    );
    startCallRingtone('first', false);
    stopCallRingtone();
    startCallRingtone('next', true);
    finish(['first', 'next'].map(sessionId => ({
      request: { identifier: sessionId, content: { data: { type: 'incoming_call', sessionId } } },
    })));
    await Promise.resolve();
    expect(Notifications.dismissNotificationAsync).toHaveBeenCalledWith('first');
    expect(Notifications.dismissNotificationAsync).not.toHaveBeenCalledWith('next');
    stopCallRingtone();
  });
});
