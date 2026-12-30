/**
 * Watching a live behind its edge: paused, rewound along the timeline, or
 * left behind by a slow connection. The server keeps the last few minutes of
 * every broadcast, so the player can carry on from where it stopped instead
 * of throwing the viewer forward. Same rules as the web player.
 */

/** How far back the timeline reaches, in seconds. */
export const TIMESHIFT_WINDOW_SEC = 180;

/** Further back than this and the viewer is "behind": the LIVE tag turns white. */
export const BEHIND_LIVE_SEC = 3;

/**
 * A live that stopped to load comes back about this far behind the clock, on
 * finished segments instead of the newest parts. That is live: going closer
 * only stops it again.
 */
export const SETTLED_LIVE_OFFSET_SEC = 6;
/** Readings wander this much around it. */
const SETTLED_SLACK_SEC = 2;

/** Let go this close to the right end (0..1) and it means live, not a second ago. */
export const LIVE_END_RATIO = 0.97;

export interface TimeshiftSnap {
  /** Seconds behind live, 0 at the live edge. */
  behind: number;
  /** 0 (oldest kept) to 1 (live). */
  ratio: number;
  /** Seconds the timeline spans right now (shorter early in a broadcast). */
  windowSec: number;
  paused: boolean;
  /** The viewer has picked this spot and its picture is still on the way. */
  loading?: boolean;
}

/** What the live player can do and say, for the tag and the timeline. */
export interface LiveTimeshift {
  snapshot: () => TimeshiftSnap | null;
  /** Told when the viewer's place changes in a way worth drawing now. */
  subscribe: (listener: () => void) => () => void;
  /** A finger is on the timeline: get ready for the jump. */
  prepare: () => void;
  /** 0 (oldest kept) to 1 (live). */
  seek: (ratio: number) => void;
  /** Seconds back (or forward) from where the viewer is, or is headed. False with nowhere to go. */
  jump: (seconds: number) => boolean;
  goLive: () => void;
  togglePlay: () => void;
  /** The viewer has left: stop every timer. */
  dispose: () => void;
}

/** What the expo-video player behind a live answers to. */
export interface LiveControl {
  /** Seconds between the picture and the phone's clock, null when it can't tell. */
  offset: () => number | null;
  /** The offset that stands for live, when the player opened on an older moment. */
  base: () => number | null;
  /** A picture is up, and it is not opening or moving. */
  settled: () => boolean;
  paused: () => boolean;
  pause: () => void;
  play: () => void;
  /** Stand this far behind live. Kept for later while the player is still opening. */
  goTo: (behind: number, base: number | null, by: number) => void;
  /** Stopped to load: open again at live. False when it is not stopped, and can just move. */
  reopen: () => boolean;
}

/** Where a live opens: `behind` seconds back at the moment `at`. */
export interface LiveStart { paused: boolean; behind: number; at: number }

export function snapFor(behind: number, paused: boolean, windowSec = TIMESHIFT_WINDOW_SEC): TimeshiftSnap {
  const b = Math.min(windowSec, Math.max(0, behind));
  return { behind: b, ratio: 1 - b / windowSec, windowSec, paused };
}

export function behindForRatio(ratio: number, windowSec = TIMESHIFT_WINDOW_SEC): number {
  return Math.max(0, (1 - Math.min(1, Math.max(0, ratio))) * windowSec);
}

/** How far back a broadcast that has run for `seconds` can be watched. */
export function windowForAge(seconds: number | null | undefined): number {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return TIMESHIFT_WINDOW_SEC;
  return Math.min(TIMESHIFT_WINDOW_SEC, Math.max(10, seconds));
}

export const isBehindLive = (snap: Pick<TimeshiftSnap, 'behind'> | null | undefined) =>
  !!snap && snap.behind > BEHIND_LIVE_SEC;

