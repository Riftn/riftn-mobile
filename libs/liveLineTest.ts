/**
 * Can this line carry the full picture?
 * =====================================
 * A viewer on the light copy only goes back to the full stream when one of its
 * real segments arrives in well under the time it plays for. Going back on a
 * guess froze the live for many seconds, over and over, on a slow line.
 */

/** A segment must arrive in this share of its own length. */
const SPARE = 0.5;
/** Playlists on a good line answer long before this. */
const LIST_MS = 3_000;

async function read<T>(url: string, ms: number, body: (response: Response) => Promise<T>): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms);
  try {
    const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    if (!response.ok) throw new Error(String(response.status));
    return await body(response);
  } finally {
    clearTimeout(timer);
  }
}

const text = (response: Response) => response.text();
const lines = (list: string) => list.split('\n').map((line) => line.trim());

/** The newest whole segment of a playlist, and how long it plays. */
export function lastSegment(list: string): { uri: string; seconds: number } | null {
  let found: { uri: string; seconds: number } | null = null;
  let seconds = 0;
  for (const line of lines(list)) {
    if (line.startsWith('#EXTINF:')) seconds = parseFloat(line.slice(8));
    else if (line && !line.startsWith('#') && seconds > 0) {
      found = { uri: line, seconds };
      seconds = 0;
    }
  }
  return found;
}

/** Fetches one full-quality segment of the live `lightUrl` is a copy of. False when in doubt. */
export async function carriesFullPicture(lightUrl: string): Promise<boolean> {
  const base = lightUrl.replace(/-lo\/[^/]*$/, '/');
  if (base === lightUrl) return false;
  try {
    const video = lines(await read(`${base}index.m3u8`, LIST_MS, text)).find((line) => line && !line.startsWith('#'));
    if (!video) return false;
    const segment = lastSegment(await read(base + video, LIST_MS, text));
    if (!segment) return false;
    // Given up on the moment it is too slow, so a slow line is not kept busy.
    await read(base + segment.uri, segment.seconds * SPARE * 1000, (response) => response.arrayBuffer());
    return true;
  } catch {
    return false;
  }
}
