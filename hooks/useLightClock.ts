import { useEffect, useState } from "react";
import { Platform, StatusBar } from "react-native";
import { useAppTheme } from "../context/ThemeContext";
import { setNavigationBarDarkIcons } from "../modules/system-bars";

let open = 0;

/**
 * White clock and gesture bar for a page that stays black on every theme.
 *
 * On Android such a page is its own window, and a window copies its clock
 * colour from the app at the moment it opens. On a light theme that is dark,
 * so the clock vanished into the black. Turn the bars first, then open:
 * true once they are.
 */
export function useLightClock(shown: boolean): boolean {
  const { isLight } = useAppTheme();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    if (!shown || !isLight) return;
    let live = true;
    let frame = 0;
    open += 1;
    // On top of whatever the page underneath asked for, and back to it after.
    const entry = StatusBar.pushStackEntry({ barStyle: "light-content" });
    const bars = Platform.OS === "android" ? setNavigationBarDarkIcons(false) : null;
    Promise.resolve(bars).catch(() => {}).then(() => {
      // The clock's own change is sent at the end of this frame.
      if (live) frame = requestAnimationFrame(() => setReady(true));
    });
    return () => {
      live = false;
      cancelAnimationFrame(frame);
      setReady(false);
      open -= 1;
      StatusBar.popStackEntry(entry);
      if (Platform.OS === "android" && !open) void setNavigationBarDarkIcons(true);
    };
  }, [shown, isLight]);
  return !isLight || ready;
}
