// Leave the preceding filter visible when the selected label fits beside it.
export function immersiveTabOffset(leading: number, x: number, width: number, viewport: number) {
  const available = Math.max(0, viewport - width);
  return Math.max(0, leading + x - Math.min(48, available));
}
