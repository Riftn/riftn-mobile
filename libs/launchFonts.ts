import {
  Manrope_400Regular,
  Manrope_500Medium,
  Manrope_600SemiBold,
  Manrope_700Bold,
  Manrope_800ExtraBold,
} from "@expo-google-fonts/manrope";
import { loadIconFont } from "./iconFont";
import { markLaunchPhase } from "./launchTiming";
import { startFont } from "./startFont";

/**
 * The fonts the first screen is drawn with, asked for from index.ts before the
 * app's own code is read.
 *
 * Expo sends the native calls of all its modules through one line, one after
 * the other. Manrope's five files used to join it after the first render: the
 * logo stayed up for them, and so did the saved sign-in, which is read through
 * the same line and stood behind them. Started here they register while the
 * JavaScript is still loading, and the line is free when the sign-in needs it.
 */
const MANROPE = { Manrope_400Regular, Manrope_500Medium, Manrope_600SemiBold, Manrope_700Bold, Manrope_800ExtraBold };

let ready = false;

/** Whether every launch font has loaded or given up. */
export const launchFontsReady = (): boolean => ready;

// A font that cannot load shows as the phone's own face (or, for icons, as
// SVG). It must never hold the logo.
const text = Promise.all(
  Object.entries(MANROPE).map(([family, source]) => startFont(family, source).catch(() => {})),
).then(() => markLaunchPhase("appFontsReady"));
const icons = loadIconFont().then(() => markLaunchPhase("iconFontReady"));

/** Never rejects. */
export const launchFonts: Promise<void> = Promise.all([text, icons]).then(() => {
  ready = true;
});
