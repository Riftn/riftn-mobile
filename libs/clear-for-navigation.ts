/**
 * Clears what sits over the pages before a notification tap moves the app.
 *
 * On iPhone a viewer route (the photo viewer, the Shorts viewer, a fullscreen
 * video, the notifications drawer) is presented over the stack, and a page
 * pushed while one is up is placed UNDER it: the tap seemed to do nothing and
 * the reader stayed on the photo. The same goes for overlays drawn above the
 * navigator (the profile sheet, a photo opened from a comment or a profile,
 * Saved messages), which hide whatever page opens below them.
 *
 * So a tap first closes those, then navigates once they have gone. Only
 * viewers are closed: never the post composer or a live the reader is
 * hosting, which hold work in progress.
 */
import { StackActions } from "@react-navigation/native";
import { ScreenNames } from "../navigation/ScreenNames";
import { closeProfileSheetForLink } from "./deeplink.events";
import { endMenuTrip } from "./returnTrip";

/** Routes presented over the page that a tap may close. */
export const VIEWER_ROUTES: ReadonlySet<string> = new Set<string>([
  ScreenNames.ImageViewer,
  ScreenNames.ShortsViewer,
  ScreenNames.StoryViewer,
  ScreenNames.FullscreenVideo,
  ScreenNames.ImageFeed,
  ScreenNames.Notifications,
]);

/** How long an iOS modal takes to leave before the next page can go on top. */
export const CLEAR_WAIT_MS = 450;

type Close = () => void;
const overlays = new Set<Close>();

/**
 * An overlay drawn above the navigator (an RN Modal) registers its close
 * while it is open. Returns the unregister.
 */
export function registerNavigationOverlay(close: Close): () => void {
  overlays.add(close);
  return () => { overlays.delete(close); };
}

type NavState = {
  key?: string;
  type?: string;
  index?: number;
  routes?: { name: string; params?: any; state?: NavState }[];
};

const isViewer = (route: { name: string; params?: any }) =>
  VIEWER_ROUTES.has(route.name)
  // A post opened from the notifications drawer is presented like the drawer.
  || (route.name === ScreenNames.FeedDetail && !!route.params?.overDrawer);

/**
 * The stack whose top routes are viewers, and how many there are, following
 * the focused route down from the root.
 */
export function viewersOnTop(state: NavState | undefined): { key: string; count: number } | null {
  let current = state;
  while (current?.routes?.length) {
    const index = current.index ?? current.routes.length - 1;
    if (current.type === "stack" && current.key) {
      let count = 0;
      for (let i = index; i > 0 && isViewer(current.routes[i]); i -= 1) count += 1;
      if (count > 0) return { key: current.key, count };
    }
    current = current.routes[index]?.state;
  }
  return null;
}

/** Closes the overlays that are open now. True when there was one. */
function closeOverlays(): boolean {
  const open = [...overlays];
  for (const close of open) {
    try { close(); } catch {}
  }
  closeProfileSheetForLink();
  return open.length > 0;
}

/**
 * A link tapped in another app while a photo is up: the page opened under the
 * photo, which stayed there over every page after it. Viewer routes stay: the
 * page goes over those, and Back returns to them.
 */
export function closeOverlaysThen(run: () => void): void {
  if (closeOverlays()) setTimeout(run, CLEAR_WAIT_MS);
  else run();
}

/**
 * Closes viewers and overlays, then runs `run` (straight away when nothing
 * was open, so a tap from a plain page is as quick as before).
 */
export function clearForNavigationThen(
  ref: { getRootState?: () => any; dispatch?: (action: any) => void } | null | undefined,
  run: () => void,
): void {
  let cleared = closeOverlays();
  try {
    const top = viewersOnTop(ref?.getRootState?.());
    if (top && ref?.dispatch) {
      // Notifications opened from the menu: closing them brought the menu up
      // again, over the page the tap opened.
      endMenuTrip();
      ref.dispatch({ ...StackActions.pop(top.count), target: top.key });
      cleared = true;
    }
  } catch {}
  if (cleared) setTimeout(run, CLEAR_WAIT_MS);
  else run();
}
