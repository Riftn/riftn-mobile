import { ScreenNames } from "./ScreenNames";

/**
 * iPhone puts some routes up in a window of their own, over the page stack: a
 * video, a live, the photo viewer, the composer, sign-in. A page opened while
 * one of them is up has to go over it too, and the navigator then turned it
 * into a system card: rounded corners under the clock and, on the themes with
 * scenery, plain grey behind the page. These say which pages that is, so they
 * open as whole pages instead (AppNavigator, MediaSteadyPage).
 */
type StackRoute = { key?: string; name: string; params?: object };

export const OWN_WINDOW_ROUTES: ReadonlySet<string> = new Set<string>([
  ScreenNames.Upload,
  ScreenNames.VideoPlayer,
  ScreenNames.LiveViewer,
  ScreenNames.LiveProducer,
  ScreenNames.SignIn,
  ScreenNames.Notifications,
  ScreenNames.ImageViewer,
  ScreenNames.FullscreenVideo,
  ScreenNames.ShortsViewer,
  ScreenNames.ImageFeed,
  ScreenNames.StoryViewer,
]);

/** The post page opened over the notifications or a Moment, which is presented like them. */
export function isPostOverSheet(route: StackRoute): boolean {
  const params = route.params as { overDrawer?: boolean; fromStory?: boolean } | undefined;
  return (route.name === ScreenNames.FeedDetail && !!params?.overDrawer)
    || (route.name === ScreenNames.PostResolver && !!params?.fromStory);
}

const ownsWindow = (route: StackRoute) => OWN_WINDOW_ROUTES.has(route.name) || isPostOverSheet(route);

/** Whether an ordinary page of this stack was opened while one of those was up. */
export function standsOverWindow(routes: readonly StackRoute[], routeKey: string): boolean {
  const at = routes.findIndex((route) => route.key === routeKey);
  return at > 0 && !ownsWindow(routes[at]) && routes.slice(0, at).some(ownsWindow);
}

/**
 * What may be closed under a page without losing anything: never the composer,
 * a live someone hosts or one they are watching.
 */
const LEAVABLE: ReadonlySet<string> = new Set<string>([
  ScreenNames.VideoPlayer, ScreenNames.SignIn, ScreenNames.Notifications, ScreenNames.ImageViewer,
  ScreenNames.FullscreenVideo, ScreenNames.ShortsViewer, ScreenNames.ImageFeed, ScreenNames.StoryViewer,
]);

type NavState = { key?: string; type?: string; index?: number; routes?: readonly (StackRoute & { state?: unknown })[] };

/**
 * iPhone puts a profile up from the app's own window, and turns it down while
 * another window is up: on a page opened over a video or sign-in, a tap on a
 * person did nothing. So those windows go first. This is the page stack
 * without them, or null when there is nothing to close or something would be
 * lost. A page that was over a window comes back as a new one: the phone
 * cannot move a page from one window to the other.
 */
export function stackWithoutWindows(root: NavState | undefined): { key: string; state: NavState & { routes: StackRoute[]; index: number } } | null {
  let state: NavState | undefined = root;
  while (state?.routes?.length) {
    const index = state.index ?? state.routes.length - 1;
    const focused = state.routes[index];
    if (state.type === "stack" && state.key && focused.key && standsOverWindow(state.routes, focused.key)) {
      const upTo = state.routes.slice(0, index + 1);
      if (upTo.some((route) => OWN_WINDOW_ROUTES.has(route.name) && !LEAVABLE.has(route.name))) return null;
      const first = upTo.findIndex(ownsWindow);
      const routes = upTo.flatMap((route, at): StackRoute[] => {
        if (at < first) return [route];
        if (OWN_WINDOW_ROUTES.has(route.name)) return [];
        const { overDrawer: _drawer, fromStory: _story, ...params } = (route.params ?? {}) as Record<string, unknown>;
        return [{ key: `${route.key}-page`, name: route.name, params }];
      });
      return { key: state.key, state: { ...state, routes, index: routes.length - 1 } };
    }
    state = focused.state as NavState | undefined;
  }
  return null;
}
