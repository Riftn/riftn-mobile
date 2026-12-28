/**
 * Simulator checks only (bundled first by scripts/ios-nav-timing.sh): logs the
 * JavaScript stack that first asks for a native module whose load has side
 * effects. react-native-agora's iPhone module switches the audio session to
 * non-mixing playback the moment it loads, which stops other apps' music, so
 * the app must not ask for it until a call, stage or game voice starts.
 */
import { TurboModuleRegistry } from "react-native";

const WATCHED = /^AgoraRtcNg$/;
const seen = new Set<string>();

function wrap<T extends (name: string) => unknown>(fn: T): T {
  return function (this: unknown, name: string) {
    if (WATCHED.test(name) && !seen.has(name)) {
      seen.add(name);
      const stack = (new Error().stack ?? "").split("\n").slice(1, 40).map((line) => line.trim()).join(" <- ");
      console.error(`[perf-tour] native-load ${name}: ${stack}`);
    }
    return fn.call(this, name);
  } as T;
}

try {
  const registry = TurboModuleRegistry as unknown as Record<string, (name: string) => unknown>;
  registry.get = wrap(registry.get);
  registry.getEnforcing = wrap(registry.getEnforcing);
} catch {
  // Read-only registry on this React Native: nothing to watch.
}
