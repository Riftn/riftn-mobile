import type { VideoPlayer, VideoSource } from 'expo-video';
import { replaceVideoSource } from './video-source';

type Player = Pick<VideoPlayer, 'pause' | 'replaceAsync'> & Partial<Pick<VideoPlayer, 'replace'>>;

// Feed, room and mini can hold the same native player. A publisher disconnect
// invalidates its child playlists even if the room stays open. Pausing playback
// alone leaves ExoPlayer loading them. Serialize the clear with any pending retry.
const suspended = new WeakSet<Player>();
const restoring = new WeakMap<Player, Promise<void>>();

export function setLiveSourceSuspended(player: Player, source: VideoSource, paused: boolean) {
  if (paused === suspended.has(player)) return;
  if (paused) {
    suspended.add(player);
    restoring.delete(player);
    try { player.pause(); } catch { /* The last holder may have closed. */ }
    void replaceVideoSource(player, null).catch(() => {});
    return;
  }

  suspended.delete(player);
  // The master URL is stable. Reading it again obtains a fresh media session.
  const ready = replaceVideoSource(player, source, { immediate: true });
  restoring.set(player, ready);
  const done = () => { if (restoring.get(player) === ready) restoring.delete(player); };
  void ready.then(done, done);
}

export function pendingLiveSource(player: Player) {
  return restoring.get(player);
}
