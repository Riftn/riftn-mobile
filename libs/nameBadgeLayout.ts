/** Name badge artwork height as a multiple of the name's cap height. */
export const BADGE_CAP_SCALE = 1.27;
/** Space between a name and its badge, as a share of the name's font size. */
export const NAME_BADGE_GAP = 0.26;
/** Manrope: capital height, and how far the baseline lies below the middle of a line of text. */
export const CAP_HEIGHT = 0.72;
export const BASELINE_BELOW_MIDDLE = 0.383;

/**
 * The box of artwork standing beside a name in a centred row, the one rule the
 * animal badges, the blue tick and the chat pets share: 1.27 capitals tall,
 * its bottom on the name's baseline. `top` and `bottom` are the rows of the
 * artwork its body fills, as shares of its height.
 */
export function getNameArtStyle(size: number, lineHeight: number, top = 0, bottom = 1) {
  const height = size * CAP_HEIGHT * BADGE_CAP_SCALE / (bottom - top);
  const margin = Math.min(0, (lineHeight - height) / 2);
  return {
    width: height,
    height,
    marginTop: margin,
    marginBottom: margin,
    alignSelf: "center" as const,
    transform: [{ translateY: size * BASELINE_BELOW_MIDDLE - height * (bottom - 0.5) }],
  };
}
