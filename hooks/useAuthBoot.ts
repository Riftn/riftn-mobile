import { useCallback, useEffect, useRef } from "react";
import { AppState } from "react-native";
import { authStorageReadable, isTokenExpired, keepSessionReadableWhileLocked } from "../libs/auth.utils";
import { tokenRefreshManager } from "../libs/token-refresh";
import { markLaunchPhase } from "../libs/launchTiming";

const BOOT_REFRESH_RETRY_MS = 30_000;
/**
 * The longest the launch cover waits on the network for auth. A session
 * whose cached profile could not be checked on disk went to the server
 * (profile reconcile, token refresh) with no limit, and on a slow or busy
 * connection the logo sat on screen for many seconds. After this the app
 * opens and the session finishes in the background, the way the
 * verified-cache path already does.
 */
const BOOT_NETWORK_CAP_MS = 2_500;

/**
 * Resolves once the app comes to the front, or after a short wait: the
 * keychain opens again when the phone is unlocked, which can happen while a
 * call keeps the app in the background.
 */
function untilUnlockLikely(ms = 4000): Promise<void> {
  return new Promise(resolve => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      subscription.remove();
      resolve();
    };
    const timer = setTimeout(finish, ms);
    const subscription = AppState.addEventListener("change", state => { if (state === "active") finish(); });
  });
}

type BootDeps<User> = {
  hasInternet?: boolean | null;
  getAuthUser: <T>() => Promise<T | null>;
  getAuthToken: () => Promise<string | null>;
  hasSeenAuth: () => Promise<boolean>;
  setUser: (u: any) => void;
  setIsSignedIn: (v: boolean) => void;
  setIsFirstTimeUser: (v: boolean) => void;
  setIsBootLoading: (v: boolean) => void;
  ensureProvider: () => Promise<void>;
  reconcileProfile?: () => Promise<boolean>;
  canRestoreCachedProfile?: (user: User, token: string) => Promise<boolean>;
  refreshCachedProfile?: (user: User, token: string) => Promise<unknown>;
  log: { warn: (...a: any[]) => void; error: (...a: any[]) => void; info?: (...a: any[]) => void };
};

