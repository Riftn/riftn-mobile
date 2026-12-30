import { useTranslation as _useCopy } from 'react-i18next';
import React, {
  createContext,
  useState,
  useEffect,
  useContext,
  useCallback,
  useRef,
  useMemo,
  memo,
} from "react";
import { AuthAdapter } from "../services/auth/authAdapter";
import { AppStateStatus } from "react-native";
import type { SignInOverlay as SignInOverlayComponent } from "../screens/auth/SignInScreen";
import { onSignInPageClosed, openSignInPage } from "../libs/signInPage";
import {
  hasSeenAuth,
  setHasSeenAuth,
  getAuthUser,
  getAuthToken,
  isTokenExpired,
  setAuthUser,
  clearAuthData,
  getAuthMethod,
} from "../libs/auth.utils";
import { createLogger } from "../libs/logger";
import { oneChainSwitch } from "../libs/one-chain-switch";
import { getSavedSetupStep } from "../libs/onboarding-choices";

/**
 * A signed-out device part way through the first-run setup goes back to it on
 * launch, even if it has been through the auth screens before. Switching to
 * System Light can rebuild the whole app on Android, and a guest who opened
 * the setup from dehub://welcome was dropped on the feed instead.
 */
async function hasSeenAuthOutsideSetup(): Promise<boolean> {
  if (!(await hasSeenAuth())) return false;
  if ((await getSavedSetupStep()) <= 0) return true;
  return !!(await getAuthToken());
}
import { setLogUserAddress } from "../libs/errorReporter";
import { clearEoaSigningProvider, getSigningProvider, clearSigningProvider } from "../libs/provider.registry";
import { useProviderLifecycle, type EIP1193Provider, type ProviderStatus } from "../hooks/useProviderLifecycle";
import { useBalances } from "../hooks/useBalances";
import { useAuthBoot } from "../hooks/useAuthBoot";
import { useAuthSession, type SupabaseSessionExchangeResult } from "../hooks/useAuthSession";
import FullScreenLoader from "../components/FullScreenLoader";
import { toastSuccess, toastError } from "../libs";
import {
  getPreferredChainId,
  setPreferredChainId,
  clearAuthSignature,
} from "../libs/auth.utils";
import { SUPPORTED_NETWORKS, supportedNetworks } from "../config/web3.constants";
import { setLocalAuthChainId } from "../services/auth/localProviderAdapter";
import { setViewAccount } from "../services/view.service";
import { loadBlockedAuthors } from "../services/block.service";
import { tokenRefreshManager } from "../libs/token-refresh";
import { onAccountBanned } from "../libs/account-banned";
import { clearPersistedNavigationState } from "../hooks/useNavigationPersistence";
import { markOnboardingOfferPending } from "../hooks/useOnboardingChecklist";
import { identifyWallet, resetAnalytics, track } from "../libs/analytics";
import { setShareRefCode } from "../libs/shareRef";
import { onSignInWall } from "../libs/sign-in-wall";
import { recoverOrSignIn } from "../libs/recover-session";
import {
  clearProfiles,
  currentProfileId,
  listProfiles,
  beginAddProfileAttempt,
  restoreDisplacedProfileIfAny,
  beginProfileSwitch,
  completeProfileSwitch,
  abortProfileSwitch,
  snapshotCurrentSession,
} from "../libs/profiles";

export interface User {
  id: string;
  email: string;
  username: string;
  avatarUrl?: string;
  walletAddress?: string;
  authProvider?: string;
  // Extended account info fields (from account_info response)
  balance?: number;
  balanceData?: {
    tokenAddress: string;
    chainId: number;
    walletBalance: number;
    staked: number;
    /** Lifetime DHB contribution credit used by badges. */
    daoContributed?: number;
  }[];
  depositedBalance?: number;
  displayName?: string;
  avatarImageUrl?: string;
  isLiked?: boolean;
  coverImageUrl?: string;
  aboutMe?: string;
  facebookLink?: string;
  twitterLink?: string;
  discordLink?: string;
  instagramLink?: string;
  tiktokLink?: string;
  youtubeLink?: string;
  telegramLink?: string;
  balances?: number[];
  tokenBalances?: { [symbol: string]: number };
  badge?: { name: string; amount: number };
  notificationCount?: number; // unread notifications (capped display)
  pendingFollowRequests?: number; // count of pending follow requests
  receivedTips?: number;
  sentTips?: number;
  address?: string; // sometimes returned as address
  /**
   * A verified ENS name, e.g. `mal.eth`, proved at /ens/link.
   *
   * An ALIAS, never the username: it adds dehub.io/mal.eth as a second URL and
   * a chip on the profile, and `username` above is untouched by it. Present
   * only when the account has one, and never client-writable — it is
   * deliberately absent from what /update_profile accepts, because an entry
   * there would hand out `vitalik.eth` for a POST with no signature at all.
   */
  ensName?: string | null;
  /** When that name was last proven against Ethereum. */
  ensVerifiedAt?: string | null;
  badgeBalance?: number; // backend-computed badge balance
  badgeLock?: { tier: string; requirement: number } | null;
  /**
   * What the chain says this wallet owns — held plus staked, on Base and BNB.
   *
   * Use this, not `badgeBalance`, anywhere the number is presented as the
   * user's own DHB: `badgeBalance` is the rendered badge figure and a
   * delegation can hold it above what the wallet actually holds. Absent until
   * the account's next chain read, so readers need a fallback.
   */
  ownBadgeBalance?: number;
  legacyDhbBalance?: number;
  stakedDHB?: number;
  uploads?: number;
  followers?: number; // count of followers
  followings?: number; // count of following
  hideFollowers?: boolean; // privacy setting to hide follow lists
  isPrivate?: boolean; // privacy setting to make account private
  hideBadgeAndBalance?: boolean; // hides public badge/balances and disables incoming Riftn payments
  /**
   * This viewer asked to be served mature posts in the public feeds, and to
   * see them without a content warning elsewhere. Off by default. Says
   * nothing about their own posts, which carry their own rating.
   */
  showMatureContent?: boolean;
  /** Had mature content on before a date of birth was needed, and it is coming back on. */
  matureAgeAsk?: boolean;
  /**
   * This account is banned: it can still sign in, but only its wallet, a ban
   * appeal and account deletion are open. The API refuses everything else
   * with `403 ACCOUNT_BANNED`; this is what lets the app say so first.
   */
  isBanned?: boolean;
  /** The moderator reason, on the signed-in account only. */
  bannedReason?: string | null;
  bannedAt?: string | null;
  /**
   * Free-form profile settings blob returned by the account endpoints. Web
   * keeps follow visibility (`followVisibility`), default post visibility
   * (`defaultPostVisibility`) and default profile tab (`defaultProfileTab`) in
   * here — see dehubweb src/hooks/use-privacy-settings.ts. PrivacySettingsScreen
   * reads and writes the same keys so both clients agree.
   */
  customs?: Record<string, string>;
  defaultProfileView?: 'grid' | 'list';
  profileViewOthers?: 'grid' | 'list' | 'owner';
  likes?: string[];
  unlocked?: string[];
  createdAt?: string;
  info?: { walletBalances?: { [key: string]: number } };
  dmSettings?: {
    address: string;
    disables: ("NEW_DM" | "ALL" | "ACTIVE_ALL")[];
    perMessageFee: number;
  };
  // Blocklist info (from getAccountInfo)
  blocklist?: {
    blocked: Array<{
      address?: string;
      username?: string;
      reportId?: string; // needed for precise unblocking on server
    }>;
    blockedBy: Array<{
      address?: string;
      username?: string;
      reportId?: string; // may be provided by backend for reference
    }>;
    adminBlocked: boolean;
  };
}

