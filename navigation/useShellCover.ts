import { useEffect, useMemo, useRef, useState } from 'react';
import type { RouteBusy } from '../context/RouteBusyContext';

/** The dissolve from a page's shell into the page. */
export const SHELL_REVEAL_MS = 220;
/**
 * Longest the shell stays over a page that is still showing its own main
 * placeholder. Swapping one grey page for another reads as a second load, so
 * the shell stays until the page has its content; only a page stuck loading
 * this long is shown anyway.
 */
export const SHELL_HOLD_CAP_MS = 2500;

/**
 * The shell that was on screen stays over the page it hands to: while the page
 * still shows its own loader (capped), then it dissolves away. Give `busy` to
 * the page through RouteBusyContext and draw a ShellCover while `covered`.
 */
export function useShellCover(hasContent: boolean, { reducedMotion = false, off = false }: { reducedMotion?: boolean; off?: boolean } = {}) {
  const [cover, setCover] = useState<'none' | 'hold' | 'fade' | 'drop'>('none');
  const shellShown = useRef(!hasContent);
  // A page that goes back to its shell (another profile in the same sheet)
  // hands over from it again.
  if (!hasContent) shellShown.current = true;
  const holds = useRef(0);
  const release = useRef<() => void>(() => undefined);
  const busy = useMemo<RouteBusy>(() => ({
    hold() {
      holds.current += 1;
      let held = true;
      return () => {
        if (!held) return;
        held = false;
        holds.current -= 1;
        if (holds.current === 0) release.current();
      };
    },
  }), []);
  useEffect(() => {
    if (!hasContent || !shellShown.current) return;
    shellShown.current = false;
    if (off) return;
    setCover('hold');
    let done = false;
    let frame = 0;
    let timer: ReturnType<typeof setTimeout>;
    const start = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      // Reduced motion, or a page still on its own placeholder: a cut, no
      // dissolve. The page comes into view on the UI thread a frame after the
      // commit that lets it, so the shell goes two frames later: together they
      // left one frame with nothing but the wallpaper.
      if (reducedMotion || holds.current > 0) {
        setCover('drop');
        frame = requestAnimationFrame(() => { frame = requestAnimationFrame(() => setCover('none')); });
        return;
      }
      setCover('fade');
      timer = setTimeout(() => setCover('none'), SHELL_REVEAL_MS + 30);
    };
    // A page often hands over from one loader to the next in the same frame
    // (its skeleton goes, a row under it starts loading). Look again a frame
    // later, so the cover does not leave in the gap between the two.
    const check = () => {
      if (done) return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => { if (holds.current === 0) start(); });
    };
    release.current = check;
    // The page's first frame shows whether it has anything to wait for.
    check();
    timer = setTimeout(start, SHELL_HOLD_CAP_MS);
    return () => {
      done = true;
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      release.current = () => undefined;
      setCover('none');
    };
  }, [hasContent, reducedMotion, off]);
  // The frame that brings the page in already carries the cover. The cover's
  // state is set an effect later, and for that one frame the half-built page
  // showed between the shell and its cover: a flash on every page open.
  const covered = cover !== 'none' || (hasContent && shellShown.current && !off);
  return {
    busy,
    /** Draw the shell. */
    covered,
    /** The page under it stays out of sight (UnderShell's `covered`). */
    hides: covered && cover !== 'drop',
    fading: cover === 'fade',
  };
}
