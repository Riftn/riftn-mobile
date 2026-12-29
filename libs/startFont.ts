import { Platform } from "react-native";

type NativeFonts = {
  getLoadedFonts?: () => string[];
  loadAsync: (family: string, file: string) => Promise<void>;
};

let native: NativeFonts | null | undefined;

/**
 * Registers a bundled font under `family`, starting before this returns.
 *
 * expo-font's own loadAsync waits a turn before it calls into the phone. At
 * launch that turn only comes once all of the app's code has been read, so the
 * font would start loading after it instead of beside it. A file that is
 * already on the phone is therefore handed over directly; anything else takes
 * the usual way.
 *
 * Everything is required on use: <Icon> reaches this module from every screen.
 */
export function startFont(family: string, source: number): Promise<void> {
  const { loadAsync } = require("expo-font") as typeof import("expo-font");
  try {
    const file = Platform.OS === "web" ? null : fontFile(source);
    if (file) {
      if (native === undefined) {
        native = (require("expo-modules-core") as typeof import("expo-modules-core"))
          .requireOptionalNativeModule<NativeFonts>("ExpoFontLoader");
      }
      if (native) {
        if (native.getLoadedFonts?.()?.includes(family)) return Promise.resolve();
        return native.loadAsync(family, file).catch(() => loadAsync(family, source));
      }
    }
  } catch {
    /* the usual way below */
  }
  return loadAsync(family, source);
}

/** The font's file on this phone, or null when it has to be unpacked or fetched first. */
function fontFile(source: number): string | null {
  const { Asset } = require("expo-asset") as typeof import("expo-asset");
  const { localUri, uri } = Asset.fromModule(source);
  if (localUri) return localUri;
  // Android keeps the store build's own files inside the APK, under this address.
  return uri?.startsWith("file://") && !uri.startsWith("file:///android_res/") ? uri : null;
}
