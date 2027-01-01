import { useEffect, useRef } from 'react';
import { getAccount } from '../services/user.service';
import { useAuthActions, useAuthState, useUser } from '../context/AuthContext';
import { AuthService } from '../services/auth.service';
import { createLogger } from '../libs/logger';
import {
  adoptAccountFeedDefaults,
  feedDefaultsCustoms,
  feedDefaultsEvents,
} from '../libs/feed-defaults';
import { adoptAccountFeedPresets, feedPresetsCustoms, feedPresetsEvents } from '../libs/feed-presets';
import { adoptAccountReadButton, onReadButtonPicked, readButtonCustoms } from '../libs/readButton';

const logger = createLogger('FeedDefaults');
const SAVE_DELAY_MS = 1500;

/**
 * Carries the default feed tab, saved feed toggles (libs/feed-defaults) and the
 * place of the "mark all read" button between this device and the account, the way web's FeedDefaultsSync does.
 * Mounted once by HomeScreen, which is always on the stack.
 *
 * `onAdopted` runs when the account's values replaced this device's, so Home
 * can pick them up if the viewer has not changed anything yet.
 */
export function useFeedDefaultsSync(onAdopted: () => void) {
  const user = useUser();
  const { isSignedIn } = useAuthState();
  const { patchUser } = useAuthActions();
  const customs = (user as { customs?: Record<string, string> } | null)?.customs;
  const customsRef = useRef(customs);
  customsRef.current = customs;
  const onAdoptedRef = useRef(onAdopted);
  onAdoptedRef.current = onAdopted;
  const adoptedFor = useRef<string | null>(null);
  const identRef = useRef('');
  const userKey = (user as { address?: string; _id?: string } | null)?.address
    ?? (user as { _id?: string } | null)?._id
    ?? null;

  identRef.current = (user as { username?: string } | null)?.username || userKey || '';

  // Account in: once per signed-in account.
  useEffect(() => {
    if (!isSignedIn || !userKey) { adoptedFor.current = null; return; }
    if (adoptedFor.current === userKey || !user) return;
    adoptedFor.current = userKey;
    const { hasTab, hasToggles, changed } = adoptAccountFeedDefaults(customsRef.current);
    const presets = adoptAccountFeedPresets(customsRef.current);
    const newReadButton = adoptAccountReadButton(customsRef.current);
    if (changed) onAdoptedRef.current();
    // Set on this device before the account had any: send them up.
    if (!hasTab || !hasToggles || !presets.has || newReadButton) feedDefaultsEvents.emit();
  }, [isSignedIn, userKey, user]);

  // The profile saved on the phone leaves `customs` out, so after a cold start the
  // effect above runs before the account's values are here. Take the button's
  // place over again when they arrive; it only fills in a missing one.
  useEffect(() => {
    if (isSignedIn && customs) adoptAccountReadButton(customs);
  }, [isSignedIn, customs]);

  // Changes out: debounced, merged over the latest customs.
  useEffect(() => {
    if (!isSignedIn) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const save = async () => {
      timer = null;
      let existing: Record<string, string> = { ...(customsRef.current ?? {}) };
      // Merge over the account's saved customs, not this phone's cached copy:
      // at launch the cache can be older than the account, and writing it back
      // undid settings saved since (a hidden profile card came back each time).
      try {
        const res: any = await getAccount(identRef.current);
        const core = res?.data?.result || res?.result;
        if (core?.customs && typeof core.customs === 'object') existing = { ...existing, ...core.customs };
      } catch { /* use the cached copy */ }
      const next = { ...feedDefaultsCustoms(), ...feedPresetsCustoms(), ...readButtonCustoms() };
      if (Object.entries(next).every(([k, v]) => existing[k] === v)) return;
      const merged = { ...existing, ...next };
      try {
        await AuthService.updateProfile({ customs: JSON.stringify(merged) });
        customsRef.current = merged;
        patchUser({ customs: merged } as any).catch(() => {});
      } catch (error) {
        logger.warn('Saving feed defaults failed', error);
      }
    };
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(save, SAVE_DELAY_MS);
    };
    const unsubscribe = feedDefaultsEvents.subscribe(schedule);
    const unsubscribePresets = feedPresetsEvents.subscribe(schedule);
    const unsubscribeReadButton = onReadButtonPicked(schedule);
    return () => {
      unsubscribe();
      unsubscribePresets();
      unsubscribeReadButton();
      if (timer) { clearTimeout(timer); void save(); }
    };
  }, [isSignedIn, patchUser]);
}
