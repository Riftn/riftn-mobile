/**
 * Where uploaded media lives. Files answer on two addresses: the storage
 * provider's CDN host and our own media.riftn.com. New links are built on
 * MEDIA_BASE; a link that arrives on either address is ours all the same.
 * Same addresses as web's src/lib/api/cdn-base.ts.
 */
export const SPACES_MEDIA_BASE = "https://dehubcdn.ams3.cdn.digitaloceanspaces.com/";
export const RIFTN_MEDIA_BASE = "https://media.riftn.com/";
export const MEDIA_BASE: string = SPACES_MEDIA_BASE;

/** The file's path when the URL is on one of our media addresses. */
export function ownMediaPath(url: string | null | undefined): string | undefined {
  const base = url && [RIFTN_MEDIA_BASE, SPACES_MEDIA_BASE].find((b) => url.startsWith(b));
  return base ? url.slice(base.length) : undefined;
}

/** Leave signatures and other host-specific parameters intact. */
export function copiedDmVideoUrl(url: string): string {
  const path = ownMediaPath(url);
  return path && /^dm-videos\/[\w.-]+\.mp4$/i.test(path) ? RIFTN_MEDIA_BASE + path : url;
}
