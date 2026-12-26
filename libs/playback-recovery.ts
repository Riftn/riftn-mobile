export type PlaybackPhase = 'idle' | 'loading' | 'playing' | 'retrying' | 'failed' | 'blocked';
type Options = {
  allowed: () => boolean;
  play: (reload: boolean, stillAllowed: () => boolean) => void | Promise<void>;
  pause: () => void;
  changed: (phase: PlaybackPhase) => void;
  report: (event: string, detail: Record<string, unknown>) => void;
  timeoutMs?: number;
  rebufferTimeoutMs?: number;
  /**
   * The device is offline right now. A stall or error then waits for the
   * network (spinner, no "unavailable" screen, no retry spent) and `online()`
   * picks it up again where it stopped.
   */
  offline?: () => boolean;
  /**
   * Reloads allowed before giving up. One is right for a clip: a second
   * failure means the file is not coming. A live runs for hours, so it gets a
   * few, and `resetRetriesOnProgress` hands it a fresh budget once the picture
   * moves again, so a hiccup at minute forty is treated like one at minute one.
   */
  maxRetries?: number;
  resetRetriesOnProgress?: boolean;
  /**
   * Wait before reload number `n` (1-based). A live on a phone that loses
   * signal for a few seconds errors again at once on every reload, so with no
   * wait the whole budget went in a second and the viewer got "Playback
   * unavailable" until they closed and reopened the live. Spaced out, the same
   * budget covers a dropout of a minute or more.
   */
  retryDelayMs?: (n: number) => number;
};

/** Playing this long after a reload counts as healthy again (see resetRetriesOnProgress). */
const HEALTHY_AFTER_RELOAD_MS = 15_000;

