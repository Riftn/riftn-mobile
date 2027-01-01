const shape = require("../../libs/jsx/shape") as { isSquaring: () => boolean };

/** Whether the theme squares every corner (Minimal, War). Drawn rings have to follow it themselves. */
export const isSquaring = () => shape.isSquaring();

/** A square frame drawn from the middle of its top edge, clockwise. */
export function squareFrame(size: number, width: number, wide = size) {
  const near = width / 2;
  const far = size - near;
  return `M${wide / 2} ${near}H${wide - near}V${far}H${near}V${near}H${wide / 2}`;
}

/** The same round many faces: straight along the top and the foot, round at both ends. */
export function longFrame(size: number, width: number, wide: number) {
  const near = width / 2;
  const far = size - near;
  const r = (size - width) / 2;
  return `M${wide / 2} ${near}H${wide - size / 2}A${r} ${r} 0 0 1 ${wide - size / 2} ${far}H${size / 2}A${r} ${r} 0 0 1 ${size / 2} ${near}H${wide / 2}`;
}

/** Where a brush is after going `done` (0 to 1) of the way round that frame, from its start. */
export function alongSquare(done: number, side: number) {
  "worklet";
  const half = side / 2;
  const gone = done * 4 * side;
  if (gone <= half) return { x: gone, y: 0 };
  if (gone <= half + side) return { x: half, y: gone - half };
  if (gone <= half + 2 * side) return { x: 2 * side - gone, y: side };
  if (gone <= half + 3 * side) return { x: -half, y: half + 3 * side - gone };
  return { x: gone - 4 * side, y: 0 };
}
