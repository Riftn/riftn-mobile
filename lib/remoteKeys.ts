import { BackHandler } from 'react-native';

/**
 * Back and first focus, which Android gives an app and a Samsung TV does not.
 * The Samsung build swaps this file for remoteKeys.web.ts.
 */
export { BackHandler };

/** Props that ask for focus when the element mounts. */
export function preferredFocus(on: boolean | undefined): object {
  return { hasTVPreferredFocus: on };
}

/** Marks a menu that must not take focus just because a page is loading. */
export const asideProps: object = {};

/** Pops a pushed screen on Back. The native navigator already does this. */
export function useRootBack(_goBack: () => boolean): void {}
