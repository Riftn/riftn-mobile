/** Narrow phone feeds fill the column. A wide player shows the entire
 * picture, including while the native surface is waiting for a track size. */
export function feedVideoFit(windowWidth: number, postPage: boolean | undefined, ratio: number | null | undefined, width: number, height: number, inlinePostCard = false): "contain" | "cover" {
  if (inlinePostCard && windowWidth < 768) return "cover";
  if (!postPage) return windowWidth >= 768 ? "contain" : "cover";
  // Ignore encoding and pixel rounding differences in an opened post.
  return ratio != null && width > 0 && height > 0 && Math.abs(ratio * height / width - 1) < 0.02
    ? "cover" : "contain";
}

/** Keep the outer card stable while the poster gives way to the player.
 * Only a visible transport strip takes space away from the picture.
 * A null cap keeps the existing aspect-sized tablet and music columns. */
export function feedVideoHeights(width: number, aspect: number, cap: number | null, stripHeight: number, stripVisible: boolean) {
  const frameHeight = cap === null ? width / aspect : Math.min(width / aspect + stripHeight, cap);
  const pictureBottom = stripVisible ? stripHeight : 0;
  return { frameHeight, pictureHeight: frameHeight - pictureBottom, pictureBottom };
}

/** Size the native surface from the upright display ratio before it rotates. */
export function feedVideoBox(ratio: number | null | undefined, frameWidth: number, height: number, fit: "contain" | "cover") {
  if (!ratio || !Number.isFinite(ratio) || ratio <= 0 || !(frameWidth > 0) || !(height > 0)) return null;
  const width = fit === "contain" ? Math.min(frameWidth, height * ratio) : Math.max(frameWidth, height * ratio);
  const pictureHeight = width / ratio;
  return { position: "absolute" as const, width, height: pictureHeight, left: (frameWidth - width) / 2, top: (height - pictureHeight) / 2 };
}
