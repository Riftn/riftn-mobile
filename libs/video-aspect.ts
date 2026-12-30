/**
 * The clip's width/height as the backend probed it at upload (`videoInfo`),
 * so a feed card reserves the right frame before its poster or player has
 * measured anything. Undefined when the post carries no usable size.
 *
 * Legacy sizes can be sideways. From v3 the dimensions include rotation
 * and are safe to use even when the creator picked a different cover.
 */
export function storedVideoAspect(info: unknown): number | undefined {
  if (!info || typeof info !== 'object') return undefined;
  const { w, h } = info as { w?: unknown; h?: unknown };
  if (typeof w !== 'number' || typeof h !== 'number' || !(w > 0) || !(h > 0)) return undefined;
  const ratio = w / h;
  return Number.isFinite(ratio) && ratio > 0 ? ratio : undefined;
}

/** A camera rotation flag has already been applied to these dimensions. */
export function storedVideoSizeShown(info: unknown): boolean {
  const version = (info as { v?: unknown } | null)?.v;
  return typeof version === 'number' && version >= 3 && storedVideoAspect(info) !== undefined;
}
