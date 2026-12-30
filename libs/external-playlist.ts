/** Only public, stable playlist addresses. No credentials or signed query strings. */
export function externalPlaylist(input: unknown): string | null {
  if (typeof input !== 'string' || input.length > 2048) return null;
  const raw = input.trim();
  if (!/^https:\/\/[a-z0-9.-]+(?:\/[^\\?#\s]*)?$/i.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i.test(url.hostname)
      || /\.(local|localhost|internal|lan|home|arpa|invalid|test)$/i.test(url.hostname)) return null;
    if (url.pathname === '/') url.pathname = '/hls/stream.m3u8';
    return url.pathname.endsWith('.m3u8') ? url.href : null;
  } catch {
    return null;
  }
}

export async function checkPlaylist(url: string): Promise<void> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await fetch(url, { credentials: 'omit', signal: controller.signal });
    if (!response.ok || Number(response.headers.get('content-length')) > 1048576) throw new Error();
    const body = (await response.text()).trim();
    if (!body.startsWith('#EXTM3U') || !/#EXT(?:INF:|-X-STREAM-INF:)/.test(body) || body.includes('#EXT-X-ENDLIST')) throw new Error();
  } catch {
    throw new Error('Start the stream first and check that the public HLS playlist allows cross-origin playback.');
  } finally {
    clearTimeout(timeout);
  }
}
