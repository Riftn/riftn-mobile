import { useEffect, useState } from "react";
import { Platform } from "react-native";
import { optionalNativePackage } from "../libs/optionalNative";

// Optional: an APK built before expo-screen-capture was added has no native
// module, and importing the package directly crashed it at launch.
const ScreenCapture = optionalNativePackage(
  "ExpoScreenCapture",
  () => require("expo-screen-capture") as typeof import("expo-screen-capture"),
);

// Android 14 added permission-free screenshot callbacks. Older versions
// would require reading the photo library, which this feature never does.
export const supportsScreenshotEvents = !!ScreenCapture?.addScreenshotListener &&
  (Platform.OS === "ios" || (Platform.OS === "android" && Number(Platform.Version) >= 34));

export function listenForScreenshot(onCapture: () => void): () => void {
  if (!supportsScreenshotEvents || !ScreenCapture) return () => {};
  try {
    const subscription = ScreenCapture.addScreenshotListener(onCapture);
    return () => subscription.remove();
  } catch {
    return () => {};
  }
}

/**
 * Blocks screenshots, screen recording and the recent-apps thumbnail while
 * `active` (FLAG_SECURE on Android). For any surface that shows or takes a
 * private key or recovery phrase. Keyed, so two secret surfaces open at once
 * do not release each other.
 *
 * Android only. iOS has no system API for this: expo-screen-capture fakes it
 * by re-parenting the whole key window's layer under a hidden secure text
 * field, and laying a black view over the app while the screen is captured.
 * App Review rejects that under Guideline 4 as a custom take on the system
 * screenshot, so iOS keeps the normal system behaviour.
 *
 * Returns whether the block is on. A Modal is a window of its own on Android,
 * and it takes the block over from the app's window only at the moment it is
 * created: open it with `visible={visible && safe}`. Opened at once, it stayed
 * readable in screenshots and recordings while the page behind it went black.
 */
export function useSecureScreen(active: boolean, key: string): boolean {
  const blocks = !!ScreenCapture && Platform.OS === "android";
  const [on, setOn] = useState(false);
  useEffect(() => {
    if (!active || !blocks || !ScreenCapture) return;
    let live = true;
    const open = () => { if (live) setOn(true); };
    ScreenCapture.preventScreenCaptureAsync(key).catch(() => {}).then(open);
    // Signing in must never hang on it.
    const late = setTimeout(open, 600);
    return () => {
      live = false;
      clearTimeout(late);
      setOn(false);
      ScreenCapture.allowScreenCaptureAsync(key).catch(() => {});
    };
  }, [active, blocks, key]);
  return !blocks || on;
}
