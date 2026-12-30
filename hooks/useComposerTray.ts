import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Keyboard, Platform, type LayoutChangeEvent } from "react-native";
import { MOTION } from "../theme/motion";
import type { TrayLift } from "./useKeyboardRide";

/** Android says "did show" as the keys set off: give them this long to land. */
const KEYS_RISE_MS = Platform.OS === "android" ? 320 : 0;
/** No keys by now (a real keyboard is plugged in): go down without them. */
const NO_KEYS_MS = 700;

type Phase = "shut" | "open" | "leaving";

/**
 * The drawer under a chat's message box, in the place the keyboard has.
 *
 * It used to be part of the box's own layout. Tapping the box then closed the
 * drawer at once: the box fell to the bottom of the screen and sat behind the
 * rising keys until its own lift caught up. The drawer hangs below the box
 * instead, and `lift` holds the box up while it is out. Going from the drawer
 * to the keys, it stays until the keys have covered it, so the box only moves
 * by the difference between the two.
 */
export function useComposerTray(lift: TrayLift) {
  const [phase, setPhase] = useState<Phase>("shut");
  const at = useRef<Phase>("shut");
  const height = useRef(0);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const keys = useRef<{ remove: () => void } | null>(null);

  const go = useCallback((next: Phase) => { at.current = next; setPhase(next); }, []);

  const calm = useCallback(() => {
    timers.current.forEach(clearTimeout);
    timers.current = [];
    keys.current?.remove();
    keys.current = null;
  }, []);

  const goDown = useCallback(() => {
    calm();
    lift.lower();
    timers.current.push(setTimeout(() => go("shut"), MOTION.close + 40));
  }, [calm, go, lift]);

  const close = useCallback(() => {
    if (at.current === "shut") return;
    go("leaving");
    goDown();
  }, [go, goDown]);

  /** The message box took focus: the keys are on their way. */
  const closeForKeys = useCallback(() => {
    if (at.current === "shut") return;
    calm();
    go("leaving");
    keys.current = Keyboard.addListener("keyboardDidShow", () => {
      calm();
      timers.current.push(setTimeout(goDown, KEYS_RISE_MS));
    });
    timers.current.push(setTimeout(goDown, NO_KEYS_MS));
  }, [calm, go, goDown]);

  const show = useCallback(() => {
    calm();
    // Still on its way down: it has its size already and won't be laid out again.
    if (at.current === "leaving") {
      lift.raise(height.current);
      Keyboard.dismiss();
    }
    go("open");
  }, [calm, go, lift]);

  // The keys go only once the drawer is there to take over from them.
  const onLayout = useCallback((e: LayoutChangeEvent) => {
    height.current = e.nativeEvent.layout.height;
    if (at.current !== "open") return;
    lift.raise(height.current);
    Keyboard.dismiss();
  }, [lift]);

  // The box went away with the drawer out (picking messages): nothing holds the lines up.
  useEffect(() => () => { calm(); lift.lower(); }, [calm, lift]);

  return useMemo(
    () => ({ open: phase === "open", drawn: phase !== "shut", show, close, closeForKeys, onLayout }),
    [close, closeForKeys, onLayout, phase, show],
  );
}