/** "−0:42", "−2:05": how far back, as the tag shows it. */
export function formatBehind(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  return `−${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/**
 * Seconds behind live from the player's own reading. A player's normal
 * distance from the edge (a few seconds of HLS latency) is not "behind":
 * the smallest offset seen while watching live is taken as that baseline.
 */
export function behindFromOffset(offset: number, baseline: number | null): number {
  return Math.max(0, offset - Math.max(0, Math.min(baseline ?? offset, offset)));
}

/** An iPhone player at live sits about this far behind the clock. */
export const IOS_LIVE_OFFSET_SEC = 3;
/** Further than this and it is standing on an older moment, not at live. */
const LIVE_OFFSET_MAX_SEC = 8;

/**
 * An iPhone player was asked to open `behind` seconds back and has opened,
 * `offset` behind the clock: at that spot, at live, or at a spot asked for
 * before. Where live is on that clock, and how far it still has to move.
 */
export function openedAt(offset: number, behind: number): { base: number; by: number } {
  const base = offset <= LIVE_OFFSET_MAX_SEC ? offset : IOS_LIVE_OFFSET_SEC;
  const by = offset - base - behind;
  return { base, by: Math.abs(by) < 3 ? 0 : by };
}

/** Presses closer together than this are one trip to the last of them. */
const PRESS_GAP_MS = 250;
/** A place that never loads stops being shown as loading. */
const AIM_LASTS_MS = 15_000;
/** The player answers a move this long after it is sent at the soonest. */
const ANSWER_MS = 200;
/** Moves land on the nearest picture that stands by itself, a little early. */
const LANDED_WITHIN_SEC = 5;
/** A player that has played this long since the move is where it could get to. */
const GAVE_UP_MS = 4000;

export interface TimeshiftPlayer {
  /** There is a live on air to move through. */
  live: () => boolean;
  control: () => LiveControl | null;
  /** WebRTC carries the picture: it keeps nothing to go back to. */
  onWebRtc: () => boolean;
  /** How much of this broadcast can be watched back. */
  windowSec: () => number;
  /** Swap WebRTC for the HLS player, standing this far back. Off WebRTC from here on. */
  toHls: (paused: boolean, behind: number) => void;
  /** Moved or paused while WebRTC was on its way back: stay on HLS. */
  stayOnHls: () => void;
  /** Back at live on HLS: bring WebRTC back if this viewer came from it. */
  backToWebRtc: () => void;
  prepare: () => void;
}

/**
 * Every way of moving through a live (drag, tap, double tap, the LIVE tag)
 * comes through here. The place the viewer picked is shown at once and stays
 * shown while its picture loads, and pressing again changes the destination
 * instead of adding a second trip. Same rules as the web player.
 */
export function createLiveTimeshift(player: TimeshiftPlayer): LiveTimeshift {
  const st = { active: false, pausedAt: null as number | null, estimate: 0, base: null as number | null };
  let aim: { behind: number; at: number; live: boolean; sentAt: number | null } | null = null;
  let movedAt = 0;
  /** Play or pause was pressed while the HLS player was not there yet. */
  let playDue = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let watch: ReturnType<typeof setInterval> | undefined;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach(listener => listener());
  const since = (at: number) => (Date.now() - at) / 1000;
  const headed = () => (!aim || aim.live ? 0 : aim.behind + since(aim.at));

  /** Where the picture on screen is, null when the player can't say. */
  const reading = (): number | null => {
    const control = player.onWebRtc() ? null : player.control();
    const offset = control?.offset() ?? null;
    if (!control || offset == null) return null;
    // The player's normal distance from the edge is not "behind".
    if (st.base == null) st.base = control.base();
    if (!st.active && !aim) st.base = st.base == null ? offset : Math.min(st.base, offset);
    if (!st.active && offset <= SETTLED_LIVE_OFFSET_SEC + SETTLED_SLACK_SEC) return 0;
    return behindFromOffset(offset, st.base);
  };

  const snapshot = (): TimeshiftSnap | null => {
    if (!player.live()) return null;
    const paused = st.pausedAt != null;
    const windowSec = player.windowSec();
    if (aim && since(aim.at) * 1000 > AIM_LASTS_MS) land();
    if (aim) return { ...snapFor(headed(), paused, windowSec), loading: true };
    const behind = reading();
    if (behind != null) {
      if (st.active && !paused && behind < 1) { st.active = false; st.estimate = 0; }
      return snapFor(behind, paused, windowSec);
    }
    // No reading from the player (WebRTC, or a playlist without clock
    // times): count it ourselves from the pause and the moves.
    return snapFor(st.estimate + (paused ? since(st.pausedAt!) : 0), paused, windowSec);
  };

  const stopWatching = () => {
    clearInterval(watch);
    watch = undefined;
  };
  const land = () => {
    aim = null;
    if (!playDue) stopWatching();
    notify();
  };

  /** Send the player to the place last picked. */
  const travel = () => {
    if (!aim) return;
    const behind = headed();
    if (player.onWebRtc()) {
      if (!aim.live) toHls(behind);
      aim.sentAt = movedAt = Date.now();
      return;
    }
    const control = player.control();
    // The HLS player is not on screen yet: the watch below tries again.
    if (!control) return;
    const from = reading() ?? st.estimate;
    st.estimate = behind;
    if (!aim.live) control.goTo(behind, st.base, from - behind);
    else if (!control.reopen()) control.goTo(0, Math.max(st.base ?? 0, SETTLED_LIVE_OFFSET_SEC), from);
    aim.sentAt = movedAt = Date.now();
  };

  const toHls = (behind: number) => {
    // Its distance from the edge is its own, not the last player's.
    st.base = null;
    player.toHls(st.pausedAt != null, behind);
  };

  /** Is the picture the viewer asked for on screen? */
  const look = () => {
    if (!player.live()) { playDue = false; return land(); }
    if (playDue) setPlaying();
    if (!aim) { if (!playDue) stopWatching(); return; }
    if (since(aim.at) * 1000 > AIM_LASTS_MS) return land();
    if (aim.sentAt == null) { if (!timer) travel(); return; }
    const waited = Date.now() - aim.sentAt;
    if (waited < ANSWER_MS) return;
    if (player.onWebRtc()) { if (aim.live) land(); return; }
    if (!player.control()?.settled()) return;
    const at = reading();
    if (at != null && Math.abs(at - headed()) > LANDED_WITHIN_SEC && waited < GAVE_UP_MS) return;
    land();
  };
  const keepLooking = () => { watch ??= setInterval(look, 100); };

  /** Make the player do what the viewer last pressed, now or once it is there. */
  const setPlaying = () => {
    const control = player.onWebRtc() ? null : player.control();
    playDue = !control && !player.onWebRtc();
    if (playDue) return keepLooking();
    if (st.pausedAt == null) control?.play();
    else control?.pause();
  };

  const moveTo = (behind: number, live = false) => {
    aim = { behind, at: Date.now(), live, sentAt: null };
    clearTimeout(timer);
    timer = undefined;
    const wait = PRESS_GAP_MS - (Date.now() - movedAt);
    if (wait > 0) timer = setTimeout(() => { timer = undefined; travel(); }, wait);
    else travel();
    keepLooking();
    notify();
  };

  const seekTo = (behind: number) => {
    st.active = true;
    if (st.pausedAt != null) st.pausedAt = Date.now();
    if (!player.onWebRtc()) player.stayOnHls();
    moveTo(behind);
  };

  const goLive = () => {
    const away = snapshot()?.behind ?? 0;
    const wasPaused = st.pausedAt != null;
    st.active = false;
    st.pausedAt = null;
    if (player.onWebRtc()) return land();
    if (away > 0.5) moveTo(0, true);
    st.estimate = 0;
    if (wasPaused || away > 0.5) setPlaying();
    player.backToWebRtc();
    notify();
  };

  return {
    snapshot,
    subscribe: listener => {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    prepare: player.prepare,
    seek: ratio => seekTo(behindForRatio(ratio, player.windowSec())),
    jump: seconds => {
      const snap = snapshot();
      if (!snap || (seconds > 0 && snap.behind <= 0)) return false;
      const behind = Math.min(snap.windowSec, snap.behind - seconds);
      if (behind <= 0) goLive();
      else seekTo(behind);
      return true;
    },
    goLive,
    togglePlay: () => {
      const now = Date.now();
      if (st.pausedAt == null) {
        st.estimate = snapshot()?.behind ?? 0;
        st.pausedAt = now;
        st.active = true;
        if (player.onWebRtc()) toHls(st.estimate);
        else {
          player.stayOnHls();
          setPlaying();
        }
      } else {
        st.estimate += since(st.pausedAt);
        st.pausedAt = null;
        setPlaying();
      }
      notify();
    },
    dispose: () => {
      clearTimeout(timer);
      stopWatching();
    },
  };
}

type SnapListener = (snap: TimeshiftSnap | null) => void;

function startPoll(player: LiveTimeshift) {
  const listeners = new Set<SnapListener>();
  let current = player.snapshot();
  const read = () => {
    const next = player.snapshot();
    if (current === next) return;
    if (current && next && current.paused === next.paused && !current.loading === !next.loading &&
      Math.round(current.windowSec) === Math.round(next.windowSec) &&
      Math.round(current.behind) === Math.round(next.behind)) return;
    current = next;
    listeners.forEach(notify => notify(next));
  };
  const timer = setInterval(read, 500);
  const stop = player.subscribe(read);
  return { listeners, stop: () => { clearInterval(timer); stop(); }, read: () => current };
}

const polls = new WeakMap<LiveTimeshift, ReturnType<typeof startPoll>>();

/** One clock per player, owned by whichever controls are still mounted. */
export function subscribeTimeshift(player: LiveTimeshift, listener: SnapListener) {
  let poll = polls.get(player);
  if (!poll) {
    poll = startPoll(player);
    polls.set(player, poll);
  }
  poll.listeners.add(listener);
  listener(poll.read());
  return () => {
    if (poll.listeners.delete(listener) && !poll.listeners.size) {
      poll.stop();
      polls.delete(player);
    }
  };
}
