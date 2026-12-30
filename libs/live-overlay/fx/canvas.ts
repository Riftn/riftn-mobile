/** Arranging a layout by hand: guides that pull, corners that resize, steps that undo. */
import type { OverlayRect, OverlayWidget } from '../types';

export interface Guide {
  axis: 'x' | 'y';
  /** 0 to 1 across the frame. */
  at: number;
}

export interface SafeZone {
  id: 'edge' | 'controls' | 'corner';
  rect: OverlayRect;
}

/** Where a player's own buttons, captions and close mark sit over the picture. */
export function safeZones(portrait: boolean): SafeZone[] {
  return portrait
    ? [
        { id: 'corner', rect: { x: 0.74, y: 0, w: 0.26, h: 0.08 } },
        { id: 'controls', rect: { x: 0, y: 0.82, w: 1, h: 0.18 } },
      ]
    : [
        { id: 'corner', rect: { x: 0.86, y: 0, w: 0.14, h: 0.12 } },
        { id: 'controls', rect: { x: 0, y: 0.88, w: 1, h: 0.12 } },
      ];
}

export const inSafeZone = (r: OverlayRect, portrait: boolean) =>
  safeZones(portrait).some(({ rect: z }) => r.x < z.x + z.w - 1e-6 && r.x + r.w > z.x + 1e-6 && r.y < z.y + z.h - 1e-6 && r.y + r.h > z.y + 1e-6);

const MARGIN = 0.02;
export const MIN_SIDE = 0.04;

/** The lines a rectangle can snap to: the frame, its margins and middle, and every other widget. */
function lines(others: readonly OverlayRect[], axis: 'x' | 'y'): number[] {
  const out = [0, MARGIN, 0.5, 1 - MARGIN, 1];
  for (const r of others) {
    const from = axis === 'x' ? r.x : r.y;
    const size = axis === 'x' ? r.w : r.h;
    if (size > 0.98) continue;
    out.push(from, from + size / 2, from + size);
  }
  return out;
}

function pull(edges: number[], to: number[], reach: number): { by: number; at: number } | null {
  let best: { by: number; at: number } | null = null;
  for (const e of edges) for (const l of to) if (Math.abs(l - e) <= reach && (!best || Math.abs(l - e) < Math.abs(best.by))) best = { by: l - e, at: l };
  return best;
}

const keepIn = (r: OverlayRect): OverlayRect => ({ ...r, x: Math.min(Math.max(0, r.x), 1 - r.w), y: Math.min(Math.max(0, r.y), 1 - r.h) });

export function snapMove(rect: OverlayRect, others: readonly OverlayRect[], reachX: number, reachY: number): { rect: OverlayRect; guides: Guide[] } {
  const r = keepIn(rect);
  const guides: Guide[] = [];
  const x = pull([r.x, r.x + r.w / 2, r.x + r.w], lines(others, 'x'), reachX);
  const y = pull([r.y, r.y + r.h / 2, r.y + r.h], lines(others, 'y'), reachY);
  if (x) guides.push({ axis: 'x', at: x.at });
  if (y) guides.push({ axis: 'y', at: y.at });
  return { rect: keepIn({ ...r, x: r.x + (x?.by ?? 0), y: r.y + (y?.by ?? 0) }), guides };
}

export type Corner = 'nw' | 'ne' | 'sw' | 'se';

/** Drag a corner by (dx, dy). The opposite corner stays exactly where it is. */
export function resizeFrom(rect: OverlayRect, corner: Corner, dx: number, dy: number, others: readonly OverlayRect[], reachX: number, reachY: number, ratio?: number): { rect: OverlayRect; guides: Guide[] } {
  const west = corner === 'nw' || corner === 'sw';
  const north = corner === 'nw' || corner === 'ne';
  const guides: Guide[] = [];
  const fixedX = west ? rect.x + rect.w : rect.x;
  const fixedY = north ? rect.y + rect.h : rect.y;
  let x = (west ? rect.x : rect.x + rect.w) + dx;
  let y = (north ? rect.y : rect.y + rect.h) + dy;
  const sx = pull([x], lines(others, 'x'), reachX);
  const sy = pull([y], lines(others, 'y'), reachY);
  if (sx) {
    x = sx.at;
    guides.push({ axis: 'x', at: sx.at });
  }
  if (sy && !ratio) {
    y = sy.at;
    guides.push({ axis: 'y', at: sy.at });
  }
  const maxW = west ? fixedX : 1 - fixedX;
  const maxH = north ? fixedY : 1 - fixedY;
  let w = Math.min(maxW, Math.max(MIN_SIDE, west ? fixedX - x : x - fixedX));
  let h = Math.min(maxH, Math.max(MIN_SIDE, north ? fixedY - y : y - fixedY));
  if (ratio) {
    h = w / ratio;
    if (h > maxH) {
      h = maxH;
      w = h * ratio;
    }
  }
  return { rect: { x: west ? fixedX - w : fixedX, y: north ? fixedY - h : fixedY, w, h }, guides };
}

/** Undo and redo for a layout. Changes made in one drag count as one step. */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  private tag = '';
  private at = 0;

  /** Remember what it was before a change. The same tag within a second extends the last step. */
  note(before: T, tag = '', now = Date.now()) {
    if (tag && tag === this.tag && now - this.at < 1000) {
      this.at = now;
      return;
    }
    this.past.push(before);
    if (this.past.length > 60) this.past.shift();
    this.future = [];
    this.tag = tag;
    this.at = now;
  }

  undo(current: T): T | null {
    const back = this.past.pop();
    if (back === undefined) return null;
    this.future.push(current);
    this.tag = '';
    return back;
  }

  redo(current: T): T | null {
    const on = this.future.pop();
    if (on === undefined) return null;
    this.past.push(current);
    this.tag = '';
    return on;
  }

  get canUndo() {
    return this.past.length > 0;
  }

  get canRedo() {
    return this.future.length > 0;
  }
}

/** Swap a widget with its neighbour above or below, leaving every other layer where it was. */
export function reorder(widgets: OverlayWidget[], id: string, by: 1 | -1): OverlayWidget[] {
  const order = widgets.map((w, i) => ({ w, i })).sort((a, b) => (a.w.z ?? 0) - (b.w.z ?? 0) || a.i - b.i).map((x) => x.w.id);
  const at = order.indexOf(id);
  const to = at + by;
  if (at < 0 || to < 0 || to >= order.length) return widgets;
  [order[at], order[to]] = [order[to], order[at]];
  return widgets.map((w) => ({ ...w, z: order.indexOf(w.id) + 1 }));
}