/** One reload per play intent. Leaving, pausing or changing source invalidates it. */
export function createPlaybackRecovery(options: Options) {
  let phase: PlaybackPhase = 'idle';
  let wanted = false;
  let generation = 0;
  let retries = 0;
  let startedAt = 0;
  let replacing = false;
  let lastReloadAt = 0;
  let interruptedAt: number | undefined;
  let hadProgress = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  /** A reload waiting out its retryDelayMs. */
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  const clearRetry = () => { clearTimeout(retryTimer); retryTimer = undefined; };
  /** A failure arrived while offline: waiting for the network, not failed. */
  let waitingForNetwork = false;
  const clear = () => { clearTimeout(timer); timer = undefined; };
  const allowed = () => wanted && options.allowed();
  const change = (next: PlaybackPhase) => {
    if (phase === next) return;
    phase = next;
    options.changed(next);
  };
  const report = (event: string, reason?: string) => options.report(event, {
    reason, retries, elapsedMs: Date.now() - startedAt,
    ...(interruptedAt == null ? {} : { interruptionMs: Date.now() - interruptedAt, hadProgress }),
  });
  const stop = () => {
    wanted = false;
    waitingForNetwork = false;
    generation++;
    replacing = false;
    clear();
    clearRetry();
    change('idle');
  };
  const arm = (timeout = options.timeoutMs) => {
    if (timer || retryTimer || waitingForNetwork || !allowed()) return;
    timer = setTimeout(() => {
      timer = undefined;
      fail('timeout');
    }, timeout ?? 10_000);
  };
  const attempt = (reload: boolean) => {
    const ticket = ++generation;
    replacing = reload;
    const current = () => ticket === generation && allowed();
    arm();
    try {
      Promise.resolve(options.play(reload, current)).then(() => {
        if (ticket === generation) replacing = false;
      }, error => {
        if (!current()) return;
        replacing = false;
        // Browser autoplay policy requires a tap, not another network request.
        if (error?.name === 'NotAllowedError') {
          clear();
          wanted = false;
          change('blocked');
          return;
        }
        fail(error?.name || 'play-rejected');
      });
    } catch {
      replacing = false;
      fail('play-threw');
    }
  };
  const fail = (reason = 'source-error') => {
    if (!allowed()) { if (wanted) stop(); return; }
    // replace/load can emit the old item's error again while detaching it.
    if (replacing && reason !== 'timeout') return;
    // A reload is already waiting its turn; this is the same outage.
    if (retryTimer) return;
    clear();
    interruptedAt ??= Date.now();
    if (options.offline?.()) {
      // Keep what is on screen and the spinner; the network coming back
      // (online()) carries on from here.
      waitingForNetwork = true;
      replacing = false;
      change('loading');
      return;
    }
    if (retries < (options.maxRetries ?? 1)) {
      retries++;
      lastReloadAt = Date.now();
      // An endless live retry reports its first few, not every one.
      if (retries <= 10) report('retry', reason);
      change('retrying');
      const delay = Math.max(0, options.retryDelayMs?.(retries) ?? 0);
      if (!delay) attempt(true);
      else {
        const ticket = generation;
        retryTimer = setTimeout(() => {
          retryTimer = undefined;
          if (ticket !== generation || !allowed()) return;
          if (options.offline?.()) {
            waitingForNetwork = true;
            replacing = false;
            change('loading');
            return;
          }
          attempt(true);
        }, delay);
      }
    } else {
      report('failed', reason);
      wanted = false;
      generation++;
      replacing = false;
      change('failed');
      options.pause();
    }
  };
  const watch = () => {
    if (wanted || !options.allowed()) return;
    wanted = true;
    retries = 0;
    startedAt = Date.now();
    interruptedAt = undefined;
    hadProgress = false;
    change('loading');
    arm();
  };
  return {
    start() {
      if (!options.allowed()) return;
      const fresh = !wanted;
      const reload = phase === 'failed';
      watch();
      // Readiness may repeat the original play intent, but must not start a
      // second replacement or reset the retry budget.
      if (!retryTimer && !waitingForNetwork && (fresh || !replacing)) attempt(reload);
    },
    watch,
    stop,
    fail,
    /** The network is back: a play that was waiting on it carries on. */
    online() {
      if (!waitingForNetwork) return false;
      waitingForNetwork = false;
      if (!allowed()) return false;
      clearRetry();
      retries = 0;
      change('retrying');
      attempt(true);
      return true;
    },
    get waitingForNetwork() { return waitingForNetwork; },
    waiting() {
      if (!allowed()) return;
      const resuming = phase === 'playing';
      if (resuming) change('loading');
      arm(resuming ? options.rebufferTimeoutMs : undefined);
    },
    progress() {
      if (!allowed()) return;
      clear();
      clearRetry();
      waitingForNetwork = false;
      if (interruptedAt != null) report('recovered');
      interruptedAt = undefined;
      hadProgress = true;
      // Only once it has run a while: a source that plays a moment and stops
      // again should run out of reloads, not loop through them forever.
      if (retries && options.resetRetriesOnProgress && Date.now() - lastReloadAt >= HEALTHY_AFTER_RELOAD_MS) {
        retries = 0;
      }
      change('playing');
    },
    get phase() { return phase; },
    get wanted() { return wanted; },
    get replacing() { return replacing; },
  };
}

/** Never include query strings, signed URLs, or arbitrary error messages. */
export function playbackSourceIdentity(source: string): string {
  return source.replace(/[?#].*$/, '').replace(/\/\/[^/@]+@/, '//').slice(0, 240);
}

/**
 * The part of a player's error that says what went wrong, with nothing from
 * the address it was playing: Apple's own code when there is one, otherwise
 * the first words.
 */
export function playerErrorCode(message: string | null | undefined): string | undefined {
  if (!message) return undefined;
  const text = message.replace(/\S*(?::\/\/|\?)\S*/g, '');
  const code = text.match(/\berror (-?\d{3,6})\b/i)?.[1];
  if (code) return code;
  return text.replace(/\s+/g, ' ').trim().slice(0, 80) || undefined;
}
