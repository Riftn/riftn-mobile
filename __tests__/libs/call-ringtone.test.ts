const mockSystemRing = jest.fn();
jest.mock('../../modules/call-screen', () => ({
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
jest.mock('react-native', () => ({ Vibration: { vibrate: (...a: unknown[]) => mockVibrate(...a), cancel: () => mockCancel() } }));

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
