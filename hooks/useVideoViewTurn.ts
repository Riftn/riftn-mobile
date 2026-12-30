import { useLayoutEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

/**
 * When a feed card may have the native view of a clip it shares with the
 * viewer or a post page.
 *
 * On Android a player draws in the newest view it was given. A card that
 * mounted its view while the viewer was already up took the picture away, and
 * the viewer played on under a still. So a card whose clip has gone elsewhere
 * may keep the view it has (`keep`: a page is coming in over it), never mount
 * a new one.
 *
 * `round` is the view's key. A card that gets its clip back before its old
 * view was taken down holds a view that lost the picture: it needs a new one.
 */
export function useVideoViewTurn({ allowed, owns, leaving, opening }: {
  allowed: boolean;
  owns: boolean;
  leaving: boolean;
  opening: boolean;
}): { up: boolean; round: number } {
  const wasUp = useRef(false);
  const lostTurn = useRef(false);
  const [round, setRound] = useState(0);
  const up = allowed && (wasUp.current ? owns || opening || leaving : owns && !leaving);
  useLayoutEffect(() => {
    if (Platform.OS === 'android' && owns && lostTurn.current && wasUp.current) setRound(n => n + 1);
    lostTurn.current = !owns;
  }, [owns]);
  useLayoutEffect(() => { wasUp.current = up; }, [up]);
  return { up, round };
}
