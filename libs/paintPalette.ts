/**
 * Five colours to paint a wait in, darkest first, the same ones web picks:
 * words like "ocean" or "sunset" ask for theirs, and anything else gets the set
 * its own words land on, so the same prompt always waits in the same colours.
 */
export type PaintPalette = readonly [string, string, string, string, string];

const NEON: PaintPalette = ['#12234f', '#c22842', '#f0893a', '#1a8ea6', '#eac596'];
const NORTH: PaintPalette = ['#0d2036', '#1c8f7c', '#4fd0a8', '#2f5f8f', '#cfe6ee'];
const DUSK: PaintPalette = ['#3a1a2e', '#b5452f', '#ee8a3c', '#f3bd5e', '#fbe7c3'];
const MEADOW: PaintPalette = ['#17352a', '#3f7d3a', '#9bbf4a', '#e3c34d', '#f2ecd0'];
const OCEAN: PaintPalette = ['#0b2a45', '#1565a0', '#2fa6b8', '#8fd3cf', '#f1ead6'];
const ROSE: PaintPalette = ['#3a1430', '#a32a5a', '#e5637f', '#f4a79d', '#fbe6d8'];
const DESERT: PaintPalette = ['#3b1f1a', '#8f3f2b', '#cf7345', '#e5b27d', '#f5e6cf'];
const INK: PaintPalette = ['#1b1e24', '#4a5260', '#8a94a3', '#c3cad3', '#f3f4f6'];

const ALL = [NEON, NORTH, DUSK, MEADOW, OCEAN, ROSE, DESERT];

const WORDS: [RegExp, PaintPalette][] = [
  [/\b(black and white|monochrome|noir|pencil|charcoal|sketch|ink|manga|steel|chrome)\b/i, INK],
  [/\b(neon|cyberpunk|city|street|alley|tokyo|osaka|club|nightlife)\b/i, NEON],
  [/\b(snow|ice|icy|frozen|winter|aurora|northern lights|arctic|glacier)\b/i, NORTH],
  [/\b(ocean|sea|beach|underwater|wave|waves|lake|river|rain|pool|sky)\b/i, OCEAN],
  [/\b(sunset|sunrise|dusk|dawn|golden hour|fire|lava|autumn|candle)\b/i, DUSK],
  [/\b(forest|jungle|garden|meadow|grass|field|tree|trees|leaf|leaves|spring|moss)\b/i, MEADOW],
  [/\b(desert|sand|dune|dunes|canyon|mars|clay|western|savanna)\b/i, DESERT],
  [/\b(rose|roses|flower|flowers|blossom|pink|love|wedding|ballet|peony)\b/i, ROSE],
];

export function promptPalette(prompt: string): PaintPalette {
  for (const [words, palette] of WORDS) if (words.test(prompt)) return palette;
  let sum = 7;
  for (let i = 0; i < prompt.length; i++) sum = (sum * 31 + prompt.charCodeAt(i)) >>> 0;
  return ALL[sum % ALL.length];
}
