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

/** Between two parts of a page that far apart, the scenery shows. */
const PART_GAP = 40;
const PANE_PADDING = 12;
/** A picture this tall stands on scenery by itself. */
const TALL_PICTURE = 120;
/** Narrower cards are chips and icon squares, not something words stand on. */
const PANE_WIDTH = 400;

/**
 * The panes of a page that was measured on a plain theme, where it has none.
 * Over scenery its lines would be drawn on the bare picture, so every block of
 * them gets one. A single heading stays on the scenery, as on the page.
 */
export function panesForPlainPage(bones: Bone[]): { panes: BonePane[]; rest: Bone[] } {
  const found = splitPanes(bones.filter((b) => b[5] !== 's' || b[2] >= PANE_WIDTH));
  const { panes } = found;
  const rest = [...found.rest, ...bones.filter((b) => b[5] === 's' && b[2] < PANE_WIDTH)];
  // On a pane, or on one line with it.
  const placed = ([, y, , h]: Bone) => panes.some((p) => y < p.y + p.h && y + h > p.y);
  const loose = rest.filter((b) => b[3] < TALL_PICTURE && !placed(b)).sort((a, b) => a[1] - b[1]);
  const blocks: Bone[][] = [];
  let end = -Infinity;
  for (const bone of loose) {
    if (bone[1] - end > PART_GAP) blocks.push([]);
    blocks[blocks.length - 1].push(bone);
    end = Math.max(end, bone[1] + bone[3]);
  }
  const added = blocks.flatMap((block): BonePane[] => {
    if (block.filter((b) => b[5] === 't').length < 2) return [];
    const from = block[0][1];
    const to = Math.max(...block.map((b) => b[1] + b[3]));
    if (panes.some((p) => p.y < to && p.y + p.h > from)) return [];
    const top = Math.max(from - PANE_PADDING, ...panes.filter((p) => p.y + p.h <= from).map((p) => p.y + p.h + 8));
    const bottom = Math.min(to + PANE_PADDING, ...panes.filter((p) => p.y >= to).map((p) => p.y - 8));
    return [{ x: 21, y: top, w: 959, h: bottom - top, r: PANE_RADIUS, bar: false, runsOn: bottom >= MEASURED_HEIGHT - PART_GAP }];
  });
  return { panes: [...panes, ...added], rest };
}
