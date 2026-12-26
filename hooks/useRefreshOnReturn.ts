import { useContext, useEffect, useRef } from 'react';
import { NavigationContext } from '@react-navigation/native';
import { useFeedSurfaceActive } from '../libs/visualActivity';

/** Anything younger than this is shown again as it was. */
export const RETURN_REFRESH_MS = 30_000;

/**
 * Asks for newer posts when the person comes back to a list that stayed
 * mounted: from another page or tab, or from outside the app. Nothing else
 * does (refetchOnWindowFocus is off), so a post made on the website stayed
 * missing from the profile on the phone until the list was pulled down.
 */
export function useRefreshOnReturn(loadedAt: () => number | undefined, refresh: () => void): void {
  const navigation = useContext(NavigationContext);
  const shown = useFeedSurfaceActive();
  const latest = useRef({ loadedAt, refresh, shown });
  latest.current = { loadedAt, refresh, shown };

  const check = useRef(() => {
    const now = latest.current;
    if (!now.shown) return;
    const at = now.loadedAt();
    if (at && Date.now() - at >= RETURN_REFRESH_MS) now.refresh();
  }).current;

  const wasShown = useRef(shown);
  useEffect(() => {
    const back = shown && !wasShown.current;
    wasShown.current = shown;
    if (back && (navigation?.isFocused() ?? true)) check();
  }, [shown, navigation, check]);

  useEffect(() => navigation?.addListener('focus', check), [navigation, check]);
}
