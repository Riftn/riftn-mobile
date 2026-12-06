import React, { useCallback, useContext, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import { NavigationContext } from "@react-navigation/native";
import { useOpenedOnce } from "../ui/WhenOpened";

// Only the sibling holding the menu subscribes to the selection. In particular,
// opening and dismissing it must not change FlatList props or re-run the composer.
export function useMessageMenu<T extends object>() {
  const host = useRef<((value: T | null) => void) | null>(null);
  return useMemo(() => ({
    host,
    open: (value: T) => host.current?.(value),
    close: () => host.current?.(null),
  }), []);
}

export function MessageMenuHost<T extends object>({ menu, children, onVisibilityChange }: {
  menu: ReturnType<typeof useMessageMenu<T>>;
  children: (value: T | null, close: () => void) => React.ReactNode;
  /** Only needed for lists that move under the finger during a hold. */
  onVisibilityChange?: (open: boolean) => void;
}) {
  const navigation = useContext(NavigationContext);
  const [held, setHeld] = useState<T | null>(null);
  const opened = useOpenedOnce(!!held);
  const active = useRef(false);
  const show = useCallback((next: T | null) => {
    if (next && navigation?.isFocused() === false) return;
    if (!next && !active.current) return;
    active.current = !!next;
    setHeld(next);
    onVisibilityChange?.(!!next);
  }, [navigation, onVisibilityChange]);
  useImperativeHandle(menu.host, () => show, [show]);
  const close = useCallback(() => show(null), [show]);
  useEffect(() => navigation?.addListener("blur", close), [navigation, close]);
  useEffect(() => () => onVisibilityChange?.(false), [onVisibilityChange]);
  // Public chat keeps its exit animation and full emoji picker after dismissal.
  return opened ? <>{children(held, close)}</> : null;
}
