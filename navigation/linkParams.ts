import { ScreenNames } from './ScreenNames';

/**
 * What a link may hand the screens where people write.
 *
 * The router copies every word after a link's `?` onto the screen it opens.
 * These screens also take things only the app itself hands over (words to send
 * on open, whose name to show at the top), so a link gets its own short list:
 * it picks the chat, and the person does the writing.
 */
const LINK_PARAMS: Record<string, readonly string[]> = {
  [ScreenNames.Chat]: ['conversationId'],
  [ScreenNames.LiveChat]: ['roomId'],
  [ScreenNames.AIChat]: ['action', 'requestDraft'],
};

interface LinkRoute {
  name: string;
  params?: object;
  state?: LinkState;
}
interface LinkState {
  routes: readonly LinkRoute[];
}

function keepRoute(route: LinkRoute): LinkRoute {
  const state = route.state && keepLinkParams(route.state);
  const allowed = LINK_PARAMS[route.name];
  if (!allowed || !route.params) return state ? { ...route, state } : route;
  const params = Object.fromEntries(Object.entries(route.params).filter(([name]) => allowed.includes(name)));
  return { ...route, params, ...(state ? { state } : {}) };
}

/** The state a link resolved to, with only what a link may set. */
export function keepLinkParams<T extends LinkState>(state: T): T {
  return { ...state, routes: state.routes.map(keepRoute) };
}
