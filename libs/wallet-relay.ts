import { AppState } from 'react-native';

type Relay = {
  connected?: boolean;
  restartTransport: () => Promise<void>;
  transportOpen?: () => Promise<void>;
  request?: (call: { method: string; params: unknown }) => Promise<{ messages?: unknown[] } | undefined>;
  subscriber?: { topics?: string[] };
  handleBatchMessageEvents?: (messages: unknown[]) => Promise<void>;
};

/** How long a working connection gets to answer. */
const PROBE_MS = 4_000;

/** Asks the relay for waiting messages. An answer means the socket still works. */
async function relayAnswers(relay: Relay): Promise<boolean> {
  const topics = relay.subscriber?.topics;
  if (!relay.connected || !relay.request || !topics?.length) return false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const waiting = await Promise.race([
      relay.request({ method: 'irn_batchFetchMessages', params: { topics } }),
      new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error('Wallet relay is silent')), PROBE_MS); }),
    ]);
    if (waiting?.messages?.length) await relay.handleBatchMessageEvents?.(waiting.messages);
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Make sure the WalletConnect socket works before a request opens another app.
 *
 * A socket that works is left alone. Replacing it takes a few seconds to
 * finish closing the old one, and the phone goes to the wallet app before
 * that: the relay then hands the wallet's answer to the old socket and it is
 * lost, so a signature given in the wallet never arrives here.
 */
export async function prepareWalletRelay(provider: any): Promise<void> {
  const relay: Relay | undefined = provider?.signer?.client?.core?.relayer
    ?? provider?.client?.core?.relayer;
  if (typeof relay?.restartTransport !== 'function') return;
  if (await relayAnswers(relay)) return;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      (async () => {
        await relay.restartTransport();
        // restartTransport can return while an existing connect is in progress.
        if (relay.connected === false && relay.transportOpen) await relay.transportOpen();
        if (relay.connected === false) throw new Error('Wallet relay is disconnected');
      })(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Wallet connection timed out')), 15_000);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Resolves once the app is in front. A wallet app stays in front after it
 * approves a connection, and Android blocks opening another app from behind
 * it: a signature asked for right then never shows, and signing in just loops.
 */
export function whenAppActive(): Promise<void> {
  if (AppState.currentState === 'active') return Promise.resolve();
  return new Promise(resolve => {
    const watch = AppState.addEventListener('change', state => {
      if (state !== 'active') return;
      watch.remove();
      resolve();
    });
  });
}

/**
 * The phone suspends the socket while the wallet app is in front, so its
 * answer is missed. Reconnecting on the way back collects what was missed.
 * Returns the stop.
 */
export function keepRelayAwake(provider: any, onBack?: () => void): () => void {
  let away = AppState.currentState === 'background';
  const watch = AppState.addEventListener('change', state => {
    if (state === 'background') away = true;
    if (state !== 'active' || !away) return;
    away = false;
    onBack?.();
    void prepareWalletRelay(provider).catch(() => {});
  });
  return () => watch.remove();
}

export function isWalletRelayPublishError(error: unknown): boolean {
  let current: any = error;
  for (let depth = 0; current && depth < 5; depth++, current = current.cause) {
    if (current.code === 4001 || current.code === 'ACTION_REJECTED') return false;
    if (/Failed to publish payload/i.test(current.message ?? '')) return true;
  }
  return false;
}

/** A missing wallet response must release the login controls without replaying it. */
export async function waitForWalletSignature<T>(request: () => Promise<T>, provider?: unknown, limitMs = 120_000): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let sleep = () => {};
  try {
    return await Promise.race([
      request(),
      new Promise<never>((_, reject) => {
        const arm = () => {
          clearTimeout(timer);
          timer = setTimeout(() => reject(new Error('Wallet signature timed out')), limitMs);
        };
        arm();
        // Time spent in the wallet app does not count: the answer is only
        // collected once the person is back.
        sleep = keepRelayAwake(provider, arm);
      }),
    ]);
  } finally {
    sleep();
    clearTimeout(timer);
  }
}
