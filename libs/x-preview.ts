/**
 * X post previews
 * ===============
 * X answers our crawler with its empty app shell: the title "X", no text and no
 * picture. A post with an X link then showed a grey "twitter.com" box. X's own
 * oEmbed still gives the author and the words, so X links are read from there
 * and the crawl is only the fallback, much like YouTube and
 * Spotify links. Web runs the same rule (src/lib/x-preview.ts).
 */
import type { LinkPreviewData } from './link-preview';

/** The post id in an x.com or twitter.com status link. */
export function parseXPostId(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
    const host = parsed.hostname.toLowerCase().replace(/^(www\.|m\.|mobile\.)/, '');
    if (host !== 'x.com' && host !== 'twitter.com') return null;
    const match = /^\/(?:i\/(?:web\/)?|[A-Za-z0-9_]{1,15}\/)status(?:es)?\/(\d{1,20})(?:\/|$)/.exec(parsed.pathname);
    return match ? match[1] : null;
  } catch {
    return null;
  }
}

/** A crawl that only read X's shell page, not the post. */
export function isBareXPreview(preview: LinkPreviewData | null | undefined): boolean {
  return !preview || /^(?:x|twitter|x\.com|twitter\.com)$/i.test(preview.title.trim());
}

/** The post's words out of the oEmbed markup, without X's own short links. */
export function xPostText(html: string, decode: (text: string) => string): string {
  const body = /<p\b[^>]*>([\s\S]*?)<\/p>/i.exec(html)?.[1] ?? '';
  const plain = body.replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]*>/g, '');
  return decode(plain)
    .replace(/(?:https?:\/\/t\.co|pic\.(?:twitter|x)\.com)\/\w+/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The crawl, filled in from X's oEmbed. Null when the post is gone or private. */
export async function fetchXPreview(url: string, id: string, decode: (text: string) => string): Promise<LinkPreviewData | null> {
  try {
    const post = encodeURIComponent(`https://x.com/i/status/${id}`);
    const res = await fetch(`https://publish.x.com/oembed?omit_script=1&dnt=1&url=${post}`);
    if (!res.ok) return null;
    const data = await res.json();
    const author = typeof data?.author_name === 'string' ? data.author_name.trim() : '';
    const handle = /^https:\/\/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})$/.exec(String(data?.author_url ?? ''))?.[1];
    const text = xPostText(typeof data?.html === 'string' ? data.html : '', decode);
    const by = author && handle ? `${author} (@${handle})` : author || (handle ? `@${handle}` : '');
    if (!text && !by) return null;
    return {
      url,
      title: text || by,
      description: text ? by : '',
      image: null,
      siteName: handle ? `@${handle} · X` : 'X',
    };
  } catch {
    return null;
  }
}

/** Name, handle and words of an X post preview. Null when only the shell page was read. */
export function xPostParts(preview: LinkPreviewData): { name: string; handle: string; text: string } | null {
  const handle = /^(@[A-Za-z0-9_]{1,15}) · X$/.exec(preview.siteName ?? '')?.[1];
  if (!handle) return null;
  const by = preview.description || preview.title;
  const tail = ` (${handle})`;
  return {
    name: by.endsWith(tail) ? by.slice(0, -tail.length) : by,
    handle,
    text: preview.description ? preview.title : '',
  };
}
