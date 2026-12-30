/**
 * Moving about in a live on the expo-video player: pause, play and "stand
 * this far behind live". A place asked for while the player is still opening
 * is kept and gone to the moment it can move, the newest one only. Asking a
 * player that was not ready did nothing, so quick presses were lost.
 */
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import type { VideoPlayer } from 'expo-video';
import { IOS_LIVE_OFFSET_SEC, openedAt, type LiveControl, type LiveStart } from '../../libs/liveTimeshift';

/**
 * Going back lands on the picture that stands by itself just before the spot:
 * the exact one would first need everything since then, downloaded and unseen.
 */
const REWIND_TOLERANCE_SEC = 2.5;
/** AVPlayer can say it is ready a moment before it knows where it stands. */
const PLACE_RETRY_MS = 100;
const PLACE_RETRIES = 10;
/** A live with sound and no picture still counts as there after this. */
const PICTURE_WAIT_MS = 4000;

interface Options {
  /** Where to publish the controls. Undefined for anything but a live. */
  ref: React.MutableRefObject<LiveControl | null> | undefined;
  player: VideoPlayer;
  /** Opened from a pause or a rewind. Read once. */
  start?: LiveStart | null;
  /** The first frame of this source is up. */
  pictured: boolean;
  pause: () => void;
  play: () => void;
  /** Load the live again from its edge. */
  reload: () => void;
}

const secondsSince = (at: number) => (Date.now() - at) / 1000;

export function useLiveControl({ ref, player, start, pictured, pause, play, reload }: Options) {
  const picturedRef = useRef(pictured);
  picturedRef.current = pictured;
  const pressRef = useRef({ pause, play, reload });
  pressRef.current = { pause, play, reload };
  /** Where to go once open. */
  const waiting = useRef<LiveStart | null>(ref ? start ?? null : null);

  useEffect(() => {
    if (!ref) return;
    let openedOn = 0;
    let base: number | null = null;
    let retry: ReturnType<typeof setTimeout> | undefined;

    const read = (): number | null => {
      try {
        const offset = player.currentOffsetFromLive;
        return typeof offset === 'number' && Number.isFinite(offset) ? offset : null;
      } catch { return null; }
    };
    const ready = () => {
      try { return player.status === 'readyToPlay'; } catch { return false; }
    };
    const seekBy = (seconds: number, exact: boolean) => {
      try { player.seekTolerance = { toleranceBefore: exact ? 0 : REWIND_TOLERANCE_SEC, toleranceAfter: 0 }; } catch {}
      try { player.seekBy(seconds); } catch {}
    };
    /** iPhone can open a live on an older moment, instead of on live and then again there. */
    const askToOpenThere = () => {
      const to = waiting.current;
      if (Platform.OS !== 'ios' || !to || !to.behind) return;
      try { player.targetOffsetFromLive = to.behind + secondsSince(to.at) + IOS_LIVE_OFFSET_SEC; } catch {}
    };
    const opened = (tries = 0) => {
      clearTimeout(retry);
      const to = waiting.current;
      if (to) {
        const offset = read();
        if (offset == null && tries < PLACE_RETRIES) {
          retry = setTimeout(() => opened(tries + 1), PLACE_RETRY_MS);
          return;
        }
        waiting.current = null;
        const behind = to.behind && to.behind + secondsSince(to.at);
        const place = offset == null ? { base, by: Platform.OS === 'ios' ? 0 : -behind }
          : Platform.OS === 'ios' ? openedAt(offset, behind) : { base: offset, by: -behind };
        base = place.base;
        if (Math.abs(place.by) > 0.5) seekBy(place.by, !behind);
      }
      openedOn ||= Date.now();
    };

    const subscriptions = [
      player.addListener('statusChange', ({ status }) => { if (status === 'readyToPlay') opened(); }),
      player.addListener('sourceChange', askToOpenThere),
    ];
    askToOpenThere();
    // A shared player that is already loaded sends no readyToPlay.
    if (ready()) opened();

    ref.current = {
      offset: () => (waiting.current ? null : read()),
      base: () => base,
      settled: () => !!openedOn && !waiting.current && ready() &&
        (picturedRef.current || Date.now() - openedOn > PICTURE_WAIT_MS),
      paused: () => {
        try { return !player.playing; } catch { return true; }
      },
      pause: () => pressRef.current.pause(),
      play: () => pressRef.current.play(),
      goTo: (behind, liveOffset, by) => {
        if (!openedOn) {
          waiting.current = { paused: false, behind, at: Date.now() };
          askToOpenThere();
          return;
        }
        const offset = read();
        seekBy(offset == null || liveOffset == null ? by : offset - liveOffset - behind, !behind);
      },
      reopen: () => {
        // Moving a player that has run dry only makes it wait again.
        if (!openedOn || ready()) return false;
        waiting.current = null;
        pressRef.current.reload();
        return true;
      },
    };
    return () => {
      clearTimeout(retry);
      subscriptions.forEach(subscription => subscription.remove());
      ref.current = null;
    };
  }, [ref, player]);
}
