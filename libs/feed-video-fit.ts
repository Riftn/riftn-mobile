/** Fill feed previews at every width. Opened posts keep the whole picture. */
export function feedVideoFit(postPage: boolean | undefined, ratio: number | null | undefined, width: number, height: number): "contain" | "cover" {
  if (!postPage) return "cover";
  // Ignore encoding and pixel rounding differences in an opened post.
  return ratio != null && width > 0 && height > 0 && Math.abs(ratio * height / width - 1) < 0.02
    ? "cover" : "contain";
}

/** Size the native surface from the upright display ratio before it rotates. */
export function feedVideoBox(ratio: number | null | undefined, frameWidth: number, height: number, fit: "contain" | "cover") {
  if (!ratio || !Number.isFinite(ratio) || ratio <= 0 || !(frameWidth > 0) || !(height > 0)) return null;
  const width = fit === "contain" ? Math.min(frameWidth, height * ratio) : Math.max(frameWidth, height * ratio);
  const pictureHeight = width / ratio;
  return { position: "absolute" as const, width, height: pictureHeight, left: (frameWidth - width) / 2, top: (height - pictureHeight) / 2 };
}
