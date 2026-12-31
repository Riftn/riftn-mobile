import React, { useEffect, useState } from 'react';
import { useAuthActions, useAuthState, useUser } from '../../context/AuthContext';
import { MATURE_CONTENT_ENABLED } from '../../config/storefront';
import { useMatureContent } from '../../hooks/useMatureContent';
import { ADULT_AGE, ageOn, BIRTH_DATE_PREF, birthFromIso } from '../../libs/birth-date';
import { readAccountPrefs } from '../../libs/feed-interests';
import { hasPendingMature, onboardingChoicesReady, setPendingMature } from '../../libs/onboarding-choices';
import { ScreenNames } from '../../navigation/ScreenNames';
import { navigationRef } from '../../App';
import MatureAgeSheet from '../Settings/MatureAgeSheet';

/** Time on a feed before the question, so it never lands on top of the first paint. */
const DWELL_MS = 2_000;
const ASK_SCREENS = new Set<string>([ScreenNames.Home, ScreenNames.Explore]);

// One question per open, whatever remounts.
let askedThisOpen = false;

/**
 * People who had mature content on before a date of birth was needed keep it
 * and are not asked. The one exception: an account whose own saved birthday is
 * under 18, which goes off without a word. Only the client can read that date.
 */
export function useMatureAgeGuard() {
  const user = useUser() as any;
  const { isSignedIn } = useAuthState();
  const { patchUser } = useAuthActions() as any;
  const { turnOffMatureContent } = useMatureContent();
  const wallet = String(user?.walletAddress || user?.address || '').toLowerCase();
  const due = isSignedIn && !!wallet && (user?.showMatureContent === true || user?.matureAgeAsk === true);

  useEffect(() => {
    if (!due) return;
    let live = true;
    readAccountPrefs(wallet)
      .then(async (prefs) => {
        const saved = birthFromIso(prefs[BIRTH_DATE_PREF]);
        if (!live || !saved || ageOn(saved) >= ADULT_AGE) return;
        await turnOffMatureContent();
        await patchUser({ matureAgeAsk: false });
      })
      .catch(() => { /* checked again on the next open */ });
    return () => { live = false; };
    // The setters change with every profile patch; the account and its setting are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [due, wallet]);
}

/**
 * Asks for a date of birth on Home or Explore from people who picked
 * "Mature 18+" in the first-run setup, before there was an account to save it
 * on (libs/onboarding-choices). Closing the sheet asks again next open.
 */
export default function MatureAgeHost() {
  const user = useUser() as any;
  const { isSignedIn, needsUsername } = useAuthState();
  const [visible, setVisible] = useState(false);
  const ready = MATURE_CONTENT_ENABLED && isSignedIn && !needsUsername && !!user?.username;
  const alreadyOn = user?.showMatureContent === true;
  useMatureAgeGuard();

  useEffect(() => {
    if (!ready || askedThisOpen) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const attempt = async () => {
      await onboardingChoicesReady;
      if (cancelled || askedThisOpen) return;
      if (alreadyOn && hasPendingMature()) await setPendingMature(false);
      if (!hasPendingMature()) return;
      const route = navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : undefined;
      if (cancelled) return;
      if (!route || !ASK_SCREENS.has(route)) { timer = setTimeout(attempt, DWELL_MS); return; }
      askedThisOpen = true;
      setVisible(true);
    };
    timer = setTimeout(attempt, DWELL_MS);
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [ready, alreadyOn]);

  if (!ready) return null;
  return <MatureAgeSheet visible={visible} onClose={() => setVisible(false)} onAnswered={() => void setPendingMature(false)} />;
}
