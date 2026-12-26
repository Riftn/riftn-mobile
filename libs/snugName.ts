/**
 * Cuts a name at the last letter that fits, so whatever follows it (a badge)
 * stands right after the "…". A cut <Text> is as wide as its row allows, which
 * leaves a gap between its words and the badge.
 * Same look as riftn-web src/hooks/use-snug-name.ts.
 */

/** Names this short always fit. */
const SHORT = 8;
/** More letters than any pill has room for. */
const MOST = 40;

/** Joiners, accents, skin tones and variation marks belong to the letter before them. */
const JOINS = /^[\p{M}\u200d\ufe0f\u{1f3fb}-\u{1f3ff}]/u;
const FLAG = /^[\u{1f1e6}-\u{1f1ff}]$/u;

/** Every place a name may be cut, shortest first: "M", "Ma", "Mal". Emoji stay whole. */
export function nameSteps(name: string): string[] {
  const letters: string[] = [];
  for (const char of Array.from(name)) {
    const last = letters[letters.length - 1];
    if (last && (JOINS.test(char) || last.endsWith("\u200d") || (FLAG.test(char) && FLAG.test(last)))) letters[letters.length - 1] = last + char;
    else letters.push(char);
  }
  let step = "";
  return letters.slice(0, MOST).map(letter => (step += letter));
}

export const needsMeasure = (name: string) => name.length > SHORT;

/** The text to measure in one go: a line for every step, then the dots. */
export const measureText = (steps: string[]) => [...steps, "…"].join("\n");

/** `widths` are the measured lines of measureText(steps). */
export function snugName(name: string, steps: string[], widths: number[], room: number): string {
  if (room <= 0 || widths.length !== steps.length + 1) return name;
  const dots = widths[steps.length];
  // Under a point of slack, so rounding never cuts it a second time.
  const fits = room - 0.75;
  if (steps[steps.length - 1] === name && widths[steps.length - 1] <= room) return name;
  for (let i = steps.length - 1; i >= 0; i--) {
    if (widths[i] + dots <= fits) return `${steps[i].trimEnd()}…`;
  }
  return name;
}
