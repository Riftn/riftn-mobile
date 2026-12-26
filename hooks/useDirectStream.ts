import { useEffect, useState } from "react";
import { directStreamUrl, isRedirectedStream, resolveStreamUrl } from "../libs/streamDirect";

/** Wait this long for a direct link before loading through the redirects. */
const RESOLVE_WAIT_MS = 1500;

/**
 * A song link a player can load without the redirect hops. Undefined for a
 * moment while it resolves (slides resolve before they are reached); after
 * RESOLVE_WAIT_MS the link as given. Once a link is handed out it stays, so a
 * player is never moved to a new source mid-load.
 */
export function useDirectStream(url: string | undefined): string | undefined {
  const [state, setState] = useState<{ for?: string; value?: string }>(() => ({ for: url, value: directStreamUrl(url) }));
  useEffect(() => {
    if (!url || !isRedirectedStream(url)) return;
    let live = true;
    const settle = (value: string) => { if (live) setState(prev => (prev.for === url && prev.value ? prev : { for: url, value })); };
    const ready = directStreamUrl(url);
    if (ready) { settle(ready); return () => { live = false; }; }
    const fallback = setTimeout(() => settle(url), RESOLVE_WAIT_MS);
    void resolveStreamUrl(url).then(settle);
    return () => { live = false; clearTimeout(fallback); };
  }, [url]);
  if (!url || !isRedirectedStream(url)) return url;
  return state.for === url ? state.value : directStreamUrl(url);
}
