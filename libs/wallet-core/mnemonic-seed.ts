// The BIP-39 seed (PBKDF2-SHA512, 2048 rounds) from the phone's own crypto.
//
// ethers does this step in plain JavaScript, which holds the whole app still
// for seconds on Hermes: buttons stay pressed, nothing repaints. Tapping "Skip
// for now" after a wallet reset landed exactly there and looked like a crash.
//
// SAFETY: the seed decides the address and the key, so a native answer that
// differed by one byte would open somebody an empty wallet. It is used only
// after it has reproduced a published BIP-39 vector in this app session. No
// native module, an error or a mismatch means null, and the caller stays on
// the ethers path.
import { ethers } from "ethers";
import { createLogger } from "../logger";

const log = createLogger("mnemonic-seed");

const VECTOR_PHRASE =
  "abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon abandon about";
const VECTOR_SEED =
  "0x5eb00bbddcf069084889a8ab9155568165f5c453ccb85e70811aaed6f6da5fc19a5ac40b389cd370d086206dec8aa6c43daea6690f20ad3d8d48b2d2ce9e38e4";

function nativeSeed(phrase: string): string {
  // Loaded on first use: the module binds to native code at import.
  const { pbkdf2Sync } = require("react-native-quick-crypto") as typeof import("react-native-quick-crypto").default;
  const { toUtf8Bytes, UnicodeNormalizationForm, hexlify } = ethers.utils;
  const seed = pbkdf2Sync(
    toUtf8Bytes(phrase, UnicodeNormalizationForm.NFKD),
    toUtf8Bytes("mnemonic", UnicodeNormalizationForm.NFKD),
    2048,
    64,
    "sha512",
  );
  return hexlify(new Uint8Array(seed));
}

let trusted: boolean | null = null;

/** The seed of a phrase the caller has already checked, or null when only the slow path can be trusted. */
export function fastMnemonicSeed(phrase: string): string | null {
  if (trusted === false) return null;
  try {
    if (trusted === null) {
      trusted = nativeSeed(VECTOR_PHRASE) === VECTOR_SEED;
      if (!trusted) {
        log.error("native-seed:mismatch");
        return null;
      }
    }
    return nativeSeed(phrase);
  } catch (e) {
    trusted = false;
    log.warn("native-seed:unavailable", e);
    return null;
  }
}
