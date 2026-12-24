import { AppState } from 'react-native';
import { createVideoPlayer, type VideoPlayer } from 'expo-video';
import type { PlayerParams } from '../navigation/types';
import { clearResumePoint, saveResumePoint } from './resume';

type Session = { player: VideoPlayer; params: PlayerParams };

// The route owns the player until it unmounts. Only a deliberate minimize
// transfers it to Browse, and only the thumbnail passes those same params back.
let mini: Session | null = null;
// A new route can start before the outgoing screen finishes its fade.
let pending: Session | null = null;
let unsubscribe: (() => void) | undefined;
const listeners = new Set<() => void>();

function update(next: Session | null) {
  unsubscribe?.();
  unsubscribe = undefined;
  mini = next;
  listeners.forEach((notify) => notify());
}

function stop() {
  if (pending) {
    pending.player.pause();
    pending = null; // The outgoing route still owns release.
  }
  if (!mini) return;
  const { player, params } = mini;
  update(null);
  if (params.kind !== 'channel' && Number.isFinite(player.currentTime)) {
    saveResumePoint({
      id: params.tokenId,
      params,
      position: player.currentTime,
      duration: player.duration || params.durationSeconds || 0,
    });
  }
  player.release();
}

function minimize(session: Session) {
  stop();
  update(session);
  const { player, params } = session;
  const end = player.addListener('playToEnd', () => {
    if (mini !== session) return;
    update(null);
    clearResumePoint(params.tokenId);
    player.release();
  });
  const status = player.addListener('statusChange', (event) => {
    if (mini === session && event.status === 'error') stop();
  });
  // A detached Expo player has no VideoView to pause it on Android Home.
  const app = AppState.addEventListener('change', (state) => {
    if (state === 'background' && mini === session) stop();
  });
  unsubscribe = () => {
    app.remove();
    end.remove();
    status.remove();
  };
  if (player.status === 'error') stop();
}

function open(params: PlayerParams) {
  const restored = mini?.params === params ? mini.player : null;
  if (restored) update(null);
  else stop();
  const player = restored ?? createVideoPlayer(params.sources[0]);
  if (!restored) {
    player.timeUpdateEventInterval = 1;
    player.play();
  }
  return {
    player,
    restored: !!restored,
    minimize(next: PlayerParams) { pending = { player, params: next }; },
    close() {
      if (pending?.player === player) {
        const session = pending;
        pending = null;
        minimize(session);
      } else player.release();
    },
  };
}

export const musicPlayback = {
  subscribe(notify: () => void) {
    listeners.add(notify);
    return () => { listeners.delete(notify); };
  },
  snapshot: () => mini,
  onRouteChange(route: { name: string; params?: object }) {
    if (route.name === 'Browse' || route.name === 'Creator') return;
    if (route.name === 'Player' && mini && route.params === mini.params) return;
    stop();
  },
  pauseOnBlur(player: VideoPlayer) {
    if (pending?.player !== player) player.pause();
  },
  open,
  stop,
};
