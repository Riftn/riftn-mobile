/** The picture a media window opens on, painted on the stage while it comes up. */
export function mediaHandoffThumb(params: any): string | null {
  const pick = (value: unknown) => (typeof value === 'string' && value ? value : null);
  if (!params) return null;
  const direct = pick(params.initialThumbnail);
  if (direct) return direct;
  const index = typeof params.initialIndex === 'number' ? params.initialIndex : 0;
  if (Array.isArray(params.images)) {
    const image = params.images[index] ?? params.images[0];
    return pick(typeof image === 'string' ? image : image?.uri ?? image?.url);
  }
  if (Array.isArray(params.initialItems)) {
    const item = params.initialItems[index] ?? params.initialItems[0];
    return pick(item?.imageUrls?.[0]) ?? pick(item?.imageUrl) ?? pick(item?.thumbnail) ?? pick(item?.thumbnailUrl);
  }
  return null;
}
