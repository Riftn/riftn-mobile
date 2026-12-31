import { useEffect } from 'react';
import { AppState } from 'react-native';
import { readAccountPrefs, saveAccountPrefs } from '../libs/feed-interests';
import { createLogger } from '../libs/logger';
import {
  normalisePerHour,
  publicChatAlertsChangedAt,
  publicChatAlertsEnabled,
  setPublicChatAlertsEnabled,
  setPublicChatAlertsPerHour,
} from '../libs/public-chat-alerts';
import { storage } from '../libs/storage';
import { usePublicChatAccount } from './usePublicChatUnread';

const log = createLogger('PublicChatAlertsSync');
/** The keys web saves the same two settings under. */
const ENABLED_PREF = 'publicChatAlerts';
const RATE_PREF = 'publicChatAlertsPerHour';
/** Coming back to the app asks again at most this often. */
const RETURN_GAP_MS = 5 * 60_000;

const joinedKey = (account: string) => `dehub_public_chat_alerts_synced:${account.toLowerCase()}`;

/** Take over what the account saved, on any device. */
export async function pullPublicChatAlerts(account: string, stillHere: () => boolean = () => true): Promise<void> {
  const askedAt = Date.now();
  const prefs = await readAccountPrefs(account);
  // A switch turned here while the answer was on its way is the newer choice.
  if (!stillHere() || publicChatAlertsChangedAt() >= askedAt) return;
  const saved = prefs[ENABLED_PREF];
  const accountOn = typeof saved === 'boolean' ? saved : typeof saved === 'string' ? saved === 'true' : undefined;
  // The first time, off on either side means off: nobody gets louder by updating.
  const first = !storage.getBoolean(joinedKey(account));
  if (first && !publicChatAlertsEnabled()) {
    if (accountOn !== false) await saveAccountPrefs(account, { [ENABLED_PREF]: false });
  } else if (accountOn !== undefined) {
    setPublicChatAlertsEnabled(accountOn);
  }
  if (prefs[RATE_PREF] !== undefined) setPublicChatAlertsPerHour(normalisePerHour(prefs[RATE_PREF]));
  storage.set(joinedKey(account), true);
}

/** Public chat alerts follow the account, so switching them off on the computer quiets the phone too. Mounted once. */
export function usePublicChatAlertsSync() {
  const account = usePublicChatAccount();
  useEffect(() => {
    if (!account) return;
    let live = true;
    let lastAt = 0;
    const pull = () => {
      lastAt = Date.now();
      pullPublicChatAlerts(account, () => live).catch((error) => log.warn('pull', error));
    };
    pull();
    const app = AppState.addEventListener('change', (state) => {
      if (state === 'active' && Date.now() - lastAt > RETURN_GAP_MS) pull();
    });
    return () => { live = false; app.remove(); };
  }, [account]);
}

/** Save the reader's own choice for all their devices. */
export function savePublicChatAlerts(account: string, change: { enabled?: boolean; perHour?: number }) {
  if (change.enabled !== undefined) setPublicChatAlertsEnabled(change.enabled, true);
  if (change.perHour !== undefined) setPublicChatAlertsPerHour(change.perHour, true);
  if (!account) return;
  storage.set(joinedKey(account), true);
  void saveAccountPrefs(account, {
    ...(change.enabled !== undefined ? { [ENABLED_PREF]: change.enabled } : {}),
    ...(change.perHour !== undefined ? { [RATE_PREF]: normalisePerHour(change.perHour) } : {}),
  }).catch((error) => log.warn('save', error));
}
