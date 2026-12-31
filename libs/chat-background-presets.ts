/** Ready-made chat backgrounds, in two groups. The pictures live on the website. */
const PRESET_BASE = "https://riftn.com/chat-backgrounds/";
export const BACKGROUND_GROUPS = [
  { key: "lines", names: ["contour", "current", "dune", "grain", "fern"] },
  { key: "landscapes", names: ["dawn", "night", "mist", "desert", "fjord"] },
] as const;
export const presetUrl = (name: string) => `${PRESET_BASE}${name}.webp`;
export const presetThumb = (name: string) => `${PRESET_BASE}${name}-s.webp`;
/** Ready-made ones are drawn for reading on, so they take no extra shade. */
export const isPreset = (url: string | null | undefined) => !!url?.startsWith(PRESET_BASE);
