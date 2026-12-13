import type { StreamAccessResult } from './validators.util';

/** Visibility follows the viewer's access, rather than a post's original price. */
export function isPostHiddenByStorefront(
  purchasesEnabled: boolean,
  access: StreamAccessResult,
  hasBounty: boolean,
  locallyUnlocked = false,
  tokensEnabled = false,
): boolean {
  if (purchasesEnabled) return false;
  // Bounties and pay-per-view are paid in in-app Tokens, which the App Store
  // build sells through Apple once it can (TOKEN_SPENDING_ENABLED).
  return (hasBounty && !tokensEnabled) || !!access.streamStatus?.isLockedWithSubscription ||
    !!access.streamStatus?.isLockedWithLockContent ||
    (!!access.streamStatus?.isLockedWithPPV && !locallyUnlocked && !tokensEnabled);
}
