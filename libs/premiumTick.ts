/** The blue tick's two shapes, on a 24 x 24 canvas whose artwork fills 0.5 to 23.5. Same as riftn-web src/lib/name-badge-layout.ts. */
export const PREMIUM_TICK_PATHS = {
  seal: "M8.32 3.11A3.9 3.9 0 0 1 15.68 3.11A3.9 3.9 0 0 1 20.89 8.32A3.9 3.9 0 0 1 20.89 15.68A3.9 3.9 0 0 1 15.68 20.89A3.9 3.9 0 0 1 8.32 20.89A3.9 3.9 0 0 1 3.11 15.68A3.9 3.9 0 0 1 3.11 8.32A3.9 3.9 0 0 1 8.32 3.11Z",
  check: "M7.5 12.4L10.7 15.6L16.7 8.9",
};

/** The crown, the other mark a paying member can wear, on a 32 x 32 canvas whose artwork fills 2.6 to 29.4. */
export const PREMIUM_CROWN_PATHS = {
  line: "M4 8L10 14L16 4L22 14L28 8V23H10Q4 23 4 17Z",
  base: "M5 27H23Q28 27 28 29H10Q5 29 5 27Z",
  width: 2.6,
};
/** Which mark a paying member wears. */
export type PremiumLook = "tick" | "crown";

/** The tick as a picture, for the video canvas. */
const PREMIUM_TICK_URL = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0.5 0.5 23 23" fill="none"><path d="${PREMIUM_TICK_PATHS.seal}" fill="#1d6ff0"/><path d="${PREMIUM_TICK_PATHS.check}" stroke="#fffffe" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/></svg>`,
)}`;
/** White: a video ends on black. */
const PREMIUM_CROWN_URL = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="2.6 2.4 26.8 26.8" fill="none"><path d="${PREMIUM_CROWN_PATHS.line}" stroke="#fffffe" stroke-width="${PREMIUM_CROWN_PATHS.width}" stroke-linejoin="round"/><path d="${PREMIUM_CROWN_PATHS.base}" fill="#fffffe"/></svg>`,
)}`;
export const premiumMarkUrl = (look: PremiumLook) => (look === "crown" ? PREMIUM_CROWN_URL : PREMIUM_TICK_URL);
