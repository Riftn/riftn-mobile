/** Narrow phone feeds fill the column. A wide player shows the entire
 * picture, including while the native surface is waiting for a track size. */
export function feedVideoFit(windowWidth: number, postPage: boolean | undefined, ratio: number | null | undefined, width: number, height: number, inlinePostCard = false): "contain" | "cover" {
  if (inlinePostCard && windowWidth < 768) return ratio != null && ratio >= 1 ? "contain" : "cover";
  if (!postPage) return windowWidth >= 768 ? "contain" : "cover";
  // Ignore encoding and pixel rounding differences in an opened post.
  return ratio != null && width > 0 && height > 0 && Math.abs(ratio * height / width - 1) < 0.02
    ? "cover" : "contain";
}

/** Tall cards keep their footprint when the transport appears. A square or
 * landscape poster needs only its natural height until the strip mounts.
 * A null cap keeps the existing aspect-sized tablet and music columns. */
export function feedVideoHeights(width: number, aspect: number, cap: number | null, stripHeight: number, stripVisible: boolean) {
  const pictureBottom = stripVisible ? stripHeight : 0;
  const reserved = aspect < 1 ? stripHeight : pictureBottom;
  const frameHeight = cap === null ? width / aspect : Math.min(width / aspect + reserved, cap);
  return { frameHeight, pictureHeight: frameHeight - pictureBottom, pictureBottom };
}

/** Size the native surface from the upright display ratio before it rotates. */
export function feedVideoBox(ratio: number | null | undefined, frameWidth: number, height: number, fit: "contain" | "cover") {
  if (!ratio || !Number.isFinite(ratio) || ratio <= 0 || !(frameWidth > 0) || !(height > 0)) return null;
  const width = fit === "contain" ? Math.min(frameWidth, height * ratio) : Math.max(frameWidth, height * ratio);
  const pictureHeight = width / ratio;
  return { position: "absolute" as const, width, height: pictureHeight, left: (frameWidth - width) / 2, top: (height - pictureHeight) / 2 };
}
