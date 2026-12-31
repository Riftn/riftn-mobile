/**
 * The backdrop an empty page gets in each theme: one of the brand backdrops,
 * lit in the theme's own colour. No tint = the plain black and white one.
 *
 * Keep in sync with riftn-web/src/lib/theme-scene.ts.
 */
export interface ThemeScene {
  /** assets/stage-cover/bg-<art>.jpg */
  art: string;
  tint?: string;
}

const PLAIN: ThemeScene = { art: "11" };
const SILVER: ThemeScene = { art: "16", tint: "#4b515c" };

const SCENES: Record<string, ThemeScene> = {
  system: PLAIN,
  "system-light": SILVER,
  minimal: { art: "14" },
  light: { art: "20", tint: "#4b515c" },
  "minimal-light": { art: "20", tint: "#4b515c" },
  glass: { art: "26", tint: "#0b6670" },
  cosmic: { art: "13", tint: "#3d4278" },
  hazy: { art: "37", tint: "#6a34b8" },
  swarms: { art: "23", tint: "#17689e" },
  lavalamp: { art: "42", tint: "#b13d16" },
  winter: { art: "10", tint: "#3f6f9f" },
  war: { art: "07", tint: "#17706d" },
  osaka: { art: "04", tint: "#b8326f" },
  jungle: { art: "16", tint: "#43701d" },
  island: { art: "26", tint: "#0e7793" },
  hacker: { art: "14", tint: "#0b6b38" },
  horror: { art: "42", tint: "#8a1020" },
  colourful: { art: "37", tint: "#a8326c" },
  scroller: PLAIN,
  "scroller-light": { art: "13", tint: "#4b515c" },
  immersive: { art: "20" },
  "immersive-light": { art: "20", tint: "#4b515c" },
};

export function themeScene(theme: string): ThemeScene {
  return SCENES[theme] ?? PLAIN;
}
