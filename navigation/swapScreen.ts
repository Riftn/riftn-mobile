import { CommonActions } from '@react-navigation/native';

type Screen = { name: string; params?: object };
type Stack = { index: number; routes: { key: string; name: string; params?: object }[] };

/**
 * Puts other screens where one of the stack stood (none: it just leaves).
 *
 * `replace` and `goBack` act on the screen on TOP, whoever calls them. A link
 * that was still opening when the visitor tapped on, to a message or Sign in,
 * put its post over that page, and its own loading shape stayed underneath:
 * Back then showed the shape for seconds. When it had already been left, it
 * took Home's place.
 *
 * @param last Shown when nothing would be left on the stack.
 */
export function swapScreen(navigation: { dispatch: (to: any) => void }, key: string, screens: Screen[], last?: Screen): void {
  navigation.dispatch((state: Stack) => {
    const at = state.routes.findIndex((route) => route.key === key);
    if (at < 0) return null;
    // Under another page only the first one goes in: that page stays on top.
    const put = at === state.index ? screens : screens.slice(0, 1);
    const routes: Screen[] = [...state.routes.slice(0, at), ...put, ...state.routes.slice(at + 1)];
    if (!routes.length && last) routes.push(last);
    return CommonActions.reset({ ...state, index: routes.length - 1, routes } as any);
  });
}
