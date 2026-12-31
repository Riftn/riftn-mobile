/**
 * Bottom bar colour "My badge colour" (Settings > Appearance): the bar's rim,
 * icons and glow in the colour of the badge tier you hold, taken from each
 * badge's own art. Megalodon is the gold one. Same table as web
 * (src/lib/nav-badge-colours.ts).
 */

export interface NavTint {
  /** Resting icons and the rim. */
  ink: string;
  /** The open tab and the middle button's glyph. */
  hi: string;
  /** Glow colour as "r,g,b". */
  glow: string;
  /** The bar's dark fill under the rim. */
  fill: string;
}

// Written as hsla() so the System Light tone pass (libs/jsx/tone.js) leaves
// them alone: it flips greys, which would turn the silver tiers dark on a dark
// bar and the bar itself grey.
const WARM_FILL = "hsla(40,75%,3%,0.78)";
const COOL_FILL = "hsla(220,14%,4%,0.82)";

function keep(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2, d = max - min;
  let h = 0, sat = 0;
  if (d) {
    sat = d / (1 - Math.abs(2 * l - 1));
    h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    h = Math.round(h * 60 + 360) % 360;
  }
  return `hsla(${h},${Math.round(sat * 100)}%,${Math.round(l * 1000) / 10}%,1)`;
}

const tint = (ink: string, hi: string, glow: string, fill: string): NavTint => ({ ink: keep(ink), hi: keep(hi), glow, fill });

export const GOLD_TINT: NavTint = tint("#E8B647", "#FFD56E", "255,186,56", WARM_FILL);

export const BADGE_NAV_TINTS: Record<string, NavTint> = {
  "Giant Tortoise": tint("#C98A5C", "#E8B08A", "201,138,92", COOL_FILL),
  Crab: tint("#E3824F", "#FFAB80", "227,130,79", COOL_FILL),
  Piranha: tint("#3AA8F0", "#8FD0FF", "58,168,240", COOL_FILL),
  "Ghost Lobster": tint("#CFD6DE", "#FFFFFF", "207,214,222", COOL_FILL),
  Octopus: tint("#A46BFF", "#CFB0FF", "164,107,255", COOL_FILL),
  "King Cobra": tint("#3FC98A", "#8FF0C0", "63,201,138", COOL_FILL),
  Crocodile: tint("#B9C0C8", "#EEF1F4", "185,192,200", COOL_FILL),
  Dolphin: tint("#4D9BFF", "#9CC8FF", "77,155,255", COOL_FILL),
  "Tiger Shark": tint("#C8D0D9", "#FFFFFF", "200,208,217", COOL_FILL),
  "Great White Shark": tint("#DDE4EA", "#FFFFFF", "221,228,234", COOL_FILL),
  "Killer Whale": tint("#E9EDF1", "#FFFFFF", "233,237,241", COOL_FILL),
  "Blue Whale": tint("#4A86FF", "#9DBCFF", "74,134,255", COOL_FILL),
  Megalodon: GOLD_TINT,
};

/** The tint for a tier, gold when there is no badge yet. */
export function navTintFor(tier: string | null | undefined): NavTint {
  return (tier && BADGE_NAV_TINTS[tier]) || GOLD_TINT;
}
