/** Keep in sync with web src/lib/comment-image-links.ts. */
import { extractShareUrls } from './rich-links';

/** Picture links a comment shows as thumbnails instead of a link card. */
const IMAGE_PATH = /\.(jpe?g|png|gif|webp|avif)$/i;

/** A long list of links stays a list; only the first few become pictures. */
export const MAX_COMMENT_TEXT_IMAGES = 4;

export function isImageLink(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    return IMAGE_PATH.test(decodeURIComponent(parsed.pathname));
  } catch {
    return false;
  }
}

/** The picture links in a comment's text, in order, without repeats or the attached image. */
export function commentTextImageUrls(text: string | null | undefined, attached?: string | null): string[] {
  if (!text) return [];
  const out: string[] = [];
  for (const url of extractShareUrls(text)) {
    if (url === attached || out.includes(url) || !isImageLink(url)) continue;
    out.push(url);
    if (out.length >= MAX_COMMENT_TEXT_IMAGES) break;
  }
  return out;
}
