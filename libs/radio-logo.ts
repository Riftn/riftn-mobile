import { SHARE_ORIGIN } from "./dehub-links";
import type { RadioStation } from "./radio-browser";

/**
 * Stations we ship our own artwork for, the same table as web's
 * radio-logos.ts (served from dehub.io/radio/).
 */
const CUSTOM_LOGOS: Record<string, string> = {
  "reyfm": "reyfm-logo.jpg",
  "rey fm": "reyfm-logo.jpg",
  "lofi 24": "lofi247-logo.jpg",
  "lofi girl": "lofi247-logo.jpg",
  "lofi hip hop": "lofi247-logo.jpg",
  "moe wifi": "moewifi-logo.jpg",
  "moewifi": "moewifi-logo.jpg",
  "moe lofi": "moewifi-logo.jpg",
  "nia radio": "nia-lofi-logo.jpg",
  "nia lofi": "nia-lofi-logo.jpg",
  "nightwave plaza": "nightwave-plaza-logo.jpg",
  "nightwave": "nightwave-plaza-logo.jpg",
};

function ownLogo(stationName: string): string | null {
  const name = stationName.toLowerCase();
  for (const [pattern, file] of Object.entries(CUSTOM_LOGOS)) {
    if (name.includes(pattern)) return `${SHARE_ORIGIN}/radio/${file}`;
  }
  return null;
}

/** What a station looks like everywhere: our artwork, else its own logo. */
export const stationLogo = (station: Pick<RadioStation, "name" | "favicon">): string | null =>
  ownLogo(station.name ?? "") || station.favicon || null;
