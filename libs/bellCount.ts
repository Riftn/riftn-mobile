type Account = { address?: string | null; walletAddress?: string | null; notificationCount?: number };

const addressOf = (user: Account | null | undefined) =>
  (user?.walletAddress || user?.address || '').toLowerCase();

/**
 * The bell's number is kept by the screen and the unread check. A profile
 * refresh asked before either may have changed it, for 20 rows at most, and
 * brought the old number back after "Mark all as read". So for the account
 * already on screen its own number stays.
 */
export function keepBellCount<T extends Account>(refreshed: T, onScreen: Account | null | undefined): T {
  const address = addressOf(refreshed);
  if (!address || address !== addressOf(onScreen) || typeof onScreen?.notificationCount !== 'number') return refreshed;
  return { ...refreshed, notificationCount: onScreen.notificationCount };
}
