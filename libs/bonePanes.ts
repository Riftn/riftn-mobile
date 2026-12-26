/** One measured shape: x and width in tenths of a percent, y, height and radius in points, kind. */
export type Bone = [number, number, number, number, number, string];

export type BonePane = {
  x: number; y: number; w: number; h: number; r: number;
  /** The page's top bar. */
  bar?: boolean;
  /** Cut off by the end of the measured screen: it runs on to the end of this one. */
  runsOn?: boolean;
};

const MEASURED_HEIGHT = 844;
/** A pane whose rows each paint their own piece has no corners of its own. */
const PANE_RADIUS = 16;

const inside = (a: Bone, b: Bone) => a[2] * a[3] < b[2] * b[3]
  && a[0] >= b[0] - 3 && a[0] + a[2] <= b[0] + b[2] + 3
  && a[1] >= b[1] - 2 && a[1] + a[3] <= b[1] + b[3] + 2;

/**
 * The panes a page's words stand on, taken out of its measured shapes: every
 * card that lies in no other card. Rows that each paint their own piece of one
 * pane are put back together. A picture across the whole page is no pane.
 */
export function splitPanes(bones: Bone[]): { panes: BonePane[]; rest: Bone[] } {
  const cards = bones.filter((b) => b[5] === 's');
  const outer = cards.filter((a) => a[2] < 1000 && !cards.some((b) => b !== a && b[2] < 1000 && inside(a, b)));
  const panes: BonePane[] = [];
  for (const [x, y, w, h, r] of [...outer].sort((a, b) => a[1] - b[1])) {
    const above = r === 0 && panes.find((p) => p.x === x && p.w === w && Math.abs(p.y + p.h - y) <= 2);
    if (above) above.h = y + h - above.y;
    else panes.push({ x, y, w, h, r, bar: y <= 10 && h === 36 && w > 900 });
  }
  for (const pane of panes) {
    if (!pane.r) pane.r = PANE_RADIUS;
    pane.runsOn = pane.y + pane.h >= MEASURED_HEIGHT - 2;
  }
  // What only repeats a pane's own ground (a scroll area, a row's piece) goes too.
  const covers = (b: Bone) => panes.some((p) => b[4] === 0 && Math.abs(p.x - b[0]) <= 3 && Math.abs(p.w - b[2]) <= 6
    && b[1] >= p.y - 2 && b[1] + b[3] <= p.y + p.h + 2);
  return { panes, rest: bones.filter((b) => b[5] !== 's' || !(outer.includes(b) || covers(b))) };
}
