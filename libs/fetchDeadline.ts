/**
 * An end to every wait on the network.
 *
 * On Android, React Native sends requests with no time limit at all. When the
 * signal drops without the phone noticing, fetch stays pending for good, and
 * so does the button, spinner or sheet waiting on it, with nothing to do but
 * close the app. iPhones end such a request by themselves after a minute.
 *
 * Past the limit the request fails with the same error a lost connection
 * gives, which every caller already handles. A caller with its own signal
 * keeps its own limit. File uploads have none: they take as long as the file.
 */
export const READ_DEADLINE_MS = 60_000;
// Longer than our slowest server work (edge functions are stopped at 150 s).
export const SEND_DEADLINE_MS = 180_000;

function carriesFile(body: unknown): boolean {
  return (typeof FormData !== "undefined" && body instanceof FormData) ||
    (typeof Blob !== "undefined" && body instanceof Blob) ||
    body instanceof ArrayBuffer ||
    ArrayBuffer.isView(body);
}

export function withDeadline(baseFetch: typeof fetch): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : null;
    if (!url || !/^https?:/i.test(url) || init?.signal || carriesFile(init?.body)) return baseFetch(input, init);

    const method = (init?.method || "GET").toUpperCase();
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, method === "GET" || method === "HEAD" ? READ_DEADLINE_MS : SEND_DEADLINE_MS);
    try {
      return await baseFetch(input, { ...init, signal: controller.signal });
    } catch (err) {
      if (timedOut) throw new TypeError("Network request timed out");
      throw err;
    } finally {
      clearTimeout(timer);
    }
  };
}

let installed = false;

export function installFetchDeadline(): void {
  if (installed) return;
  installed = true;
  globalThis.fetch = withDeadline(globalThis.fetch);
}

installFetchDeadline();
