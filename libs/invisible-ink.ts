/**
 * A text colour nobody can see, for words that only hold a place.
 *
 * Not "transparent": Android reads that as 0, which is also its "no colour
 * set", so the text takes its parent's colour and shows. Any other colour with
 * no opacity stays hidden on both.
 */
export const INVISIBLE_INK = "rgba(1,1,1,0)";
