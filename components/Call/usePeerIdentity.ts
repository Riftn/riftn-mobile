import { useEffect, useState } from "react";
import { getAccountSummaries, type AccountSummary } from "../../services/user.service";

export interface PeerIdentity {
  name: string;
  avatarUrl: string | null;
}

type Resolved = PeerIdentity & { address: string };

function shorten(address: string): string {
  return address ? `${address.slice(0, 6)}...${address.slice(-4)}` : "";
}

// Answers are remembered for the session. One person is drawn in several
// places at once (tile, stage, name chip, mini player) and town hall mounts the
// stage again for every new speaker; each of those used to ask the server
// itself and show the short address until it answered.
const known = new Map<string, { identity: Resolved; at: number }>();
const KNOWN_MAX = 300;
/** A remembered answer this recent is not asked for again; an older one shows at once and is refreshed. */
const FRESH_MS = 60_000;

const inFlight = new Map<string, Promise<Resolved | null>>();
let batch: string[] = [];
let batchRequest: Promise<Map<string, AccountSummary>> | null = null;

/** Everyone asked for in the same tick goes out as one request: a grid of tiles mounts together. */
function requestSummary(address: string): Promise<Map<string, AccountSummary>> {
  batch.push(address);
  if (!batchRequest) {
    batchRequest = Promise.resolve().then(() => {
      const addresses = batch;
      batch = [];
      batchRequest = null;
      return getAccountSummaries(addresses).then((summaries) => {
        const byAddress = new Map<string, AccountSummary>();
        for (const summary of summaries) byAddress.set(summary.address.toLowerCase(), summary);
        return byAddress;
      });
    });
  }
  return batchRequest;
}

function resolvePeer(address: string): Promise<Resolved | null> {
  const running = inFlight.get(address);
  if (running) return running;
  const request = requestSummary(address)
    .then((byAddress): Resolved | null => {
      const summary = byAddress.get(address);
      if (!summary) return null;
      const name = summary.username
        ? `@${summary.username}`
        : summary.displayName || shorten(address);
      const identity: Resolved = { address, name, avatarUrl: summary.avatarImageUrl === "default-avatar" ? null : summary.avatarImageUrl || null };
      known.delete(address);
      known.set(address, { identity, at: Date.now() });
      if (known.size > KNOWN_MAX) {
        const oldest = known.keys().next();
        if (!oldest.done) known.delete(oldest.value);
      }
      return identity;
    })
    .finally(() => { inFlight.delete(address); });
  inFlight.set(address, request);
  return request;
}

/**
 * Resolves the other side of a call to a username and avatar.
 *
 * The call screens used to carry a `// TODO: fetch username` and showed a
 * truncated wallet address for the whole call. `/account_info/batch` needs no
 * auth and takes one address happily, so there is no reason to answer a ringing
 * phone with `0x1234...abcd`. The shortened address stays as the fallback while
 * the request is in flight and if it fails.
 */
export function usePeerIdentity(peerAddress: string): PeerIdentity {
  const address = peerAddress.toLowerCase();
  const [identity, setIdentity] = useState<Resolved | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!address) return;
    const remembered = known.get(address);
    if (remembered && Date.now() - remembered.at < FRESH_MS) return;

    resolvePeer(address)
      .then((resolved) => {
        if (cancelled || !resolved) return;
        setIdentity(resolved);
      })
      .catch(() => {
        /* the shortened address is a fine answer */
      });

    return () => {
      cancelled = true;
    };
  }, [address]);

  if (identity?.address === address) return identity;
  return known.get(address)?.identity ?? { name: shorten(peerAddress), avatarUrl: null };
}

export default usePeerIdentity;
