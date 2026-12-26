/**
 * Picture shapes sent by the API (`imageSizes: [{ f, w, h }]`, `f` being the
 * file name). A photo card reads its shape from here on first paint, so it
 * never draws square and then resizes once the file arrives.
 */
const MAX_HINTS = 4000;
const ratios = new Map<string, number>();

interface SizedPost { imageSizes?: unknown }

function note(post: unknown): void {
  const sizes = (post as SizedPost | null)?.imageSizes;
  if (!Array.isArray(sizes)) return;
  for (const size of sizes) {
    const { f, w, h } = (size || {}) as { f?: unknown; w?: unknown; h?: unknown };
    if (typeof f !== 'string' || typeof w !== 'number' || typeof h !== 'number' || !(w > 0) || !(h > 0)) continue;
    if (ratios.size >= MAX_HINTS && !ratios.has(f)) ratios.delete(ratios.keys().next().value!);
    ratios.set(f, w / h);
  }
}

function noteEach(value: unknown, depth: number): void {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const entry of value) noteEach(entry, depth);
    return;
  }
  note(value);
  if (depth <= 0) return;
  // Lists of posts and the post a post quotes sit one or two levels down.
  for (const child of Object.values(value as Record<string, unknown>)) {
    if (child && typeof child === 'object') noteEach(child, depth - 1);
  }
}

/** Remember every picture shape found in an API response. */
export function noteImageSizes(response: unknown): void {
  try { noteEach(response, 3); } catch { /* Hints are optional. */ }
}

/** A ready-made smaller copy (`11353-1.jpg.w800.webp`) has the shape of the picture it was made from. */
const COPY_SUFFIX = /\.w\d+\.webp$/i;

function fileName(url: string): string {
  const path = url.split(/[?#]/, 1)[0];
  return path.slice(path.lastIndexOf('/') + 1).replace(COPY_SUFFIX, '');
}

/** Width / height of a feed picture, when the API has told us. */
export function hintedImageRatio(url?: string | null): number | undefined {
  return url && ratios.size ? ratios.get(fileName(url)) : undefined;
}

/** Photos that can be on screen the moment a fresh feed is drawn. */
const FIRST_POSTS = 3;
const FIRST_PHOTOS = 3;
const SHAPE_WAIT_MS = 300;

/**
 * A post a few seconds old arrives before the server has measured its photos,
 * so its card was drawn small and then grew over the post under it. The first
 * few are measured here, before the fresh feed is shown.
 */
export async function settleNewPhotoShapes(
  posts: readonly unknown[], measure: (url: string) => Promise<number | undefined>, waitMs = SHAPE_WAIT_MS,
): Promise<void> {
  const first = posts.slice(0, FIRST_POSTS);
  noteImageSizes(first);
  const urls = first.flatMap(post => {
    const { postType, imageUrls } = (post ?? {}) as { postType?: unknown; imageUrls?: unknown };
    return postType === 'feed-images' && Array.isArray(imageUrls) ? imageUrls.slice(0, FIRST_PHOTOS) : [];
  }).filter((url): url is string => typeof url === 'string' && !!url && !hintedImageRatio(url));
  if (!urls.length) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all(urls.map(async url => {
      const ratio = await measure(url).catch(() => undefined);
      if (ratio && !hintedImageRatio(url)) noteImageSizes([{ imageSizes: [{ f: fileName(url), w: ratio, h: 1 }] }]);
    })),
    new Promise<void>(resolve => { timer = setTimeout(resolve, waitMs); }),
  ]);
  if (timer) clearTimeout(timer);
}
