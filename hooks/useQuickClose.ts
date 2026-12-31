import { useCallback, useEffect, useRef, useState } from "react";
import { MOTION } from "../theme/motion";

/**
 * Closes a drawer the moment it is asked to, and tells the screen that opened it
 * once it has slid away. That screen can be a heavy one: drawing it again first
 * held the drawer still under the finger, and one that drops the drawer when it
 * hears about it cut the slide off.
 */
export function useQuickClose(open: boolean, onClose: () => void) {
  const [leaving, setLeaving] = useState(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const tell = useCallback(() => {
    if (!timer.current) return;
    clearTimeout(timer.current);
    timer.current = null;
    onCloseRef.current();
  }, []);
  const close = useCallback(() => {
    if (timer.current) return;
    setLeaving(true);
    timer.current = setTimeout(tell, MOTION.close);
  }, [tell]);

  useEffect(() => {
    if (open) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    setLeaving(false);
  }, [open]);
  // Gone before the slide ended: the opener still has to hear it.
  useEffect(() => tell, [tell]);

  return { shown: open && !leaving, close };
}