export function useAuthBoot<User>({
  hasInternet,
  getAuthUser,
  getAuthToken,
  hasSeenAuth,
  setUser,
  setIsSignedIn,
  setIsFirstTimeUser,
  setIsBootLoading,
  ensureProvider,
  reconcileProfile,
  canRestoreCachedProfile,
  refreshCachedProfile,
  log,
}: BootDeps<User>) {
  const connection = useRef({ hasInternet, reconnects: 0 });
  const retryBootRefresh = useRef<(() => Promise<boolean>) | null>(null);

  useEffect(() => {
    const reconnected = connection.current.hasInternet === false && hasInternet === true;
    if (hasInternet != null) connection.current.hasInternet = hasInternet;
    if (reconnected) {
      connection.current.reconnects++;
      const retry = retryBootRefresh.current;
      if (retry) void retry();
      else void tokenRefreshManager.ensureFreshToken().catch(error => log.warn('auth:reconnect:failed', error));
    }
  }, [hasInternet, log]);

  useEffect(() => {
    let active = true;
    let refreshing = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const refreshCachedSession = async (userData: User, token: string): Promise<boolean> => {
      if (!active || refreshing) return false;
      clearTimeout(retryTimer);
      refreshing = true;
      const reconnects = connection.current.reconnects;
      const retry = () => refreshCachedSession(userData, token).catch(error => {
        log.warn('boot:refresh-failed', error);
        return false;
      });
      try {
        if (await getAuthToken() !== token || !active) {
          retryBootRefresh.current = null;
          return false;
        }
        retryBootRefresh.current = retry;
        if (connection.current.hasInternet === false) return false;

        markLaunchPhase('authRefreshStarted');
        const newToken = await tokenRefreshManager.attemptRefresh();
        const storedToken = await getAuthToken();
        if (!active) return false;
        if (newToken && storedToken === newToken && !isTokenExpired(newToken)) {
          retryBootRefresh.current = null;
          setUser(userData);
          setIsSignedIn(true);
          ensureProvider().catch(error => log.warn('boot:ensureProvider:failed', error));
          return true;
        } else if (storedToken !== token) {
          // Logout, revocation or a different account took over during refresh.
          retryBootRefresh.current = null;
        }
        return false;
      } finally {
        refreshing = false;
        if (active && retryBootRefresh.current === retry && connection.current.hasInternet !== false) {
          // Recovery can arrive during a request, or NetInfo may see no link
          // change at all when the API is slow or unavailable.
          if (connection.current.reconnects !== reconnects) void retry();
          else retryTimer = setTimeout(retry, BOOT_REFRESH_RETRY_MS);
        }
      }
    };

    let networkCap: ReturnType<typeof setTimeout> | undefined;
    const loadAuthState = async () => {
      markLaunchPhase('authStarted');
      networkCap = setTimeout(() => {
        if (!active) return;
        setIsBootLoading(false);
      }, BOOT_NETWORK_CAP_MS);
      try {
        // A call that wakes a locked iPhone finds the keychain closed. Reading
        // it then returns errors, not "signed out": wait for the unlock and
        // read again instead of booting into the language picker and sign-in.
        // In front and still failing twice is not a lock: boot as before.
        let failedInFront = 0;
        while (authStorageReadable && !(await authStorageReadable())) {
          log.warn('boot:auth-storage-locked');
          if (AppState.currentState === "active" && ++failedInFront > 2) break;
          await untilUnlockLikely(AppState.currentState === "active" ? 1000 : 4000);
          if (!active) return;
        }
        await keepSessionReadableWhileLocked?.();
        if (!active) return;
        const [cachedUser, token, seenAuth] = await Promise.all([
          getAuthUser<User>(),
          getAuthToken(),
          hasSeenAuth(),
        ]);
        markLaunchPhase('authStorageReady');
        let userData = cachedUser;
        // A token issued to another wallet than the cached account cannot
        // write anything; restoring it leaves the person stuck half signed in.
        if (userData && token && await tokenRefreshManager.dropBlendedSession?.()) {
          log.warn('boot:blended-session:signed-out');
          return;
        }
        // The check can put back this account's own saved profile in place of
        // another account's that was cached over it.
        if (userData && token) userData = (await getAuthUser<User>()) ?? userData;
        
        if (seenAuth) setIsFirstTimeUser(false);
        const verifiedCache = !!(userData && token && await canRestoreCachedProfile?.(userData, token));
        markLaunchPhase('authCacheChecked');
        if (userData && token && verifiedCache && !isTokenExpired(token)) {
          setUser(userData);
          setIsSignedIn(true);
          setIsBootLoading(false);
          // The marker authorizes cached presentation only; APIs and signing
          // keep their existing live-token and wallet-unlock checks.
          refreshCachedProfile?.(userData, token).catch(e => log.warn('boot:background-refresh:failed', e));
          ensureProvider().catch(e => log.warn('boot:ensureProvider:failed', e));
          return;
        }
        if (userData && verifiedCache) {
          setUser(userData);
          setIsBootLoading(false);
          // Keep protected actions signed out until the expired token refreshes.
        }
        // Replace a cached owner-wallet profile with the verified social profile.
        if (userData && token && !verifiedCache) {
          markLaunchPhase('authReconcileStarted');
          const reconciled = await reconcileProfile?.();
          markLaunchPhase('authReconcileReady');
          if (reconciled) return;
        }

        if (userData && token) {
          // Validate token expiration before restoring session
          if (isTokenExpired(token)) {
            await refreshCachedSession(userData, token);
          } else {
            // Token is valid, restore session
            setUser(userData);
            setIsSignedIn(true);
            ensureProvider().catch((e) => {
              log.warn("boot:ensureProvider:failed", e);
            });
          }
        }
        
        if (seenAuth) setIsFirstTimeUser(false);
      } catch (e) {
        log.error("boot:loadAuthState:error", e);
      } finally {
        clearTimeout(networkCap);
        markLaunchPhase('authReady');
        setIsBootLoading(false);
      }
    };
    loadAuthState();
    return () => {
      active = false;
      clearTimeout(networkCap);
      clearTimeout(retryTimer);
      retryBootRefresh.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []); // Only run once on mount - all functions are stable refs

  // The saved-account picker can retry the same pending boot immediately.
  // Never stage a second copy of the account or restart a cancelled session.
  return useCallback(() => retryBootRefresh.current?.() ?? Promise.resolve(false), []);
}
