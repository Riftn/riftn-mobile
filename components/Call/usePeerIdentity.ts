import { useEffect, useState } from "react";
import { getAccountSummaries, type AccountSummary } from "../../services/user.service";
import { personHandle, personName, someone } from "../../libs/person-name";
import { getAvatarUrl } from "../../libs/misc";
import { storage } from "../../libs/storage";

export interface PeerIdentity {
  name: string;
  avatarUrl: string | null;
}

type Resolved = PeerIdentity & { address: string };

/**
 * Names seen on earlier calls, kept on the phone. A call that cold-starts the
 * app (a push on the lock screen) used to show the caller's wallet address
 * until the network answered, or for the whole call when it did not.
 */
const SAVED_KEY = "call-peer-names-v1";
const SAVED_MAX = 200;
function readSaved(): Record<string, PeerIdentity> {
  try { return JSON.parse(storage.getString(SAVED_KEY) || "{}") as Record<string, PeerIdentity>; } catch { return {}; }
}
function save(address: string, identity: PeerIdentity): void {
  try {
    const saved = readSaved();
    delete saved[address];
    saved[address] = { name: identity.name, avatarUrl: identity.avatarUrl };
    const keys = Object.keys(saved);
    for (const key of keys.slice(0, Math.max(0, keys.length - SAVED_MAX))) delete saved[key];
    storage.set(SAVED_KEY, JSON.stringify(saved));
  } catch { /* the network answer still shows */ }
}
function peerAvatar(path?: string | null): string | null {
  if (!path || path === "default-avatar") return null;
  const url = getAvatarUrl(path, 0);
  return url === "default-avatar" ? null : url;
}

function savedIdentity(address: string): PeerIdentity | null {
  const entry = address ? readSaved()[address] : undefined;
  return entry?.name ? { ...entry, avatarUrl: peerAvatar(entry.avatarUrl) } : null;
}
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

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

/** A failed lookup (a slow network as the app wakes for a call) is asked again twice. */
async function summaryWithRetry(address: string): Promise<Map<string, AccountSummary>> {
  for (let attempt = 0; ; attempt++) {
    try { return await requestSummary(address); } catch (error) {
      if (attempt >= 2) throw error;
      await wait(1500 * (attempt + 1));
    }
  }
}

function resolvePeer(address: string): Promise<Resolved | null> {
  const running = inFlight.get(address);
  if (running) return running;
  const request = summaryWithRetry(address)
    .then((byAddress): Resolved | null => {
      const summary = byAddress.get(address);
      if (!summary) return null;
      // Same rule as everywhere a person shows: name, then @handle, never the wallet.
      const name = personName({ displayName: summary.displayName }, "") || personHandle(summary) || someone();
      const identity: Resolved = { address, name, avatarUrl: peerAvatar(summary.avatarImageUrl) };
      known.delete(address);
      known.set(address, { identity, at: Date.now() });
      save(address, identity);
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
 * Whoever starts the call from a chat already knows who it is: the call opened
 * on "Someone" and a stand-in letter until the server had answered.
 */
export function introducePeer(peerAddress: string, name: string, avatarPath?: string | null): void {
  const address = peerAddress.toLowerCase();
  if (!address || !name || known.has(address)) return;
  // Old on purpose, so the call still asks for the latest.
  known.set(address, { identity: { address, name, avatarUrl: peerAvatar(avatarPath) }, at: 0 });
}

/**
 * Resolves the other side of a call to a username and avatar.
 *
 * The call screens used to carry a `// TODO: fetch username` and showed a
 * truncated wallet address for the whole call. `/account_info/batch` needs no
 * auth and takes one address happily, so there is no reason to answer a ringing
 * phone with `0x1234...abcd`. While it is in flight the name from an earlier
 * call shows, or "Someone"; never the wallet address.
 */
export function usePeerIdentity(peerAddress: string | null | undefined): PeerIdentity {
  // A call that is just starting or ending may not know its other side: a
  // missing address took the whole app down with it.
  const address = (peerAddress ?? "").toLowerCase();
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
  return known.get(address)?.identity ?? savedIdentity(address) ?? { name: someone(), avatarUrl: null };
}

export default usePeerIdentity;
