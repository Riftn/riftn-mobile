import { createVideoPlayer, type VideoPlayer } from 'expo-video';
import { musicPlayback } from '../lib/musicPlayback';
import { clearResumePoint, saveResumePoint } from '../lib/resume';
import type { PlayerParams } from '../navigation/types';

jest.mock('expo-video', () => ({ createVideoPlayer: jest.fn() }));
jest.mock('../lib/resume', () => ({ clearResumePoint: jest.fn(), saveResumePoint: jest.fn() }));

const song: PlayerParams = {
  kind: 'video', musicPost: true, audioOnly: true, sources: ['song'],
  title: 'Mix', tokenId: 7, poster: 'cover',
};

function mockPlayer() {
  const events = new Map<string, Function>();
  const player = {
    currentTime: 42, duration: 300, play: jest.fn(), pause: jest.fn(), release: jest.fn(),
    addListener(name: string, handler: Function) {
      events.set(name, handler);
      return { remove: () => events.delete(name) };
    },
  };
  jest.mocked(createVideoPlayer).mockReturnValueOnce(player as unknown as VideoPlayer);
  return { player, events };
}

afterEach(() => {
  musicPlayback.stop();
  jest.clearAllMocks();
});

it('minimizes on exit and restores the same player without starting playback again', () => {
  const { player, events } = mockPlayer();
  const notify = jest.fn();
  const unsubscribe = musicPlayback.subscribe(notify);
  const full = musicPlayback.open(song);
  full.minimize({ ...song, isLiked: true });
  expect(musicPlayback.snapshot()).toBeNull();
  full.close();
  const mini = musicPlayback.snapshot()!;
  expect(mini.params).toMatchObject({ poster: 'cover', isLiked: true });
  expect(player.release).not.toHaveBeenCalled();
  player.currentTime = 83;
  const restored = musicPlayback.open(mini.params);
  expect(restored.restored).toBe(true);
  expect(restored.player.currentTime).toBe(83);
  expect(player.play).toHaveBeenCalledTimes(1);
  expect(createVideoPlayer).toHaveBeenCalledTimes(1);
  expect(events.size).toBe(0);
  expect(notify).toHaveBeenCalledTimes(2);
  unsubscribe();
  restored.close();
  expect(player.release).toHaveBeenCalledTimes(1);
  expect(musicPlayback.snapshot()).toBeNull();
});

it('saves progress and releases the previous player when switching to radio', () => {
  const first = mockPlayer();
  const full = musicPlayback.open(song);
  full.minimize(song);
  full.close();
  const second = mockPlayer();
  const station: PlayerParams = { ...song, kind: 'channel', stationId: 'fm', tokenId: undefined };
  const radio = musicPlayback.open(station);
  expect(first.player.release).toHaveBeenCalledTimes(1);
  expect(saveResumePoint).toHaveBeenCalledWith(expect.objectContaining({ position: 42 }));
  radio.minimize(station);
  radio.close();
  musicPlayback.stop();
  expect(second.player.release).toHaveBeenCalledTimes(1);
  expect(saveResumePoint).toHaveBeenCalledTimes(1);
});

it.each(['playToEnd', 'statusChange'])('dismisses the thumbnail on %s', (event) => {
  const { player, events } = mockPlayer();
  const full = musicPlayback.open(song);
  full.minimize(song);
  full.close();
  events.get(event)!({ status: 'error' });
  expect(musicPlayback.snapshot()).toBeNull();
  expect(events.size).toBe(0);
  expect(player.release).toHaveBeenCalledTimes(1);
  if (event === 'playToEnd') expect(clearResumePoint).toHaveBeenCalledWith(7);
});

it.each(['Player', 'Shorts', 'Moments'])('keeps music through browsing and stops on new %s media', (name) => {
  const { player } = mockPlayer();
  const full = musicPlayback.open(song);
  full.minimize(song);
  full.close();
  musicPlayback.onRouteChange({ name: 'Browse' });
  musicPlayback.onRouteChange({ name: 'Creator' });
  musicPlayback.onRouteChange({ name: 'Player', params: song });
  expect(player.release).not.toHaveBeenCalled();
  musicPlayback.onRouteChange({ name, params: { sources: ['new'] } });
  expect(musicPlayback.snapshot()).toBeNull();
  expect(player.release).toHaveBeenCalledTimes(1);
});

it('pauses a covered player unless it was deliberately minimized', () => {
  const { player } = mockPlayer();
  const full = musicPlayback.open(song);
  musicPlayback.pauseOnBlur(full.player);
  expect(player.pause).toHaveBeenCalledTimes(1);
  full.minimize(song);
  musicPlayback.pauseOnBlur(full.player);
  expect(player.pause).toHaveBeenCalledTimes(1);
  full.close();
  expect(musicPlayback.snapshot()?.player).toBe(player);
});

it('cancels a pending minimize when another player opens during the fade', () => {
  const first = mockPlayer();
  const full = musicPlayback.open(song);
  full.minimize(song);
  musicPlayback.onRouteChange({ name: 'Browse' });
  const second = mockPlayer();
  const next = musicPlayback.open({ ...song, tokenId: 8 });
  expect(first.player.pause.mock.invocationCallOrder[0]).toBeLessThan(second.player.play.mock.invocationCallOrder[0]);
  full.close();
  expect(first.player.release).toHaveBeenCalledTimes(1);
  expect(musicPlayback.snapshot()).toBeNull();
  next.close();
});
