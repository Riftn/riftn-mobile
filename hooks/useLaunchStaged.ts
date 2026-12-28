import { useEffect, useState } from "react";
import { isLanguageReady, languageReady } from "../i18n";
import { launchFonts, launchFontsReady } from "../libs/launchFonts";
import { markLaunchPhase } from "../libs/launchTiming";

/** The longest the logo waits for the fonts. */
const FONT_CAP_MS = 1000;

/**
 * True once the fonts and the words of the first screen are in, so nothing
 * paints in the phone's own face, with SVG icons or in English first.
 */
export function useLaunchStaged(): boolean {
  const [staged, setStaged] = useState(() => launchFontsReady() && isLanguageReady());
  useEffect(() => {
    void languageReady.then(() => markLaunchPhase("languageReady"));
    if (staged) return;
    let live = true;
    let cap: ReturnType<typeof setTimeout> | undefined;
    const capped = new Promise<void>((resolve) => {
      cap = setTimeout(resolve, FONT_CAP_MS);
    });
    void Promise.all([Promise.race([launchFonts, capped]), languageReady]).then(() => {
      clearTimeout(cap);
      if (live) setStaged(true);
    });
    return () => {
      live = false;
      clearTimeout(cap);
    };
    // Launch only: once staged it stays staged.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return staged;
}
