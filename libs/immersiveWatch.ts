/** Classify the displayed frame after rotation metadata, never the poster or duration. */
export function immersiveWatchTop(theme: string, width: number, height: number, videoWidth: number, videoHeight: number, safeTop: number) {
  if (theme !== "immersive" || width >= 640 || width >= height || videoHeight <= 0 || videoWidth <= videoHeight) return null;
  return Math.max(0, safeTop);
}
