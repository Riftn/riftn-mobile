// Keep the public pass IDs stable across web, native and previously shared links.
export const PASS_KEY = "affiliateGuestPass";
export const PASS_STYLES = [
  { id: "black-tie", name: "Black Tie", dark: true, motif: "M0 16H26M54 16H80M40 3Q41 15 51 16Q41 17 40 29Q39 17 29 16Q39 15 40 3Z" },
  { id: "steel", name: "Brushed Steel", dark: false, motif: "M3 0V17M9 0V7M15 0V11M21 0V7M27 0V17M33 0V7M39 0V11M45 0V7M51 0V17M57 0V7M63 0V11M69 0V7M75 0V17M3 26H77" },
  { id: "cut", name: "Diagonal Cut", dark: false, motif: "M-2 23L82 3M-2 26L82 6M-2 29L82 9M-2 32L82 12M-2 17L82 -3" },
  { id: "portal", name: "Portal", dark: true, motif: "M12 32V26A28 24 0 0 1 68 26V32M19 32V26A21 18 0 0 1 61 26V32M26 32V26A14 12 0 0 1 54 26V32" },
  { id: "engraved", name: "Engraved", dark: false, motif: "M0 16Q20 -12 40 16T80 16Q60 -12 40 16T0 16M0 16Q20 -2 40 16T80 16Q60 -2 40 16T0 16M0 16H80" },
  { id: "frequency", name: "Frequency", dark: true, motif: "M0 5C28 4 57 47 80 4M0 10C28 3 57 42 80 9M0 15C28 2 57 37 80 14M0 20C28 1 57 32 80 19M0 25C28 0 57 27 80 24" },
  { id: "spine", name: "Spine", dark: false, motif: "M8 0V32M11 0V32M14 0V32M17 0V32M24 7H73M24 13H57M24 25H73" },
  { id: "finder", name: "Viewfinder", dark: true, motif: "M9 11V4H18M62 4H71V11M9 21V28H18M62 28H71V21M40 5V27M29 16H51M33 16A7 7 0 1 1 47 16A7 7 0 1 1 33 16" },
  { id: "box-office", name: "Box Office", dark: false, motif: "M0 5H80M0 27H80M2 12H8V20H2ZM16 12H22V20H16ZM30 12H36V20H30ZM44 12H50V20H44ZM58 12H64V20H58ZM72 12H78V20H72Z" },
  { id: "echo", name: "Echo", dark: true, motif: "M0 30L22 2H58L80 30M8 30L26 7H54L72 30M16 30L30 12H50L64 30M24 30L34 17H46L56 30" },
] as const;

export type PassStyle = typeof PASS_STYLES[number]["id"];
export const DEFAULT_PASS: PassStyle = "steel";

export function passStyle(value: unknown): PassStyle {
  return PASS_STYLES.find((style) => style.id === value)?.id ?? DEFAULT_PASS;
}

export const BACKGROUND_KEY = "affiliateGuestBackground";
export const BACKGROUNDS = [
  { id: "cover", name: "My cover", icon: "M2 5H30V25H2ZM2 21L11 12L19 20L23 16L30 23M21 10a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" },
  { id: "many", name: "We Are Many", icon: "M1 7H22M7 10H30M1 13H21M5 16H27M9 19H31M1 22H22M7 25H27" },
  { id: "ascii", name: "ASCII TV", icon: "M16 2V15M10 7a11 11 0 1 0 12 0M3 16H8M24 16H29" },
  { id: "eclipse", name: "Totality", icon: "M16 5a11 11 0 1 0 .1 0M24 1V12M18 7H30" },
  { id: "orbit", name: "Chrome Knot", icon: "M3 21C-1 6 22 0 28 11S14 34 8 24S30 1 28 19S2 26 3 21Z" },
  { id: "rift", name: "Fracture", icon: "M16 1L12 12L2 5L10 17L4 29L17 21L27 29L21 16L30 6L18 11Z" },
  { id: "terrain", name: "Wire Peaks", icon: "M1 24L10 9L15 17L21 5L31 24ZM10 9L12 24M21 5L25 24M15 17L19 24M5 18H28" },
  { id: "vortex", name: "Event Horizon", icon: "M3 8Q28 -7 28 17T4 23T17 6T23 22T10 14T19 16" },
  { id: "sound", name: "Overdrive", icon: "M1 13V19M5 8V24M9 11V21M13 1V31M17 7V25M21 10V22M25 5V27M29 12V20" },
  { id: "stairs", name: "Monolith", icon: "M2 28V18H9V12H16V6H23V2H30V28ZM9 18V28M16 12V28M23 6V28" },
  { id: "ink", name: "Liquid Metal", icon: "M2 9Q10 1 17 9T30 9M2 16Q10 8 17 16T30 16M2 23Q10 15 17 23T30 23" },
] as const;
export type Background = typeof BACKGROUNDS[number]["id"];
export function backgroundId(value: unknown): Background {
  return BACKGROUNDS.find(item => item.id === value)?.id ?? "cover";
}

export function withPass(url: string, style: PassStyle, background: Background = "cover"): string {
  if (!url) return "";
  const [base, ...fragment] = url.split("#");
  return base + (base.includes("?") ? "&" : "?") + "pass=" + passStyle(style)
    + (backgroundId(background) === "cover" ? "" : "&bg=" + backgroundId(background))
    + (fragment.length ? "#" + fragment.join("#") : "");
}
