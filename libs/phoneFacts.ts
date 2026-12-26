/**
 * Importing expo-device reads every fact about the phone at once, 12-18 ms at
 * each start. What the start itself asks for is read here, one fact at a time.
 */
interface PhoneFacts { totalMemory?: number | null; modelName?: string | null }

let facts: PhoneFacts | null | undefined;
function read(): PhoneFacts | null {
  if (facts === undefined) {
    try {
      facts = (require("expo-modules-core") as typeof import("expo-modules-core")).requireOptionalNativeModule<PhoneFacts>("ExpoDevice");
    } catch {
      facts = null;
    }
  }
  return facts;
}

/** Total memory in bytes. */
export const phoneMemory = (): number | null => read()?.totalMemory ?? null;
/** "Pixel 9", "iPhone 13". */
export const phoneModel = (): string | null => read()?.modelName ?? null;
