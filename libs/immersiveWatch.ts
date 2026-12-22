/** Keep explicit Shorts in their viewer, even with missing dimensions. */
export function opensWatchPage(theme: string, type: string, aspect?: number) {
  return theme === "immersive" && type === "video" && (aspect == null || aspect >= 1);
}

/** Classify the displayed frame after rotation metadata, never the poster or duration. */
export function immersiveWatchTop(theme: string, width: number, height: number, videoWidth: number, videoHeight: number, safeTop: number) {
  if (theme !== "immersive" || width >= 640 || width >= height || videoHeight <= 0 || videoWidth <= videoHeight) return null;
  return Math.max(0, safeTop);
}
