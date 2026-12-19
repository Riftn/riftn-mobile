import { useCallback, useEffect, useRef, useState } from "react";
import { SEEK_JUMP_SECONDS, seekSideAt } from "../libs/video-hold-gestures";

/**
 * Tap rules for a live picture (and its replay), with no buttons on it:
 * one tap pauses or plays, a double tap on the left or right of the middle
 * band jumps back or forward. Further taps on the same side keep jumping.
 * Taps above or below the band are left to the caller (clear the screen).
 * Mirrors web's src/hooks/use-live-tap-gestures.ts.
 */
export const LIVE_DOUBLE_TAP_MS = 280;

export type LiveTapZone = "band" | "outside";

/** The middle band: the part of the picture a thumb lands on to pause. */
export function liveTapZone(y: number, height: number): LiveTapZone {
  return y >= height * 0.2 && y <= height * 0.78 ? "band" : "outside";
}

export interface LiveSeekFlash { side: -1 | 1; total: number; run: number }

export function useLiveTapGestures(actions: {
  toggle: () => void;
  /** Return false when there is nowhere to jump (at the live edge). */
  jump: (side: -1 | 1) => boolean | void;
  /** A tap outside the band. */
  onOutside?: () => void;
}) {
  const act = useRef(actions);
  act.current = actions;
  const pending = useRef<{ side: -1 | 0 | 1; timer: ReturnType<typeof setTimeout> } | null>(null);
  const run = useRef<{ side: -1 | 1; total: number; at: number } | null>(null);
  const [seekFlash, setSeekFlash] = useState<LiveSeekFlash | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (pending.current) clearTimeout(pending.current.timer);
    if (flashTimer.current) clearTimeout(flashTimer.current);
  }, []);

  const jump = useCallback((side: -1 | 1) => {
    if (act.current.jump(side) === false) return;
    const now = Date.now();
    const current = run.current && run.current.side === side && now - run.current.at < 900 ? run.current : { side, total: 0, at: now };
    current.total += SEEK_JUMP_SECONDS;
    current.at = now;
    run.current = current;
    setSeekFlash({ side, total: current.total, run: now });
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setSeekFlash(null), 800);
  }, []);

  /** Feed it the tap point inside the picture box. */
  const tap = useCallback((x: number, y: number, width: number, height: number) => {
    if (liveTapZone(y, height) === "outside") {
      act.current.onOutside?.();
      return;
    }
    const side = seekSideAt(x, width);
    const now = Date.now();
    // Already jumping on this side: every further tap is one more jump.
    if (side !== 0 && run.current?.side === side && now - run.current.at < 900) {
      jump(side);
      return;
    }
    if (pending.current && pending.current.side === side && side !== 0) {
      clearTimeout(pending.current.timer);
      pending.current = null;
      jump(side);
      return;
    }
    if (pending.current) {
      clearTimeout(pending.current.timer);
      pending.current = null;
    }
    // The middle answers at once; a side waits a moment for a second tap.
    if (side === 0) {
      act.current.toggle();
      return;
    }
    pending.current = {
      side,
      timer: setTimeout(() => {
        pending.current = null;
        act.current.toggle();
      }, LIVE_DOUBLE_TAP_MS),
    };
  }, [jump]);

  return { tap, seekFlash };
}
