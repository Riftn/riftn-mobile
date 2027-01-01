export interface DesoArchiveSource {
  postHash: string;
  originalDate: string;
  sourceUrl: string;
  images: string[];
  video?: string;
  videoKind?: 'direct' | 'stream';
  sourceLinkOnly: boolean;
}
function publicUrl(value: unknown): URL | undefined {
  if (typeof value !== 'string' || value.length > 2048) return;
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.username && !url.password && !url.port && !url.search && !url.hash) return url;
  } catch { /* Invalid metadata is link-only. */ }
}
export function archiveImage(value: unknown): string | undefined {
  const url = publicUrl(value);
  return url && ['images.deso.org','images.bitclout.com','images.deso.com'].includes(url.hostname) &&
    /^\/[A-Za-z0-9._/-]+\.(?:jpg|jpeg|png|gif|webp)$/i.test(url.pathname) ? url.href : undefined;
}
export function archiveVideo(value: unknown, kind: unknown): string | undefined {
  const url = publicUrl(value);
  if (!url) return;
  if (kind === 'stream' && (
    (url.hostname === 'iframe.videodelivery.net' && /^\/[a-f0-9]{32}$/i.test(url.pathname)) ||
    (/^customer-[a-z0-9]+\.cloudflarestream\.com$/i.test(url.hostname) && /^\/[a-f0-9]{32}\/iframe$/i.test(url.pathname))
  )) return url.href;
  if (kind === 'direct' && ['video.deso.org','videos.deso.org','video.deso.com','videos.deso.com'].includes(url.hostname) &&
    /^\/[A-Za-z0-9._/-]+\.mp4$/i.test(url.pathname)) return url.href;
}
export function archiveOriginal(hash: unknown): string | undefined {
  return typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash) ? 'https://diamondapp.com/posts/' + hash : undefined;
}
