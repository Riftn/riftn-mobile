import React, { useEffect, useState } from 'react';
import { useAuthActions, useAuthState, useUser } from '../../context/AuthContext';
import { MATURE_CONTENT_ENABLED } from '../../config/storefront';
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
 * Asks for a date of birth on Home or Explore, for two people:
 *  - who picked "Mature 18+" in the first-run setup, before there was an
 *    account to save it on (libs/onboarding-choices);
 *  - who had mature content on before a date of birth was needed. The server
 *    switched it off for them and marked the account `matureAgeAsk`.
 * An answer ends it; closing the sheet asks again next open.
 */
export default function MatureAgeHost() {
  const user = useUser() as any;
  const { isSignedIn, needsUsername } = useAuthState();
  const { patchUser } = useAuthActions() as any;
  const [visible, setVisible] = useState(false);
  const [returning, setReturning] = useState(false);
  const ready = MATURE_CONTENT_ENABLED && isSignedIn && !needsUsername && !!user?.username;
  const asked = user?.matureAgeAsk === true;
  const alreadyOn = user?.showMatureContent === true;

  useEffect(() => {
    if (!ready || askedThisOpen) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const attempt = async () => {
      await onboardingChoicesReady;
      if (cancelled || askedThisOpen) return;
      if (alreadyOn && hasPendingMature()) await setPendingMature(false);
      if (!asked && !hasPendingMature()) return;
      const route = navigationRef.isReady() ? navigationRef.getCurrentRoute()?.name : undefined;
      if (cancelled) return;
      if (!route || !ASK_SCREENS.has(route)) { timer = setTimeout(attempt, DWELL_MS); return; }
      askedThisOpen = true;
      setReturning(asked);
      setVisible(true);
    };
    timer = setTimeout(attempt, DWELL_MS);
    return () => { cancelled = true; if (timer) clearTimeout(timer); };
  }, [ready, asked, alreadyOn]);

  if (!ready) return null;
  return (
    <MatureAgeSheet
      visible={visible}
      returning={returning}
      onClose={() => setVisible(false)}
      onAnswered={() => {
        void setPendingMature(false);
        void patchUser({ matureAgeAsk: false });
      }}
    />
  );
}
