/** The whole screen with one rounded box left out, as an even-odd SVG path. */
export function heldShapePath(screenW: number, screenH: number, box: { x: number; y: number; width: number; height: number; radius: number }): string {
  const { x, y, width: w, height: h } = box;
  const r = Math.max(0, Math.min(box.radius, w / 2, h / 2));
  const corner = (dx: number, dy: number) => `a${r} ${r} 0 0 1 ${dx} ${dy}`;
  return `M0 0H${screenW}V${screenH}H0Z`
    + `M${x + r} ${y}h${w - 2 * r}${corner(r, r)}v${h - 2 * r}${corner(-r, r)}h${2 * r - w}${corner(-r, -r)}v${2 * r - h}${corner(r, -r)}Z`;
}
