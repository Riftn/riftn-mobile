import { useCallback, useLayoutEffect, useMemo, useRef } from "react";

// A pending resize can outlive the screen or even a switch away and back.
export function useAvatarOwner(owner: string | undefined) {
  const session = useMemo(() => ({ owner }), [owner]);
  const active = useRef<typeof session | null>(null);
  useLayoutEffect(() => {
    active.current = session;
    return () => { active.current = null; };
  }, [session]);
  return useCallback(() => !!session.owner && active.current === session, [session]);
}
