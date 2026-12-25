/**
 * Songs from Audius sit behind two redirects (api -> content node -> signed
 * storage link). A media element walks them on every load, so a tapped song
 * spent most of its wait on hops, not on audio. Resolving the final link
 * ahead of time (two tiny requests while the post comes into view) lets the
 * player go straight to the file.
 *
 * Anything that is not an Audius stream is returned as it is.
 */

const AUDIUS_STREAM = /^https:\/\/api\.audius\.co\/v1\/tracks\/[^/?#]+\/stream\b/i;
/** Content node links carry their own signature; keep them for a while. */
const NODE_TTL = 8 * 60_000;
/** Signed storage links say when they expire; stop using them well before. */
const EXPIRY_MARGIN = 2 * 60_000;

type Entry = { url: string; until: number };
const cache = new Map<string, Entry>();
const pending = new Map<string, Promise<string>>();

const splitHash = (url: string): [string, string] => {
  const at = url.indexOf("#");
  return at < 0 ? [url, ""] : [url.slice(0, at), url.slice(at)];
};

export const isRedirectedStream = (url: string | undefined | null): url is string => !!url && AUDIUS_STREAM.test(url);

/** When a signed storage link stops working, from its X-Amz-Date + X-Amz-Expires. */
export function signedLinkExpiry(url: string, now = Date.now()): number {
  try {
    const params = new URL(url).searchParams;
    const date = params.get("X-Amz-Date");
    const seconds = Number(params.get("X-Amz-Expires"));
    const match = date && /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})Z$/.exec(date);
    if (match && Number.isFinite(seconds) && seconds > 0) {
      const [, y, mo, d, h, mi, s] = match.map(Number);
      return Date.UTC(y, mo - 1, d, h, mi, s) + seconds * 1000;
    }
  } catch { /* not a URL we understand */ }
  return now + NODE_TTL;
}

/** The direct link if one is ready, else undefined. Never waits. */
export function directStreamUrl(url: string | undefined | null): string | undefined {
  if (!url) return undefined;
  if (!isRedirectedStream(url)) return url;
  const [base, hash] = splitHash(url);
  const hit = cache.get(base);
  if (!hit || hit.until <= Date.now()) return undefined;
  return hit.url + hash;
}

/** A link that went bad in a player (expired, refused): resolve again next time. */
export function forgetDirectStream(url: string | undefined | null): void {
  if (url) cache.delete(splitHash(url)[0]);
}

async function resolve(base: string): Promise<string> {
  const sep = base.includes("?") ? "&" : "?";
  const answer = await fetch(`${base}${sep}no_redirect=true`, { credentials: "omit" });
  if (!answer.ok) throw new Error(`stream ${answer.status}`);
  const node = (await answer.json() as { data?: unknown }).data;
  if (typeof node !== "string" || !/^https:\/\//i.test(node)) throw new Error("no stream link");
  cache.set(base, { url: node, until: Date.now() + NODE_TTL });
  try {
    // One byte is enough to learn where the node sends players.
    const probe = await fetch(node, { headers: { Range: "bytes=0-0" }, credentials: "omit" });
    if ((probe.ok || probe.status === 206) && /^https:\/\//i.test(probe.url) && probe.url !== node) {
      const until = signedLinkExpiry(probe.url) - EXPIRY_MARGIN;
      if (until > Date.now()) {
        cache.set(base, { url: probe.url, until });
        return probe.url;
      }
    }
  } catch { /* the node link still saves a hop */ }
  return node;
}

/** The direct link, resolving it if needed. Falls back to the link as given. */
export function resolveStreamUrl(url: string): Promise<string> {
  if (!isRedirectedStream(url)) return Promise.resolve(url);
  const ready = directStreamUrl(url);
  if (ready) return Promise.resolve(ready);
  const [base, hash] = splitHash(url);
  let job = pending.get(base);
  if (!job) {
    job = resolve(base).catch(() => base).finally(() => pending.delete(base));
    pending.set(base, job);
  }
  return job.then(direct => direct + hash);
}

export function resetDirectStreamsForTest(): void {
  cache.clear();
  pending.clear();
}
