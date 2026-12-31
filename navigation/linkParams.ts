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

/** Whether it can be decoded as it stands: a stray % can't. */
const reads = (text: string): boolean => {
  try {
    decodeURIComponent(text);
    return true;
  } catch {
    return false;
  }
};

/**
 * A link somebody typed or cut short can carry a stray percent sign
 * ("?q=100%"). The router stops on one in the address and spends seconds on a
 * long one after the `?`. So a word that can't be read is left out, and an
 * address that can't be read leads nowhere (null).
 */
export function readableLink(path: string): string | null {
  if (reads(path)) return path;
  const hash = path.indexOf('#');
  const end = hash >= 0 ? path.slice(hash) : '';
  const [address, ...query] = (hash >= 0 ? path.slice(0, hash) : path).split('?');
  if (!reads(address)) return null;
  const words = query.join('?').split('&').filter(reads).join('&');
  return `${address}${words ? `?${words}` : ''}${reads(end) ? end : ''}`;
}

/** The state a link resolved to, with only what a link may set. */
export function keepLinkParams<T extends LinkState>(state: T): T {
  return { ...state, routes: state.routes.map(keepRoute) };
}