/** `quiet`: no cover over the app and no toasts, for pages that show the wait themselves. */
export interface SwitchChainOptions { quiet?: boolean }

interface AuthContextType {
  user: User | null;
  // Ongoing operation loading (sign-in, sign-out, profile actions)
  isLoading: boolean;
  // Initial boot/loading of persisted auth state
  isBootLoading: boolean;
  // Background token balances loading
  balancesLoading: boolean;
  isSignedIn: boolean;
  isFirstTimeUser: boolean;
  signOut: (options?: { allAccounts?: boolean }) => Promise<void>;
  skipAuth: () => Promise<void>;
  signInWithWallet: (walletAddress: string, chainId: number, overridePrivateKey?: string, web3AuthMeta?: Record<string, any>) => Promise<void>;
  /**
   * Try to sign in from an existing Supabase session (Google/email) alone —
   * no wallet signature. Resolves to true only if this Supabase identity is
   * already linked to an account (and, when expectedAddress is passed, that
   * account matches it); false means the caller should fall back to
   * signInWithWallet (which is what establishes the link on first login).
   */
  signInWithSupabaseSession: (
    supabaseAccessToken: string,
    chainId: number,
    expectedAddress?: string,
    supabaseUserId?: string
  ) => Promise<SupabaseSessionExchangeResult>;
  needsUsername: boolean;
  provisionalUser: any | null;
  provisionalToken: string | null; // deprecated (token stored early)
  completeUsername: (finalUser: User) => void;
  refreshUser: () => Promise<void>;
  requireAuth: (action: () => void) => void;
  // Apply a partial user update (merge + persist). Accepts object or function.
  patchUser: (
    update: Partial<User> | ((prev: User) => Partial<User>)
  ) => Promise<User | null>;
  provider?: EIP1193Provider | null;
  chainId?: number;
  providerStatus: ProviderStatus;
  ensureProvider: () => Promise<void>;
  ensureFreshProvider: () => Promise<void>; // validates & reinitializes if stale
  authMethod?: 'local' | null;
  // Switch active chain. Covers the app until done unless `quiet`.
  switchChain: (targetChainId: number, opts?: SwitchChainOptions) => Promise<void>;
  isSwitchingChain?: boolean;
  /** Open the sign-in sheet to save another account on this device. */
  openAddProfile: () => void;
  /** Become another profile saved on this device. */
  switchToProfile: (id: string) => Promise<boolean>;
  // Add more auth methods as needed
}

// User data context (updates rarely - only on profile changes)
interface UserContextType {
  user: User | null;
}

// Auth state context (updates on sign in/out)
interface AuthStateContextType {
  isLoading: boolean;
  isBootLoading: boolean;
  isSignedIn: boolean;
  isFirstTimeUser: boolean;
  needsUsername: boolean;
  provisionalUser: any | null;
  provisionalToken: string | null;
  balancesLoading: boolean;
}

// Provider context (updates on wallet/chain changes)
interface ProviderContextType {
  provider?: EIP1193Provider | null;
  chainId?: number;
  providerStatus: ProviderStatus;
  authMethod?: 'local' | null;
  isSwitchingChain?: boolean;
}

// Auth actions context (never updates - stable function references)
interface AuthActionsContextType {
  signOut: (options?: { allAccounts?: boolean }) => Promise<void>;
  skipAuth: () => Promise<void>;
  signInWithWallet: (walletAddress: string, chainId: number, overridePrivateKey?: string, web3AuthMeta?: Record<string, any>) => Promise<void>;
  /**
   * Try to sign in from an existing Supabase session (Google/email) alone —
   * no wallet signature. Resolves to true only if this Supabase identity is
   * already linked to an account (and, when expectedAddress is passed, that
   * account matches it); false means the caller should fall back to
   * signInWithWallet (which is what establishes the link on first login).
   */
  signInWithSupabaseSession: (
    supabaseAccessToken: string,
    chainId: number,
    expectedAddress?: string,
    supabaseUserId?: string
  ) => Promise<SupabaseSessionExchangeResult>;
  completeUsername: (finalUser: User) => void;
  refreshUser: () => Promise<void>;
  requireAuth: (action: () => void) => void;
  patchUser: (update: Partial<User> | ((prev: User) => Partial<User>)) => Promise<User | null>;
  ensureProvider: () => Promise<void>;
  ensureFreshProvider: () => Promise<void>;
  switchChain: (targetChainId: number, opts?: SwitchChainOptions) => Promise<void>;
  /** Open the sign-in sheet to save another account on this device. */
  openAddProfile: () => void;
  /** Become another profile saved on this device. */
  switchToProfile: (id: string) => Promise<boolean>;
}

// Create split contexts
export const UserContext = createContext<UserContextType | undefined>(undefined);
export const AuthStateContext = createContext<AuthStateContextType | undefined>(undefined);
export const ProviderContext = createContext<ProviderContextType | undefined>(undefined);
export const AuthActionsContext = createContext<AuthActionsContextType | undefined>(undefined);

