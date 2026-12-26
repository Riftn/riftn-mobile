import { useCallback } from 'react';
import { MATURE_CONTENT_ENABLED } from '../config/storefront';
import { useAuthState, useUser } from '../context/AuthContext';
import { confirmedHomePreference, homePostVisible } from '../libs/homePostVisibility';
import { useKidsModeLock } from './useKidsModeLock';

export function useHomeMatureAllowed() {
  const { isBootLoading, isSignedIn } = useAuthState();
  const user = useUser();
  const kids = useKidsModeLock();
  return MATURE_CONTENT_ENABLED && !kids && !isBootLoading && isSignedIn
    && !!(user?.walletAddress || user?.address) && confirmedHomePreference(user);
}

export function useHomePostFilter() {
  const allow = useHomeMatureAllowed();
  return useCallback((post: unknown) => homePostVisible(post, allow), [allow]);
}
