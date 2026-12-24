/** Keep explicit Shorts in their viewer, even with missing dimensions. */
export function opensWatchPage(theme: string, type: string, aspect?: number) {
  return theme === "immersive" && type === "video" && (aspect == null || aspect >= 1);
}

/** The picture's top when it sits in the middle of a frame, never under the status bar unless it has to be. */
export function middleTop(frameHeight: number, pictureHeight: number, safeTop: number) {
  "worklet";
  const room = Math.max(0, frameHeight - pictureHeight);
  return Math.max(Math.min(safeTop, room), room / 2);
}

/** Classify the displayed frame after rotation metadata, never the poster or duration. */
export function immersiveWatchTop(theme: string, width: number, height: number, videoWidth: number, videoHeight: number, safeTop: number) {
  if (theme !== "immersive" || width >= 640 || width >= height || videoHeight <= 0 || videoWidth <= videoHeight) return null;
  return middleTop(height, width * videoHeight / videoWidth, Math.max(0, safeTop));
}
