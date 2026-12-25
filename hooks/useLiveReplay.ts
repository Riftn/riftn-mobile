/**
 * The replay of an ended live post, kept current while it processes.
 *
 * A capture takes minutes to land after the broadcast ends (post 10660 took
 * almost seven). Until it does, the card shows "Preparing replay…"; the moment
 * the record reports a ready file the card swaps in the normal player — no
 * refresh, no scroll jump. Mirrors the web app's `src/hooks/use-live-replay.ts`. Already-ended-on-entry and ended-while-watching go
 * through the same path.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { getNFT } from '../services/nft.service';
import { replayInfo, type ReplayInfo } from '../libs/live-replay';
import { createReplayWatcher, type ReplayWatcher } from '../libs/live-replay-watch';

let shared: ReplayWatcher | undefined;

export function liveReplayWatcher(): ReplayWatcher {
  shared ??= createReplayWatcher({
    fetchStream: async tokenId => ((await getNFT(tokenId))?.result as { stream?: unknown } | undefined)?.stream,
    isForeground: () => AppState.currentState === 'active',
    onResume: callback => {
      // Back from the background, or the network came back: check at once.
      const app = AppState.addEventListener('change', state => { if (state === 'active') callback(); });
      let online: boolean | null = null;
      const net = NetInfo.addEventListener(state => {
        const now = !!state.isConnected;
        if (online === false && now) callback();
        online = now;
      });
      return () => { app.remove(); net(); };
    },
  });
  return shared;
}

/** Test seam. */
export function __setLiveReplayWatcher(watcher: ReplayWatcher | undefined) { shared = watcher; }

interface Options {
  tokenId?: string | number | null;
  /** The stream record the card already holds. */
  stream?: unknown;
  /** True once the broadcast is over, whether on entry or in place. */
  ended: boolean;
  /** The dead live ladder, never to be accepted as a replay. */
  liveUrls?: readonly (string | undefined)[];
}

/** Null while the stream is still live (or the card has no post behind it). */
export function useLiveReplay({ tokenId, stream, ended, liveUrls }: Options): ReplayInfo | null {
  const key = tokenId == null || tokenId === '' ? undefined : String(tokenId);
  const watcher = liveReplayWatcher();
  // A card that watched the stream end in place knows when that was, even if
  // the record it holds predates the end (its `updatedAt` may be the start).
  const end = useRef<{ key?: string; sawLive: boolean; at?: number }>({ sawLive: false });
  if (end.current.key !== key) end.current = { key, sawLive: false };
  if (!ended) { end.current.sawLive = true; end.current.at = undefined; }
  else if (end.current.sawLive && end.current.at == null) end.current.at = Date.now();
  const endedAtMs = end.current.at;

  const [latest, setLatest] = useState<{ key?: string; stream?: unknown; expired?: boolean }>({});
  const fresh = latest.key === key ? latest : undefined;
  const liveKey = (liveUrls ?? []).filter(Boolean).join('|');

  const info = useMemo<ReplayInfo | null>(() => {
    if (!ended) return null;
    const opts = { endedAtMs, liveUrls: liveKey ? liveKey.split('|') : [] };
    const own = replayInfo(stream, opts);
    if (own.phase === 'ready' || own.phase === 'none' || own.phase === 'failed') return own;
    const candidate = fresh?.stream ?? (key ? watcher.settled(key) : undefined);
    if (candidate !== undefined) {
      const next = replayInfo(candidate, opts);
      if (next.phase === 'ready' || next.phase === 'none' || next.phase === 'failed') return next;
    }
    if (fresh?.expired) return { phase: 'expired' };
    return own;
  }, [ended, stream, key, fresh, watcher, liveKey, endedAtMs]);

  const watching = ended && !!key && info?.phase === 'pending';
  useEffect(() => {
    if (!watching || !key) return;
    const recorded = Date.parse((stream as { endedAt?: string } | null | undefined)?.endedAt ?? '');
    const bound = endedAtMs ?? (Number.isFinite(recorded) ? recorded : Date.now());
    return watcher.watch(key, (next, { expired }) => {
      setLatest(previous => ({
        key,
        stream: next ?? (previous.key === key ? previous.stream : undefined),
        expired,
      }));
    }, bound);
    // The record is read once to bound the wait; a newer copy of it must not
    // restart the loop (that would reset the backoff on every feed refetch).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watching, key, watcher]);

  return info;
}

/** What a card says for a replay phase, or undefined to keep its own copy. */
export function replayLabel(phase: ReplayInfo['phase'] | undefined, t: (key: string, options?: { defaultValue: string }) => string): string | undefined {
  if (phase === 'pending') return t('live.replayPreparing', { defaultValue: 'Preparing replay…' });
  if (phase === 'none') return t('live.replayNone', { defaultValue: 'No recording available' });
  if (phase === 'failed') return t('live.replayFailed', { defaultValue: 'Recording unavailable' });
  return undefined;
}
