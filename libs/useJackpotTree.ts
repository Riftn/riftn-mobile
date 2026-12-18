import { useCallback, useMemo, useState } from "react";
import type { JackpotPerson } from "./jackpot";

type Batch = { total: number; people: JackpotPerson[] };

// Freeze the initial total so a stream of new entries cannot prolong a refresh.
export async function collectPlayers(load: (offset: number) => Promise<Batch>) {
  const first = await load(0);
  if (!first.people.length || first.total <= first.people.length) return first;
  const players = new Map(first.people.map(p => [p.address.toLowerCase(), p]));
  let offset = first.people.length;
  while (offset < first.total) {
    const next = await load(offset);
    const previous = players.size;
    for (const p of next.people) players.set(p.address.toLowerCase(), p);
    if (players.size === previous) break;
    offset += next.people.length;
  }
  return { total: first.total, people: Array.from(players.values()) };
}

// Coordinates in percent of the 4:5 scene. Keep the star and presents clear.
const scattered = [
  [50, 44], [26, 56], [74, 56], [50, 21], [18, 74], [82, 74],
  [42, 33], [58, 33], [50, 74], [34, 45], [66, 45], [42, 59],
  [34, 73], [66, 73], [58, 59],
] as const;

export function treeLayout(count: number) {
  if (count <= scattered.length) {
    return { points: scattered.slice(0, count), diameter: 11.6 - count * 0.12 };
  }
  // Divide by cumulative branch width, rounding the running total only.
  const rows = Math.ceil(Math.sqrt(count * 1.5));
  const weight = (n: number) => n + 0.66 * n * (n - 1);
  const points: [number, number][] = [];
  let diameter = Math.min(9.6, 48 / (rows - 1));
  for (let row = 0; row < rows; row++) {
    const depth = row / (rows - 1);
    const n = Math.round(count * weight(row + 1) / weight(rows)) - points.length;
    const span = 68 * depth;
    if (n > 1) diameter = Math.min(diameter, 0.86 * span / (n - 1));
    for (let col = 0; col < n; col++) {
      const x = n === 1 ? 50 : 50 + span * (col / (n - 1) - 0.5);
      points.push([x, 20 + 54 * depth]);
    }
  }
  return { points, diameter };
}

// Normalized offsets keep the same framing on resize and orientation changes.
export type Viewport = { x: number; y: number; zoom: number };
export const overview = { x: 0, y: 0, zoom: 1 };

export function frame(zoom: number, x: number, y: number): Viewport {
  "worklet";
  return { zoom, x: Math.max(1 - zoom, Math.min(0, x)), y: Math.max(1 - zoom, Math.min(0, y)) };
}

export function zoomAt(view: Viewport, factor: number, max: number, x = 0.5, y = 0.5, dx = 0, dy = 0) {
  "worklet";
  const zoom = Math.min(max, Math.max(1, view.zoom * factor));
  const ratio = zoom / view.zoom;
  return frame(zoom, x + dx - (x - view.x) * ratio, y + dy - (y - view.y) * ratio);
}

export function focusPoint(point: readonly number[], zoom: number) {
  return frame(zoom, 0.5 - zoom * point[0] / 100, 0.5 - zoom * point[1] / 100);
}

type Choice = { person: JackpotPerson; winner?: string };

export function treeRoster(people: JackpotPerson[], me?: string | null, result?: JackpotPerson, choice?: Choice) {
  const current = choice?.winner === result?.address ? choice : undefined;
  const target = current?.person ?? result;
  const key = (target?.address ?? me)?.toLowerCase();
  const index = key ? people.findIndex(p => p.address.toLowerCase() === key) : -1;
  const append = index < 0 && target;
  const visible = append ? [...people, append] : people;
  const selectedIndex = append ? people.length : index;
  return { visible, selectedIndex, selected: visible[selectedIndex], focus: current ?? result?.address };
}

export function useJackpotTree(people: JackpotPerson[], me?: string | null, result?: JackpotPerson) {
  const [choice, setChoice] = useState<Choice>();
  const roster = useMemo(() => treeRoster(people, me, result, choice), [people, me, result, choice]);
  const layout = useMemo(() => treeLayout(roster.visible.length), [roster.visible.length]);
  const winner = result?.address;
  const select = useCallback((person: JackpotPerson) => setChoice({ person, winner }), [winner]);
  const maxZoom = Math.max(5, 24 / layout.diameter);
  return { ...roster, ...layout, maxZoom, select };
}
