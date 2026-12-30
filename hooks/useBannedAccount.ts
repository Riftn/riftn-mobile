/**
 * Is the signed-in account banned?
 * =================================
 * A banned account can still sign in, but only its wallet, a ban appeal and
 * account deletion are open to it (navigation/BannedNavigator).
 *
 * The API enforces that itself: everything else answers `403` with
 * `code: "ACCOUNT_BANNED"`. This is what lets the app show the right screen.
 */
import { useUser } from "../context/AuthContext";

export interface BannedAccountState {
  /** The signed-in account is banned. False while signed out. */
  isBanned: boolean;
  /** The moderator reason, when one was given. */
  bannedReason: string | null;
}

export function useBannedAccount(): BannedAccountState {
  const user = useUser();
  return {
    isBanned: Boolean(user?.isBanned),
    bannedReason: user?.bannedReason || null,
  };
}

