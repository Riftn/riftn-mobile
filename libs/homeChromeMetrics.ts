import { makeMutable } from "react-native-reanimated";

/**
 * Where Home's top chrome sits, for overlays mounted above the navigator that
 * line up under it (the download strip). Home writes these from its own
 * layout callback and header motion, so they follow the header on the UI
 * thread when it hides on scroll.
 *
 * `pillBottom`: the bottom edge of the feed tab pill, 0 until Home measured it.
 * `headerY`: the header's slide, 0 shown to -height hidden.
 */
export const homePillBottom = makeMutable(0);
export const homeHeaderY = makeMutable(0);
