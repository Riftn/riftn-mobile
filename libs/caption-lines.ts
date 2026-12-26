/** Manrope's letter widths, in hundredths of the font size, from space to "~". */
const WIDTHS = [
  20, 31, 39, 92, 59, 90, 65, 21, 43, 43, 44, 58, 27, 42, 25, 39, 61, 39, 57, 55, 59, 58, 62, 50, 58, 62, 30, 31, 61, 75, 61, 52,
  90, 63, 61, 72, 67, 57, 50, 70, 68, 23, 46, 59, 51, 84, 68, 72, 60, 72, 63, 62, 60, 70, 60, 94, 61, 56, 61, 41, 39, 41, 67, 66,
  49, 56, 59, 55, 59, 58, 35, 59, 59, 23, 25, 50, 23, 85, 59, 59, 59, 59, 36, 52, 40, 59, 51, 77, 53, 53, 53, 42, 25, 42, 66,
];

function wordWidth(word: string): number {
  let width = 0;
  for (const char of word) {
    const code = char.codePointAt(0)!;
    // Emoji and Chinese, Japanese or Korean letters are as wide as they are tall.
    width += WIDTHS[code - 32] ?? (code > 0x2e7f ? 100 : 58);
  }
  return width;
}

/**
 * Whether a text will need more than `limit` lines, worked out before it is
 * laid out. A card that only learned it from the first layout grew by a "see
 * more" row right after it appeared and pushed the feed under it down.
 */
export function needsMoreLines(text: string, limit: number, width: number, fontSize: number): boolean {
  const room = (width / fontSize) * 100;
  let lines = 0;
  for (const paragraph of text.trimEnd().split("\n")) {
    lines += 1;
    let used = 0;
    for (const word of paragraph.split(" ")) {
      const need = wordWidth(word);
      if (used > 0 && used + WIDTHS[0] + need > room) { lines += 1; used = 0; }
      used += (used > 0 ? WIDTHS[0] : 0) + need;
      while (used > room) { lines += 1; used -= room; }
      if (lines > limit) return true;
    }
    if (lines > limit) return true;
  }
  return false;
}
