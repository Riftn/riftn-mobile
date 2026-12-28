const mockFiles = new Map<string, string>();
const mockStatus: { current: ((status: Record<string, unknown>) => void) | null } = { current: null };
const mockPlayer = {
  play: jest.fn(), pause: jest.fn(), remove: jest.fn(), seekTo: jest.fn(async () => {}), loop: false, volume: 1,
  addListener: jest.fn((_: string, fn: (status: Record<string, unknown>) => void) => { mockStatus.current = fn; return { remove: jest.fn() }; }),
};
const mockSystem = jest.fn(() => true);
const mockMode = jest.fn(() => 'normal');
const mockVibrate = jest.fn();
jest.mock('../../modules/call-screen', () => ({
  setSystemRingtone: () => mockSystem(), systemRingtoneSupported: () => true, ringerMode: () => mockMode(),
}));
jest.mock('expo-audio', () => ({ createAudioPlayer: jest.fn(() => mockPlayer) }));
jest.mock('expo-notifications', () => ({ getPresentedNotificationsAsync: jest.fn(async () => []) }));
jest.mock('react-native', () => ({ Vibration: { vibrate: () => mockVibrate(), cancel: jest.fn() } }));
jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/', documentDirectory: 'file:///docs/', EncodingType: { Base64: 'base64' },
  getInfoAsync: jest.fn(async (uri: string) => ({ exists: mockFiles.has(uri) })),
  writeAsStringAsync: jest.fn(async (uri: string, text: string) => { mockFiles.set(uri, text); }),
  copyAsync: jest.fn(async ({ to }: { to: string }) => { mockFiles.set(to, 'copy'); }),
  downloadAsync: jest.fn(async () => ({ status: 404 })),
  deleteAsync: jest.fn(async (uri: string) => { mockFiles.delete(uri); }),
}));

import { createAudioPlayer } from 'expo-audio';
import { startCallRingtone, stopCallRingtone } from '../../libs/call-ringtone';
import { keepSound, loopRing, savedRing } from '../../libs/ring-player';
import { readRingtone, ringsLikePhone, saveRingtone, shownPick, type OwnRingtone } from '../../libs/ringtone-choice';

const own: OwnRingtone = { id: 'a', title: 'Mix', start: 52, length: 20, fadeIn: true, vibrate: false, file: 'ringtone-a.mp3', url: 'https://x/song.mp3' };
const settle = async () => { for (let i = 0; i < 12; i++) await Promise.resolve(); };

describe('picked ringtones', () => {
  beforeEach(() => { jest.clearAllMocks(); mockFiles.clear(); mockMode.mockReturnValue('normal'); });
  afterEach(() => stopCallRingtone());

  it('starts on the phone ringtone and leaves the ring to the phone', async () => {
    expect(shownPick(readRingtone())).toBe('phone');
    startCallRingtone('one', false);
    await settle();
    expect(mockSystem).toHaveBeenCalled();
    expect(createAudioPlayer).not.toHaveBeenCalled();
  });

  it('plays the picked ringtone itself, so the phone does not ring as well', async () => {
    await saveRingtone({ pick: 'aurora' });
    expect(ringsLikePhone()).toBe(false);
    startCallRingtone('two', false);
    await settle();
    expect(mockSystem).not.toHaveBeenCalled();
    expect(createAudioPlayer).toHaveBeenCalledWith({ uri: 'file:///cache/ringtone-aurora-v1.wav' }, expect.anything());
    expect(mockPlayer.loop).toBe(true);
    expect(mockPlayer.play).toHaveBeenCalled();
    stopCallRingtone();
    expect(mockPlayer.remove).toHaveBeenCalled();
  });

  it('respects a silent or vibrating phone', async () => {
    await saveRingtone({ pick: 'aurora' });
    mockMode.mockReturnValue('silent');
    startCallRingtone('three', false);
    await settle();
    expect(mockVibrate).not.toHaveBeenCalled();
    stopCallRingtone();
    mockMode.mockReturnValue('vibrate');
    startCallRingtone('four', false);
    await settle();
    expect(mockVibrate).toHaveBeenCalledTimes(1);
    expect(createAudioPlayer).not.toHaveBeenCalled();
  });

  it('rings your own part, without buzzing when that is off', async () => {
    mockFiles.set('file:///docs/ringtone-a.mp3', 'x');
    await saveRingtone({ pick: 'own', own });
    startCallRingtone('five', false);
    await settle();
    expect(mockVibrate).not.toHaveBeenCalled();
    expect(createAudioPlayer).toHaveBeenCalledWith({ uri: 'file:///docs/ringtone-a.mp3' }, expect.anything());
    expect(mockPlayer.seekTo).toHaveBeenCalledWith(52);
    mockPlayer.seekTo.mockClear();
    mockStatus.current!({ isLoaded: true, playing: true, currentTime: 60 });
    expect(mockPlayer.seekTo).not.toHaveBeenCalled();
    mockStatus.current!({ isLoaded: true, playing: true, currentTime: 72.1 });
    expect(mockPlayer.seekTo).toHaveBeenCalledWith(52);
  });

  it('falls back to the link, then to nothing', async () => {
    expect(await savedRing({ pick: 'own', own })).toMatchObject({ uri: 'https://x/song.mp3', start: 52, length: 20 });
    expect(await savedRing({ pick: 'own', own: { ...own, url: undefined } })).toBeNull();
    await expect(keepSound('b', 'https://x/gone.mp3', 'mp3')).rejects.toThrow();
  });

  it('gives up on a ring that never makes a sound', () => {
    jest.useFakeTimers();
    const onFail = jest.fn();
    loopRing({ uri: 'https://x/song.mp3' }, onFail);
    jest.advanceTimersByTime(5100);
    expect(onFail).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });
});