// Legacy combined context (for backward compatibility)
const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Auth provider props
interface AuthProviderProps {
  children: React.ReactNode;
  hasInternet?: boolean | null;
}

/** How the account that takes over after a log out is named in the toast. */
function switchedName(user: User | null): string | null {
  if (!user) return null;
  if (user.username) return `@${user.username}`;
  return user.displayName || null;
}

// One shared no-op: an inline arrow would be a new identity every render and
// rebuild signInWithWallet (it is in that callback's deps).
const NOOP_SET_CHAIN_ID = (_id: number | undefined): void => {};

export const AuthProvider: React.FC<AuthProviderProps> = ({ children, hasInternet }) => {
  const { t: _copy } = _useCopy();
  const log = useMemo(() => createLogger("AuthContext"), []);
  const [user, setUserState] = useState<User | null>(null);
  // The current user for async flows. It moves with the write, not with the
  // render after it: two changes in a row both started from the older user,
  // and the second undid the first.
  const userRef = useRef<User | null>(null);
  const setUser = useCallback((next: User | null | ((prev: User | null) => User | null)) => {
    userRef.current = typeof next === "function" ? next(userRef.current) : next;
    setUserState(userRef.current);
  }, []);
  // Runtime operation loading (sign in/out). Starts false so UI (SignInScreen) remains mounted.
  const [isLoading, setIsLoading] = useState(false);
  // Log out is handing over to the next saved account. Reported as loading so
  // nothing treats the moment between the two accounts as a sign-out.
  const [isLeavingAccount, setIsLeavingAccount] = useState(false);
  // Boot loading (initial secure storage hydration)
  const [isBootLoading, setIsBootLoading] = useState(true);
  const [isSignedIn, setIsSignedIn] = useState(false);
  const [isFirstTimeUser, setIsFirstTimeUser] = useState(true);
  const [needsUsername, setNeedsUsername] = useState(false);
  const referralWallet = isSignedIn && !needsUsername ? user?.walletAddress || user?.address || null : null;
  const referralAccountCreatedAt = user?.username ? user.createdAt : undefined;
  useEffect(() => {
    let cancelled = false;
    let stop: (() => void) | undefined;
    void import('../libs/affiliate-attribution').then(({ watchAffiliateAttribution }) => {
      if (!cancelled) stop = watchAffiliateAttribution(referralWallet, referralAccountCreatedAt);
    }).catch(() => undefined);
    return () => { cancelled = true; stop?.(); };
  }, [referralWallet, referralAccountCreatedAt]);
  const analyticsWalletRef = useRef<string | null>(null);
  useEffect(() => {
    if (analyticsWalletRef.current && analyticsWalletRef.current !== referralWallet) resetAnalytics();
    analyticsWalletRef.current = referralWallet;
    setShareRefCode(null);
    if (!referralWallet) return;
    identifyWallet(referralWallet);
    let cancelled = false;
    void import('../libs/affiliate')
      .then(({ findAffiliateCode }) => findAffiliateCode(referralWallet))
      .then((code) => { if (!cancelled) setShareRefCode(code); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [referralWallet]);
  const [balancesLoading, setBalancesLoading] = useState(false);
  const [provisionalUser, setProvisionalUser] = useState<any | null>(null);
  const [provisionalToken, setProvisionalToken] = useState<string | null>(null); // kept for backward compatibility
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const [showSignInModal, setShowSignInModal] = useState(false);
  // True while the sheet was opened from "Add profile" — it must then render
  // even though the user is signed in, and closing it restores whoever the
  // attempt displaced.
  const [addProfileIntent, setAddProfileIntent] = useState(false);
  // needsUsername is set from the backend's isNewAccount, and is the only
  // moment this client knows somebody has just signed up. Sign-up and the
  // first look at the home feed are two different app sessions — the profile
  // step sits between them — so the guided-tour offer is written to durable
  // storage here and read back on Home rather than kept in memory.
  useEffect(() => {
    if (!needsUsername) return;
    markOnboardingOfferPending();
    track('signup');
  }, [needsUsername]);

  const [authMethod, setAuthMethodState] = useState<'local' | null>(null);
  const isMountedRef = useRef(true);
  const [isSwitchingChain, setIsSwitchingChain] = useState(false);
  const [switchCovers, setSwitchCovers] = useState(false);
  const switchInTurnRef = useRef(oneChainSwitch());
  const preferredChainRef = useRef<number | null>(null);
  const appliedPreferredRef = useRef(false);
  const authAdapterRef = useRef<AuthAdapter | null>(null);
  useEffect(() => {
    // Scope view-dedup storage to the signed-in account — without this the
    // previous account's 24h cooldowns suppress the next account's views.
    setViewAccount(user?.address ?? null);
  }, [user]);
  // Blocked people stay off screen from the start, not only until a restart.
  const blockListAddress = isSignedIn ? user?.address?.toLowerCase() : undefined;
  useEffect(() => {
    if (!blockListAddress) return;
    let current = true;
    void loadBlockedAuthors(() => current);
    return () => { current = false; };
  }, [blockListAddress]);
  // Refs for stable callback access (avoid re-creating requireAuth/switchChain on state changes)
  const isSignedInRef = useRef(isSignedIn);
  useEffect(() => { isSignedInRef.current = isSignedIn; }, [isSignedIn]);
  const needsUsernameRef = useRef(needsUsername);
  useEffect(() => { needsUsernameRef.current = needsUsername; }, [needsUsername]);
  // Guests usually open the sign-in route. Account setup and Add profile can
  // also present the same screen without changing the navigation stack.
  const openSignIn = useCallback(() => {
    if (!needsUsernameRef.current && openSignInPage()) return;
    setShowSignInModal(true);
  }, []);
  const retryBootSessionRef = useRef<() => Promise<boolean>>(async () => false);
  const checkingSessionRef = useRef(false);
  /** `quiet`: nobody tapped anything, the feed only ran out for a guest. */
  const showSignIn = useCallback((quiet = false) => {
    // An account still on screen whose session could not be renewed yet.
    if (!userRef.current || isSignedInRef.current || needsUsernameRef.current) { openSignIn(); return; }
    if (checkingSessionRef.current) return;
    checkingSessionRef.current = true;
    void recoverOrSignIn({
      retry: () => retryBootSessionRef.current(),
      hasSession: async () => !!(await getAuthToken()),
      signIn: openSignIn,
      stillWaiting: () => {
        // A tap from before must not go off by itself once the line is back.
        setPendingAction(null);
        if (!quiet) toastError(_copy("agents.checkConnection", { defaultValue: "Check your connection and try again." }));
      },
    }).finally(() => { checkingSessionRef.current = false; });
  }, [openSignIn, _copy]);
  const showSignInFromSession = useCallback((open: boolean) => {
    if (open) showSignIn();
    else setShowSignInModal(false);
  }, [showSignIn]);
  // Leaving the page without signing in drops the action that opened it, as
  // closing the sheet does, so a later sign-in does not replay a stale tap.
  useEffect(() => onSignInPageClosed(() => {
    if (!isSignedInRef.current) setPendingAction(null);
  }), []);
  // Signed-out reading reached the end of what the API shows without an
  // account (libs/sign-in-wall): ask them to sign in to keep scrolling.
  useEffect(() => onSignInWall(() => {
    if (!isSignedInRef.current) showSignIn(true);
  }), [showSignIn]);
  const chainIdRef = useRef<number | undefined>(undefined);
  const providerStatusRef = useRef<ProviderStatus>('idle' as ProviderStatus);
  // Logging handled via createLogger; set DEBUG env var to enable debug-level logs.

  // console.log({user, provider})
  useEffect(() => { return () => { isMountedRef.current = false; }; }, []);

  // Stable on purpose: the provider hook lists this in its callback deps, so a
  // fresh arrow per render rebuilt ensureProvider and every action built on it,
  // which re-rendered all useAuthActions() readers on each provider render.
  const getActiveAddress = useCallback(
    () => userRef.current?.walletAddress || userRef.current?.address,
    [],
  );

  // Provider lifecycle (init, listeners, health, validation, re-init)
  const {
    provider,
    chainId,
    providerStatus,
    ensureProvider,
    ensureFreshProvider,
    adoptProvider,
    validateAndMaybeReinit,
    resetProviderState,
    forceReinitProvider,
  } = useProviderLifecycle({
    log,
    getActiveAddress,
  });
  useEffect(() => { chainIdRef.current = chainId; }, [chainId]);
  useEffect(() => { providerStatusRef.current = providerStatus; }, [providerStatus]);
  // Changes only with the chain, so fetchAndStoreBalances (and the sign-in
  // callbacks built on it) keep their identity between renders.
  const getChainId = useCallback(() => chainId, [chainId]);

  // Balances (lazy-load ethers) and safe user updates
  const { fetchAndStoreBalances } = useBalances({
    log,
    setBalancesLoading,
    setUser,
    isMountedRef,
    // Passed by reference, not wrapped: a fresh arrow here is a new identity on
    // every render, which invalidates patchUser and every callback built on it.
    setAuthUser,
    getChainId,
  });

  // Load persisted auth method once and when user changes
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await getAuthMethod();
        if (!mounted) return;
        setAuthMethodState(res?.method ?? null);
      } catch {
        if (mounted) setAuthMethodState(null);
      }
    })();
    return () => { mounted = false; };
  }, [user?.address, user?.walletAddress, user?.username]);

  // Tag error rows with whoever hit them. Without it every crash in
  // client_error_logs is anonymous and cannot be tied back to a report.
  useEffect(() => {
    if (isBootLoading) return;
    setLogUserAddress(user?.walletAddress || user?.address || null);
  }, [isBootLoading, user?.address, user?.walletAddress]);

  // Load preferred chain id on mount
  useEffect(() => {
    let m = true;
    (async () => {
      try {
        const pref = await getPreferredChainId();
        if (!m) return;
        preferredChainRef.current = pref ?? null;
      } catch {}
    })();
    return () => { m = false; };
  }, []);


  // Auto ensure freshness when provider becomes ready while signed in
  useEffect(() => {
    if (isSignedIn && providerStatus === "ready" && provider) {
      ensureFreshProvider().catch(() => {});
    }
  }, [isSignedIn, providerStatus, provider, ensureFreshProvider]);

  // One consolidated effect is declared later, after useAuthSession exposes enrichAndStoreUser
  const didBootRefetchRef = useRef(false);

  // Helpers
  // Removed retry/timeout helpers to simplify provider setup per docs.

  // Session management and actions
  const {
    signInWithWallet,
    signInWithSupabaseSession,
    completeUsername,
    requireAuth: requireAuthRaw,
    skipAuth,
    patchUser: patchUserRaw,
    refreshUser,
    enrichAndStoreUser,
    signOut,
  } = useAuthSession({
    log,
    setIsLoading,
    setIsSignedIn,
    setIsFirstTimeUser,
    setNeedsUsername,
    setProvisionalUser,
    setProvisionalToken,
    setUser,
    liveUserRef: userRef,
    // Passed by reference, not wrapped: a fresh arrow here is a new identity on
    // every render, which invalidates patchUser and every callback built on it.
    setAuthUser,
    setBalancesLoading,
    setChainId: NOOP_SET_CHAIN_ID, // chainId is controlled by provider lifecycle; keep no-op here
    setShowSignInModal: showSignInFromSession,
    getSigningProvider,
    ensureProvider,
    forceReinitProvider,
    adoptProvider,
    fetchAndStoreBalances,
    clearAuthData,
    providerReset: resetProviderState,
    isMountedRef,
    setAuthMethodState,
    didBootRefetchRef,
  });

  useEffect(() => tokenRefreshManager.onSessionInvalidated(() => {
    // SecureStore was cleared by refresh, but React still held the old user.
    // Reset refs immediately so another tap cannot pass the stale auth gate.
    isSignedInRef.current = false;
    userRef.current = null;
    needsUsernameRef.current = false;
    setIsSignedIn(false);
    setUser(null);
    setNeedsUsername(false);
    setProvisionalUser(null);
    setProvisionalToken(null);
    setBalancesLoading(false);
    setAuthMethodState(null);
    setPendingAction(null);
    resetProviderState();
    clearEoaSigningProvider();
    clearSigningProvider();
    clearPersistedNavigationState();
    showSignIn();
  }), [resetProviderState, showSignIn]);

  // Boot hydration
  const retryBootSession = useAuthBoot<User>({
    hasInternet,
    getAuthUser,
    getAuthToken,
    hasSeenAuth: hasSeenAuthOutsideSetup,
    setUser,
    setIsSignedIn,
    setIsFirstTimeUser,
    setIsBootLoading,
    ensureProvider,
    refreshCachedProfile: (cached, token) => enrichAndStoreUser(cached, { refetch: true, expectedToken: token }),
    canRestoreCachedProfile: async (cached, token) => {
      const { isVerifiedCachedProfile, isTokenForCachedUser, getStoredSupabaseUserId } = await import('../libs/auth.utils');
      const { supabase } = await import('../services/supabase');
      const { readStoredSessionUserId } = await import('../libs/supabase-session');
      const { resilientAsyncStorage } = await import('../libs/storage-full');
      // Read from disk, not getSession(): that refreshes an expired token over
      // the network first, which held the splash on most launches. The client
      // still refreshes in the background, and APIs and signing keep their own
      // live-token checks; this only decides whether the cached profile shows.
      const uid = await readStoredSessionUserId(resilientAsyncStorage, (supabase.auth as any).storageKey);
      if (uid) return isVerifiedCachedProfile(cached, token, uid);
      // Wallet-only session: nothing in Supabase to check against, so the
      // token's own address is the proof (see isTokenForCachedUser).
      if (await getStoredSupabaseUserId()) return false;
      return isTokenForCachedUser(cached, token);
    },
    reconcileProfile: async () => {
      if ((await getAuthMethod())?.method !== 'local') return false;
      const { supabase } = await import('../services/supabase');
      const { data } = await supabase.auth.getSession();
      if (!data.session) return false;
      return await signInWithSupabaseSession(data.session.access_token, chainIdRef.current ?? 8453, undefined, data.session.user.id, { allowLocked: true }) === 'linked';
    },
    log,
  });
  retryBootSessionRef.current = retryBootSession;

  /** Who the freshly built provider actually signs as. */
  const getProviderAccount = useCallback(async (): Promise<string | null> => {
    try {
      const prov: any = getSigningProvider();
      const accounts = await prov?.request?.({ method: 'eth_accounts' });
      return Array.isArray(accounts) && accounts[0] ? String(accounts[0]) : null;
    } catch {
      return null;
    }
  }, []);

  // In-place chain switch: persist the new preference, rebuild the local
  // provider on the target chain, and re-authenticate — all without restarting
  // the app, and all undone again if any step of it fails.
  const runSwitch = useCallback(async (targetChainId: number, opts?: SwitchChainOptions) => {
    if (chainIdRef.current === targetChainId && providerStatusRef.current === 'ready') return;
    const chainName =
      (SUPPORTED_NETWORKS as any)?.[targetChainId]?.chainName || _copy("copy.f68ce866a5b4", { defaultValue: "Chain {{value1}}", value1: targetChainId });
    const previousChainId = chainIdRef.current ?? (await getPreferredChainId());
    setIsSwitchingChain(true);
    setSwitchCovers(!opts?.quiet);
    try {
      const address = userRef.current?.walletAddress || userRef.current?.address;
      log.info('switchChain:start', { targetChainId, currentChainId: chainIdRef.current, address: address ? `${address.slice(0,6)}...${address.slice(-4)}` : undefined });

      // 1. Persist preference (cold boots use this chain, and so does the
      //    provider rebuilt in step 3 — it reads the preference to decide
      //    which chain to build on)
      await setPreferredChainId(targetChainId);
      try { setLocalAuthChainId(targetChainId); } catch {}

      // 2. Drop the cached signature so the new session signs fresh — this app
      //    accepts a stored signature for 30 days, the backend for 24 hours.
      //    The auth TOKEN deliberately survives until the new one lands: wiping
      //    it here left a failed switch with no session at all, so the next
      //    request 401'd and the app demanded a fresh sign-in.
      await clearAuthSignature();

      // 3. Tear down and rebuild the provider on the new chain.
      //    forceReinitProvider bypasses the stale-closure guard in ensureProvider,
      //    clears the cached authAdapter and the signing-provider override, and calls
      //    internalInitializeProvider directly (which rebuilds the local EIP-1193
      //    provider from the persisted preferred chain id).
      await forceReinitProvider();

      // 4. Re-authenticate with the backend on the new chain
      if (address) {
        // A smart-account identity has no Safe on a chain AA isn't configured
        // for, so step 3 falls back to the bare EOA there. Signing as one
        // address while the payload claims the other is rejected outright, and
        // going through with it would file every later post from a different
        // backend account — the identity split completeLocalSignIn exists to
        // prevent. Refuse the chain rather than half-perform the switch.
        const signingAddress = await getProviderAccount();
        if (signingAddress && signingAddress.toLowerCase() !== address.toLowerCase()) {
          throw new Error(_copy("copy.fa9e2ccb6de6", { defaultValue: "{{value1}} is not available for this account.", value1: chainName }));
        }
        await signInWithWallet(address, targetChainId);
        log.info('switchChain:reauth:success', { targetChainId });
      }

      if (!opts?.quiet) try { toastSuccess(_copy("copy.af717b4ca2b5", { defaultValue: "Switched to {{value1}}", value1: chainName })); } catch {}
    } catch (e) {
      log.error('switchChain:failed', e as any);
      // Put the wallet back on the chain it came from. Persisting the target up
      // front and never undoing it is what stranded accounts on a chain they
      // could not authenticate on: the preference outlives the failure, so every
      // launch afterwards rebuilt from it and every escape attempt failed the
      // same way.
      if (typeof previousChainId === 'number' && previousChainId !== targetChainId) {
        try {
          await setPreferredChainId(previousChainId);
          try { setLocalAuthChainId(previousChainId); } catch {}
          await forceReinitProvider();
        } catch (restoreError) {
          log.error('switchChain:restore:failed', restoreError as any);
        }
      }
      if (!opts?.quiet) try { toastError(e, _copy("copy.e1c71a6e23fc", { defaultValue: "Couldn't switch network" })); } catch {}
      throw e;
    } finally {
      setIsSwitchingChain(false);
    }
  }, [log, forceReinitProvider, getProviderAccount, signInWithWallet, _copy]);

  // A quiet switch leaves the app usable, so another page can ask for a chain
  // before the first one has landed.
  const switchChain = useCallback(async (targetChainId: number, opts?: SwitchChainOptions) => {
    if (!targetChainId) return;
    await switchInTurnRef.current(targetChainId, () => runSwitch(targetChainId, opts), () => {
      if (!opts?.quiet) setSwitchCovers(true);
    });
  }, [runSwitch]);

  // One consolidated effect, split logically via guards:
  // - Once post-boot, refresh profile details (skip balances)
  // - When provider is ready, fetch balances once per (address, chainId)
  const lastBalancesFetchKeyRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isSignedIn || !user) return;
    // One-time enrich after boot hydration
    if (!isBootLoading && !didBootRefetchRef.current) {
      didBootRefetchRef.current = true;
      try { enrichAndStoreUser(user, { refetch: true }).catch(() => {}); } catch {}
    }
    // Public balance reads do not need an unlocked signing provider.
    if (isSwitchingChain) return;
    if (!chainId) return; // ensure we only fetch for a known active chain
    const addr = user.walletAddress || user.address;
    if (!addr) return;
    const key = `${addr}-${chainId}`;
    if (lastBalancesFetchKeyRef.current === key) return; // already fetched for this combo
    lastBalancesFetchKeyRef.current = key;
    setBalancesLoading(true);
    try { fetchAndStoreBalances(user, chainId).catch(() => {}); } catch {}
  }, [isBootLoading, isSignedIn, user, providerStatus, isSwitchingChain, chainId, enrichAndStoreUser, fetchAndStoreBalances, setBalancesLoading]);
  // Sign-in, enrichment and local persistence moved into useAuthSession hook

  // If user just became signed in and there is a pending protected action, run it
  useEffect(() => {
    if (isSignedIn && pendingAction && !needsUsername) {
      try {
        pendingAction();
      } catch (e) {
        console.warn("[AuthContext] pendingAction failed", e);
      }
      setPendingAction(null);
      setShowSignInModal(false);
    }
  }, [isSignedIn, pendingAction, needsUsername]);

  const requireAuth = useCallback((action: () => void) => {
    log.debug("requireAuth:called", { isSignedIn: isSignedInRef.current, needsUsername: needsUsernameRef.current });
    if (isSignedInRef.current && !needsUsernameRef.current) {
      const address = userRef.current?.walletAddress || userRef.current?.address;
      void (async () => {
        await tokenRefreshManager.ensureFreshToken();
        const token = await getAuthToken();
        if (!token) {
          await tokenRefreshManager.invalidateSession(null);
          return;
        }
        if (isSignedInRef.current && !needsUsernameRef.current &&
            address === (userRef.current?.walletAddress || userRef.current?.address)) await action();
      })().catch((error) => {
        log.error('requireAuth:session-check-failed', error);
        toastError(error);
      });
    } else {
      setPendingAction(() => action);
      showSignIn();
    }
  }, [log, showSignIn]);

  // ── Multi-account (profiles) ──────────────────────────────────────────────
  // Rehydrate React state from the session keys currently on disk. Mobile has
  // no page reload to lean on (dehubweb reloads after a switch), so the same
  // "boot already knows how to hydrate a key set" idea runs in place.
  const rehydrateFromStorage = useCallback(async (options?: { deferProvider?: boolean }) => {
    const restoredUser = await getAuthUser<User>();
    setUser(restoredUser);
    setIsSignedIn(!!restoredUser);
    setNeedsUsername(false);
    setProvisionalUser(null);
    setProvisionalToken(null);
    setBalancesLoading(false);
    didBootRefetchRef.current = true;
    resetProviderState();
    clearEoaSigningProvider();
    clearSigningProvider();
    clearPersistedNavigationState();
    // A profile switch shows the new account first and rebuilds the wallet
    // provider behind it: nothing on screen needs it until the next signature,
    // and waiting on it held the whole switch (and its toast) back.
    const reinit = forceReinitProvider().catch(() => {});
    if (!options?.deferProvider) await reinit;
  }, [resetProviderState, forceReinitProvider]);

  /**
   * The address that was live when Add profile opened.
   *
   * The completion effect below needs to know that a DIFFERENT account is now
   * signed in. It cannot ask "are we signed in", because we already were —
   * that is the whole point of adding a second profile — so testing that alone
   * made the effect fire on the same state change that opened the sheet.
   */
  const addProfileFromRef = useRef<string | null>(null);

  const dismissSignIn = useCallback(() => {
    setShowSignInModal(false);
    setPendingAction(null);
    setAddProfileIntent(false);
    addProfileFromRef.current = null;
    // A sign-in attempt may have displaced the active account before it closed.
    restoreDisplacedProfileIfAny()
      .then(async (restored) => {
        if (!restored) return;
        if (restored.supabase) {
          try {
            const { supabase } = await import('../services/supabase');
            await supabase.auth.setSession({
              access_token: restored.supabase.access_token,
              refresh_token: restored.supabase.refresh_token,
            });
          } catch {}
        }
        await rehydrateFromStorage();
      })
      .catch(() => {});
  }, [rehydrateFromStorage]);

  const openAddProfile = useCallback(() => {
    // Record who is live before anything in the sheet can displace them, so
    // abandoning the attempt can put everything back exactly as it was.
    beginAddProfileAttempt().catch(() => {});
    addProfileFromRef.current =
      (userRef.current?.walletAddress || userRef.current?.address || null)?.toLowerCase() ?? null;
    setAddProfileIntent(true);
    setShowSignInModal(true);
  }, []);

  /**
   * Become another profile saved on this device. Silent when its stored
   * session restores; otherwise the sign-in sheet opens ("Add a profile") and
   * completing it lands on that account.
   */
  const switchToProfile = useCallback(
    async (id: string, options?: { afterLogOut?: boolean }): Promise<boolean> => {
      if (!id) return false;
      const afterLogOut = options?.afterLogOut === true;
      const prevId = await currentProfileId();
      // A cached identity can outlive its access token during offline boot.
      if (id === prevId) {
        if (afterLogOut) return false;
        if (isSignedInRef.current) return true;
        const restored = await retryBootSession();
        if (restored) setShowSignInModal(false);
        else toastError?.(_copy("copy.9e046e5e5d10", { defaultValue: "Could not switch account" }));
        return restored;
      }
      // Freshen the outgoing account's stash first: refresh tokens rotate on
      // use, and the snapshot must hold the one still live server-side.
      try {
        await tokenRefreshManager.ensureFreshToken();
      } catch {}
      log.info('switchToProfile:start', { from: prevId ? `${prevId.slice(0, 12)}...` : null, to: `${id.slice(0, 12)}...` });
      const plan = await beginProfileSwitch(id);
      if (!plan) {
        // Log out tries the next saved account instead of asking to sign in.
        if (!afterLogOut) openAddProfile();
        return false;
      }
      try {
        if (plan.supabase) {
          // Re-seats AND persists the stored Supabase session; raced against a
          // timeout because a hung restore would leave the snapshot guard set
          // and every later tracking write blocked.
          const { supabase } = await import('../services/supabase');
          const { restoreSavedSession } = await import('../libs/supabase-session');
          await restoreSavedSession(supabase.auth.setSession(plan.supabase), plan.uid);
        }
        // Prove the restored session before showing it. A saved login the server
        // has since refused would otherwise flash in as "Switched account", run
        // whatever tap opened the sheet against a dead token, then sign out.
        try {
          await tokenRefreshManager.ensureFreshToken();
        } catch {}
        const restoredToken = await getAuthToken();
        if (!restoredToken || isTokenExpired(restoredToken)) throw new Error('Saved session was refused');
        await rehydrateFromStorage({ deferProvider: true });
        // The new account is on screen: confirm it now. The bookkeeping below
        // is local storage only and nothing the person is waiting on.
        const name = switchedName(await getAuthUser<User>());
        if (!prevId) setShowSignInModal(false);
        if (afterLogOut) {
          toastSuccess(
            name
              ? _copy("settings.loggedOutNowUsing", { defaultValue: "Logged out. Now using {{name}}", name })
              : _copy("copy.d6dad8f19561", { defaultValue: "Switched account" })
          );
        } else {
          toastSuccess(
            name
              ? _copy("copy.af717b4ca2b5", { defaultValue: "Switched to {{value1}}", value1: name })
              : _copy("copy.d6dad8f19561", { defaultValue: "Switched account" })
          );
        }
        try {
          await completeProfileSwitch(id);
        } catch (e) {
          log.warn('switchToProfile:complete:failed', e as any);
        }
        // Boot only trusts the cached profile when the verified marker names it.
        // The marker still described the account switched away from, so the next
        // launch fell back to the Supabase session and could land on that one.
        try {
          const { rememberVerifiedProfile } = await import('../libs/auth.utils');
          const { readStoredSessionUserId } = await import('../libs/supabase-session');
          const { resilientAsyncStorage } = await import('../libs/storage-full');
          const { supabase } = await import('../services/supabase');
          const uid = await readStoredSessionUserId(resilientAsyncStorage, (supabase.auth as any).storageKey);
          const token = await getAuthToken();
          const switched = await getAuthUser<User>();
          const address = switched?.address || switched?.walletAddress;
          if (uid && token && address) await rememberVerifiedProfile(uid, address, token);
          if (switched && token) {
            // Saved profile details can change on another device while this
            // account is inactive. Refresh after restoring the session.
            void enrichAndStoreUser(switched, { refetch: true, force: true, expectedToken: token })
              .then(() => snapshotCurrentSession())
              .catch(() => {});
          }
        } catch {}
        return true;
      } catch (e) {
        log.warn('switchToProfile:failed', e as any);
        // Release builds only keep errors in the device log; the reason is what
        // a failed switch has to be diagnosed from.
        console.error('[switchToProfile] failed:', String((e as any)?.message ?? e));
        await abortProfileSwitch(prevId);
        // A failed switch from the signed-out picker must stay signed out.
        if (isSignedInRef.current) await rehydrateFromStorage();
        // A refused session also asks for sign-in; someone who was signed in
        // before the switch is still signed in as that account.
        if (prevId && isSignedInRef.current) setShowSignInModal(false);
        // After a log out the next saved account is tried instead.
        if (!afterLogOut) toastError?.(_copy("copy.9e046e5e5d10", { defaultValue: "Could not switch account" }));
        return false;
      }
    },
    [log, openAddProfile, rehydrateFromStorage, enrichAndStoreUser, retryBootSession, _copy]
  );

  /**
   * "Log out" from anywhere in the app. Signs out only the account on screen:
   * its session, saved row and this phone's push registration go. When other
   * accounts are saved on this phone, the most recently used one that still
   * restores takes over. Only the last account lands on the sign-in screen.
   */
  const logOut = useCallback<AuthActionsContextType["signOut"]>(async (options) => {
    if (options?.allAccounts) {
      setIsLeavingAccount(true);
      try {
        await signOut(false);
        await clearProfiles();
      } finally {
        setIsLeavingAccount(false);
      }
      return;
    }

    let others: string[] = [];
    try {
      const leaving = await currentProfileId();
      others = (await listProfiles())
        // Never land on someone else's account (a team row) after a log out.
        .filter((p) => p.id !== leaving && !!p.session && !p.team)
        .map((p) => p.id);
    } catch {}
    if (others.length === 0) {
      await signOut();
      return;
    }
    setIsLeavingAccount(true);
    try {
      await signOut();
      for (const id of others) {
        if (await switchToProfile(id, { afterLogOut: true })) return;
      }
      log.warn('logOut:no-saved-account-restored', { tried: others.length });
    } finally {
      setIsLeavingAccount(false);
    }
  }, [log, signOut, switchToProfile]);

  useEffect(() => {
    // Keep the live account's registry copy fresh across background refreshes.
    return tokenRefreshManager.onTokenRefreshed(() => {
      snapshotCurrentSession().catch(() => {});
    });
  }, []);

  // A completed Add profile attempt (a DIFFERENT account is now live) closes
  // the sheet and drops the intent — otherwise the gateway would stay open
  // over a freshly signed-in session.
  //
  // The identity check is what makes this an event rather than a state. Adding
  // a profile starts from a signed-in session, so `isSignedIn && intent` was
  // already true the moment openAddProfile set the intent: the effect ran on
  // that very change, cleared both flags, and the sheet unmounted before
  // anyone could type anything. Multi-account sign-in was unreachable.
  const currentAddress = (user?.walletAddress || user?.address || null)?.toLowerCase() ?? null;
  useEffect(() => {
    if (!isSignedIn || needsUsername || !addProfileIntent) return;
    // Nothing concrete to compare yet — the user object repopulates in stages
    // during a sign-in, and a momentarily absent address is not a new account.
    if (!currentAddress) return;
    // Still the same account: the attempt has not completed yet.
    if (currentAddress === addProfileFromRef.current) return;
    addProfileFromRef.current = null;
    setAddProfileIntent(false);
    setShowSignInModal(false);
  }, [isSignedIn, needsUsername, addProfileIntent, currentAddress]);

  // Skip auth method - allows users to use the app without signing in
  const skipAuthLocal = useCallback(async () => {
    await setHasSeenAuth();
    setIsFirstTimeUser(false);
  }, []);

  const patchUser: AuthContextType["patchUser"] = useCallback(async (update) => {
    const current = userRef.current;
    return await patchUserRaw(current as any, update as any);
  }, [patchUserRaw]);

  // User context - only updates when user object changes
  const userContextValue = useMemo<UserContextType>(() => ({
    user,
  }), [user]);

  // Auth state context - updates on auth state changes
  const authStateContextValue = useMemo<AuthStateContextType>(() => ({
    isLoading: isLoading || isLeavingAccount,
    isBootLoading,
    isSignedIn,
    isFirstTimeUser,
    needsUsername,
    provisionalUser,
    provisionalToken,
    balancesLoading,
  }), [isLoading, isLeavingAccount, isBootLoading, isSignedIn, isFirstTimeUser, needsUsername, provisionalUser, provisionalToken, balancesLoading]);

  // Provider context - updates on wallet/chain changes
  const providerContextValue = useMemo<ProviderContextType>(() => ({
    provider,
    chainId,
    providerStatus,
    authMethod,
    isSwitchingChain,
  }), [provider, chainId, providerStatus, authMethod, isSwitchingChain]);

  // Stable refresh function wrapper
  const refreshUserStable = useCallback(async () => {
    if (userRef.current) await refreshUser(userRef.current);
  }, [refreshUser]);

  // A ban that lands while the app is open: the first refused call reloads the
  // profile once, and AppNavigator swaps to the wallet.
  const checkingBan = useRef(false);
  useEffect(() => onAccountBanned(() => {
    if (checkingBan.current || !userRef.current || userRef.current.isBanned) return;
    checkingBan.current = true;
    void refreshUserStable().catch(() => {}).finally(() => { checkingBan.current = false; });
  }), [refreshUserStable]);

  // Actions context - stable function references (rarely if ever changes)
  const authActionsContextValue = useMemo<AuthActionsContextType>(() => ({
    signOut: logOut,
    skipAuth: skipAuthLocal,
    signInWithWallet,
    signInWithSupabaseSession,
    completeUsername,
    refreshUser: refreshUserStable,
    requireAuth,
    patchUser,
    ensureProvider,
    ensureFreshProvider,
    switchChain,
    openAddProfile,
    switchToProfile,
  }), [logOut, skipAuthLocal, signInWithWallet, signInWithSupabaseSession, completeUsername, refreshUserStable, requireAuth, patchUser, ensureProvider, ensureFreshProvider, switchChain, openAddProfile, switchToProfile]);

  // Legacy combined context value (for backward compatibility with useAuth)
  const authContextValue: AuthContextType = useMemo(() => ({
    user,
    isLoading: isLoading || isLeavingAccount,
    isBootLoading,
    balancesLoading,
    isSignedIn,
    isFirstTimeUser,
    signOut: logOut,
    skipAuth: skipAuthLocal,
    signInWithWallet,
    signInWithSupabaseSession,
    needsUsername,
    provisionalUser,
    provisionalToken,
    completeUsername,
    refreshUser: refreshUserStable,
    requireAuth,
    patchUser,
    provider,
    chainId,
    providerStatus,
    ensureProvider,
    ensureFreshProvider,
    authMethod,
    switchChain,
    isSwitchingChain,
    openAddProfile,
    switchToProfile,
  }), [
    user,
    isLoading,
    isLeavingAccount,
    isBootLoading,
    balancesLoading,
    isSignedIn,
    isFirstTimeUser,
    logOut,
    skipAuthLocal,
    signInWithWallet,
    signInWithSupabaseSession,
    needsUsername,
    provisionalUser,
    provisionalToken,
    completeUsername,
    refreshUserStable,
    requireAuth,
    patchUser,
    provider,
    chainId,
    providerStatus,
    ensureProvider,
    ensureFreshProvider,
    authMethod,
    switchChain,
    isSwitchingChain,
    openAddProfile,
    switchToProfile,
  ]);

  const SignInOverlay: typeof SignInOverlayComponent | null =
    showSignInModal && (needsUsername || addProfileIntent || !isSignedIn)
      ? require("../screens/auth/SignInScreen").SignInOverlay
      : null;

  return (
    <UserContext.Provider value={userContextValue}>
      <AuthStateContext.Provider value={authStateContextValue}>
        <ProviderContext.Provider value={providerContextValue}>
          <AuthActionsContext.Provider value={authActionsContextValue}>
            <AuthContext.Provider value={authContextValue}>
              {children}
              {isSwitchingChain && switchCovers && (
                <FullScreenLoader message={_copy("copy.72381872350b", { defaultValue: "Switching network…" })} />
              )}
              {/* Covers the moment between the account logging out and the
                  next saved one taking over, so the guest Home never flashes. */}
              {isLeavingAccount && (
                <FullScreenLoader message={_copy("settings.signingOut", { defaultValue: "Signing out…" })} />
              )}
              {SignInOverlay && <SignInOverlay onClose={dismissSignIn} />}
            </AuthContext.Provider>
          </AuthActionsContext.Provider>
        </ProviderContext.Provider>
      </AuthStateContext.Provider>
    </UserContext.Provider>
  );
};

// Custom hook to use the auth context
export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
};

export const useUser = (): User | null => {
  const context = useContext(UserContext);
  if (context === undefined) {
    throw new Error("useUser must be used within an AuthProvider");
  }
  return context.user;
};

export const useAuthState = (): AuthStateContextType => {
  const context = useContext(AuthStateContext);
  if (context === undefined) {
    throw new Error("useAuthState must be used within an AuthProvider");
  }
  return context;
};

export const useProvider = (): ProviderContextType => {
  const context = useContext(ProviderContext);
  if (context === undefined) {
    throw new Error("useProvider must be used within an AuthProvider");
  }
  return context;
};

export const useAuthActions = (): AuthActionsContextType => {
  const context = useContext(AuthActionsContext);
  if (context === undefined) {
    throw new Error("useAuthActions must be used within an AuthProvider");
  }
  return context;
};

// Export types for external use
export type { 
  AuthContextType, 
  UserContextType, 
  AuthStateContextType, 
  ProviderContextType, 
  AuthActionsContextType 
};
