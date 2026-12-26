const shape = require("../../libs/jsx/shape") as { isSquaring: () => boolean };

/** Whether the theme squares every corner (Minimal, War). Drawn rings have to follow it themselves. */
export const isSquaring = () => shape.isSquaring();

/** A square frame drawn from the middle of its top edge, clockwise. */
export function squareFrame(size: number, width: number) {
  const near = width / 2;
  const far = size - near;
  return `M${size / 2} ${near}H${far}V${far}H${near}V${near}H${size / 2}`;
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
