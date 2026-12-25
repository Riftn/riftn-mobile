import NetInfo from '@react-native-community/netinfo';

/**
 * One shared reading of whether the phone is offline, for players that wait
 * on the network instead of failing. Raw NetInfo, no debounce: a player only
 * asks at the moment something already went wrong.
 */
let offline = false;
let started = false;
const backOnline = new Set<() => void>();

function start() {
  if (started) return;
  started = true;
  try {
    NetInfo.addEventListener((state) => {
      const now = state.isConnected === false || state.isInternetReachable === false;
      const was = offline;
      offline = now;
      if (was && !now) backOnline.forEach((cb) => { try { cb(); } catch {} });
    });
  } catch { /* No NetInfo (tests, web harness): always online. */ }
}

export function isOfflineNow(): boolean {
  start();
  return offline;
}

/** Called each time the connection comes back. Returns an unsubscribe. */
export function onBackOnline(cb: () => void): () => void {
  start();
  backOnline.add(cb);
  return () => { backOnline.delete(cb); };
}
