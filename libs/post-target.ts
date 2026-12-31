export type PostTarget = { tokenId: string } | { newPostId: string } | { slug: string };

export function validPostId(value: unknown): string | null {
  const raw = String(value ?? '');
  const id = Number(raw);
  return /^\d+$/.test(raw) && Number.isSafeInteger(id) && id > 0 ? String(id) : null;
}

export function parsePostTarget(input: string): PostTarget | null {
  const raw = input.trim();
  if (/^\d+$/.test(raw)) {
    const tokenId = validPostId(raw);
    return tokenId ? { tokenId } : null;
  }
  try {
    const url = new URL(raw.startsWith('/') ? raw : /^https?:\/\//i.test(raw) ? raw : 'https://' + raw, 'https://riftn.com');
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password || url.port ||
        !['riftn.com','www.riftn.com','dehub.io','www.dehub.io','legacy.dehub.io'].includes(url.hostname.toLowerCase())) return null;
    const path = url.pathname.match(/^\/(?:app\/)?(post|posts|video|newpost)\/([^/]+)\/?$/);
    if (!path) return null;
    const key = decodeURIComponent(path[2]);
    const id = validPostId(key);
    if (path[1] === 'newpost') return id ? { newPostId: id } : null;
    if (id) return { tokenId: id };
    if (/^\d+$/.test(key) || !/^[\p{L}\p{N}_-][\p{L}\p{N}\p{M}_.-]{0,254}$/u.test(key)) return null;
    return { slug: key };
  } catch {
    return null;
  }
}

export function postIdFromInput(raw: string): number | null {
  const target = parsePostTarget(raw);
  return target && 'tokenId' in target ? Number(target.tokenId) : null;
}
