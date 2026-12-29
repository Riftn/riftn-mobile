import { apiClient } from "../libs";
import { setAuthToken, setAuthUser, clearAuthData, setRefreshToken, setTokenExpiresAt, getRefreshToken } from "../libs/auth.utils";
import {
  getOrCreateAuthSignature,
  buildAuthRequestPayload,
} from "../libs/web3.auth.sign";
import { User } from "../context/AuthContext";
import { createLogger } from '../libs/logger';
import { submitWalletProof } from '../libs/wallet-challenge';
import { translateCopy as _translateCopy } from '../i18n/copy';
import { forgetHold, holdFieldFor } from "./usernameHold";
import { TWO_FACTOR_REQUIRED_CODE } from '../libs/two-factor-login';
import { profileSaved } from '../libs/profile-saved';

const walletLoginLog = createLogger('WalletLogin');

// Interface for authentication responses
interface AuthResponse {
  user: User;
  token: string;
  refreshToken: string;
  expiresIn: number;
  needsUsername?: boolean;
}

/**
 * Thrown when the backend has no wallet linked to this Supabase identity yet.
 * The caller must fall back to the signature flow, which creates the link —
 * a normal state for a first-ever
 * login on this identity, not an error to surface to the user.
 */
export class WalletNotLinkedError extends Error {
  constructor(message = _translateCopy("copy.f4def7ee0b28", { defaultValue: "No wallet is linked to this login yet." })) {
    super(message);
    this.name = "WalletNotLinkedError";
  }
}

/**
 * Thrown when the backend already has MORE THAN ONE wallet linked to this
 * Supabase identity and refuses to pick one automatically. This is a data
 * state, not a "first login" state — it must never be handled by silently
 * provisioning and linking yet another wallet, since that would add a third
 * conflicting link and make the ambiguity permanently worse. The only
 * correct recovery is the user signing in with the specific wallet they mean
 * to use (Import Wallet), which is unambiguous proof of which account is
 * theirs.
 */
export class WalletLinkAmbiguousError extends Error {
  constructor(message = _translateCopy("copy.e95f83545df9", { defaultValue: "This login is linked to more than one wallet. Sign in with your wallet." })) {
    super(message);
    this.name = "WalletLinkAmbiguousError";
  }
}

export const AuthService = {
  /**
   * Authenticate user with a wallet address
   * */
  async signInWithWallet(
    address: string,
    chainId: number,
    opts?: { privateKey?: string; storePrivateKey?: boolean; web3AuthMeta?: Record<string, any> }
  ): Promise<AuthResponse> {
    let stage = 'signature';
    try {
      const sigMeta = await getOrCreateAuthSignature(
        address,
        undefined,
        chainId
      );
      const authPayload = buildAuthRequestPayload(address, sigMeta);
      const body: Record<string, any> = { chainId, ...authPayload };
      // Wallet ownership is proven by the signature. Legacy callers may still
      // pass a local key in opts, but it must never enter an HTTP request.
      if (opts?.web3AuthMeta && typeof opts.web3AuthMeta === "object") {
        body.web3AuthMeta = opts.web3AuthMeta;
        // Prove ownership of the Supabase identity named in web3AuthMeta.
        // The backend only stores an identity link it can verify (token
        // subject must equal verifierId) and then makes it EXCLUSIVE across
        // accounts; without the token it drops any link that would collide
        // with another account — see backend vetSupabaseIdentityLink.
        try {
          const { getSupabaseAccessToken } = await import("./auth/supabaseAuth.service");
          const supabaseToken = await getSupabaseAccessToken();
          if (supabaseToken) body.supabaseAccessToken = supabaseToken;
        } catch {}
      }
      stage = 'session';
      const response = await submitWalletProof(sigMeta,
        () => getOrCreateAuthSignature(address, undefined, chainId),
        proof => apiClient.post<AuthResponse>(
          "/mobile/auth",
          { ...body, ...buildAuthRequestPayload(address, proof) },
          { isAuthRequired: false, retrySession: true },
        ),
      );
      // Only session tokens are reusable. Do not persist a spent wallet proof.
      const augmentedUser = { ...response.user } as any;
      // isNewAccount ALONE, exactly as dehubweb decides it (AuthProvider's
      // applyAuthenticatedSession / setRequiresUsername). This used to also
      // require `!response.user.username`, which silently skipped the whole
      // profile step for every sign-up the backend hands a placeholder
      // username to — the account is then stuck on an auto-generated name the
      // user was never shown, never asked about, and never told to change.
      const needsUsername = !!(response as any)?.result?.isNewAccount;
      const storeTokens = async () => {
        await setAuthToken(response.token);
        if (response.refreshToken) await setRefreshToken(response.refreshToken);
        if (response.expiresIn) await setTokenExpiresAt(Date.now() + response.expiresIn * 1000);
      };
      if (needsUsername) {
        // Store token immediately so username update calls are authenticated
        await storeTokens();
        return { user: augmentedUser, token: response.token, refreshToken: response.refreshToken, expiresIn: response.expiresIn, needsUsername };
      }
      await storeTokens();
      return {
        user: augmentedUser,
        token: response.token,
        refreshToken: response.refreshToken,
        expiresIn: response.expiresIn,
        needsUsername: false,
      };
    } catch (error) {
      walletLoginLog.error('wallet login failed', { stage, address: address.toLowerCase() }, error);
      console.error("Wallet sign in error:", error);
      throw error;
    }
  },

  /**
   * Exchange a Supabase access token (Google/email sign-in) for a Riftn
   * session, with no wallet signature — used to recognize an account this
   * Supabase identity is already linked to (established previously by
   * signInWithWallet's web3AuthMeta), instead of always minting a new local
   * wallet on first mobile login.
   *
   * Mirrors dehubweb's authenticateWithSupabaseSession. The backend does not
   * create or move accounts; it may repair a stale identity link only after it
   * independently confirms expectedAddress from the authenticated Supabase
   * wallet row. A genuinely new identity still falls back to signing.
   */
  async authenticateWithSupabaseSession(
    supabaseAccessToken: string,
    expectedAddress?: string,
  ): Promise<AuthResponse> {
    try {
      const response = await apiClient.post<any>(
        "/web/auth/supabase",
        expectedAddress ? { expectedAddress } : {},
        {
          isAuthRequired: false,
          // Sent as a header rather than in the body so it does not land in
          // request logs that record bodies.
          headers: { Authorization: `Bearer ${supabaseAccessToken}` },
          // Failures here are normal control flow (409 not-linked on every
          // first login, ambiguous-link on polluted identities) and are fully
          // handled below — mirrors the web client, which logs these as a
          // warn and falls back to signing instead of surfacing an error.
          quiet: true,
          retrySession: true,
        }
      );
      // isNewAccount alone — same rule as signInWithWallet above and as web.
      const needsUsername = !!response?.result?.isNewAccount;
      // Do NOT persist Riftn tokens here — signInWithSupabaseSession validates
      // the resolved address against user_wallets before adopting. Writing tokens
      // early let a polluted web3AuthMeta link (shubham_new) stick even when the
      // cloud wallet row names a different address (shubham_new2).
      return {
        user: response.user,
        token: response.token,
        refreshToken: response.refreshToken,
        expiresIn: response.expiresIn,
        needsUsername,
      };
    } catch (error: any) {
      const isAmbiguous =
        error?.code === "WALLET_LINK_AMBIGUOUS" ||
        /more than one wallet/i.test(error?.message || "");
      if (isAmbiguous) throw new WalletLinkAmbiguousError(_translateCopy("copy.dcc4b20621e4", { defaultValue: "This login is linked to more than one profile. Contact support." }));
      if (error?.code === "WALLET_NOT_LINKED") {
        throw new WalletNotLinkedError(error?.message);
      }
      console.error("Supabase session auth error:", error);
      throw error;
    }
  },

  /**
   * Move this login's existing Riftn account onto `address`, a wallet that has
   * just been created to replace one nobody can open any more.
   *
   * Accounts are keyed by wallet address, so without this a replacement wallet
   * is a signup: generated username, no posts, no followers — and the old
   * account keeps the handle forever, because availability is checked across
   * every account. Losing a device-bound key cost people their identity rather
   * than just their keys.
   *
   * ORDER MATTERS. This must be called BEFORE signing in with the new wallet.
   * A signature login sends `web3AuthMeta`, and the backend's
   * vetSupabaseIdentityLink makes that link exclusive by unsetting it on every
   * other account — including the very account being rescued, after which
   * there is nothing left to look it up by.
   *
   * Does not store the session it gets back. The caller signs in immediately
   * afterwards and that mints its own; going through the normal path keeps one
   * definition of "signed in" instead of two.
   *
   * @param address the address the account will be registered under — the Safe
   *                smart account where there is one, matching what
   *                completeLocalSignIn authenticates with.
   */
  async rotateWallet(
    address: string,
    chainId: number,
    /**
     * Settings → Reset wallet only: the account on screen (the API refuses to
     * move any other), the authenticator code for two-step accounts, and
     * strict, which turns a refused move into an error instead of carrying on.
     */
    options?: { expectedFromAddress?: string; twoFactorCode?: string; strict?: boolean },
  ): Promise<void> {
    // `require`, not `await import`: still lazy — which keeps the Supabase
    // client off this module's eval path, the reason signInWithWallet defers
    // it too — but jest cannot run a dynamic import callback without
    // --experimental-vm-modules, so `import()` here is untestable.
    const { getSupabaseAccessToken } =
      require("./auth/supabaseAuth.service") as typeof import("./auth/supabaseAuth.service");
    const supabaseAccessToken = await getSupabaseAccessToken();
    if (!supabaseAccessToken) {
      throw new Error(
        _translateCopy("copy.80a14dd6196c", { defaultValue: "Sign in again with your phone, email or Google account to finish creating your new wallet." }),
      );
    }

    const sign = () => getOrCreateAuthSignature(address, undefined, chainId, 'rotate-wallet');
    const sigMeta = await sign();

    try {
      await submitWalletProof(sigMeta, sign, proof => apiClient.post(
        "/auth/rotate-wallet",
        {
          chainId, ...buildAuthRequestPayload(address, proof), supabaseAccessToken,
          ...(options?.expectedFromAddress ? { expectedFromAddress: options.expectedFromAddress.toLowerCase() } : {}),
          ...(options?.twoFactorCode ? { twoFactorCode: options.twoFactorCode } : {}),
        },
        { isAuthRequired: false },
      ),
      );
    } catch (error: any) {
      if (error?.code === "WALLET_LINK_AMBIGUOUS") {
        throw new WalletLinkAmbiguousError(error?.message);
      }
      if (error?.code === "WALLET_NOT_LINKED") {
        throw new WalletNotLinkedError(error?.message);
      }
      // The move is done; the API only held back the session it would have
      // handed out because the account uses two-step sign-in. The sign-in
      // that follows asks for the code.
      if (error?.code === TWO_FACTOR_REQUIRED_CODE && !options?.strict) return;
      throw error;
    }
  },

  /**
   * An unfinished signup can have a cloud wallet without a Riftn profile.
   * Only a confirmed missing profile permits signup with the replacement;
   * expired identity sessions, conflicting links and other failures must stop.
   */
  async rotateWalletForReplacement(address: string, chainId: number): Promise<void> {
    try {
      await AuthService.rotateWallet(address, chainId);
    } catch (error) {
      if (!(error instanceof WalletNotLinkedError)) throw error;
    }
  },

  /**
   * Check username availability (assumed endpoint /check-username?username=)
   * Adjust path if backend differs.
   */
  async checkUsernameAvailability(
    rawUsername: string
  ): Promise<{ available: boolean; message?: string; failed?: boolean }> {
    if (!rawUsername || typeof rawUsername !== "string")
      return { available: false, message: _translateCopy("copy.08086257d7b1", { defaultValue: "Username required" }) };
    const username = rawUsername.trim();
    if (username.length < 3 || username.length > 30)
      return { available: false, message: _translateCopy("copy.c626f6220998", { defaultValue: "3-30 chars required" }) };
    if (!/^[a-zA-Z0-9_]+$/.test(username))
      return { available: false, message: _translateCopy("copy.2a1ddf7ce70a", { defaultValue: "Only letters, numbers, _" }) };
    try {
      // A name this install reserved reads as available to it, taken to others.
      const holdToken = holdFieldFor(username);
      const res = await apiClient.get<any>(
        `/username/check?username=${encodeURIComponent(username)}${holdToken ? `&holdToken=${holdToken}` : ""}`,
        { isAuthRequired: false }
      );
      // Expected shape: { status, available, username }
      if (res?.status === true && typeof res.available === "boolean") {
        return {
          available: res.available,
          message: res.available ? _translateCopy("setProfile.available", { defaultValue: "Available" }) : _translateCopy("copy.c76e6790bc5b", { defaultValue: "Taken" }),
        };
      }
      return { available: false, message: res?.message || _translateCopy("copy.ca1844969742", { defaultValue: "Unavailable" }) };
    } catch (e: any) {
      console.warn(
        "[AuthService] checkUsernameAvailability error",
        e?.message || e
      );
      return { available: false, failed: true, message: _translateCopy("copy.a8a25eeb73a1", { defaultValue: "Lookup failed" }) };
    }
  },

  /**
   * Update username/profile via FormData (endpoint assumed /update_profile)
   * Uses provided token (not yet persisted) to authorize.
   */
  async updateUsername(username: string, token: string): Promise<User> {
    throw new Error("updateUsername deprecated; use updateProfile");
  },

  async updateProfile(data: Record<string, any>): Promise<Partial<User>> {
    const formData = new FormData();
    Object.entries(data).forEach(([k, v]) => {
      if (v !== undefined && v !== null) formData.append(k, typeof v === 'boolean' ? String(v) : v as any);
    });
    // The name reserved from a free profile link: lets the server hand it over.
    const usernameHold = data.username ? holdFieldFor(String(data.username)) : null;
    if (usernameHold) formData.append("usernameHold", usernameHold);
    const body = await apiClient.post<any>("/update_profile", formData, {
      isAuthRequired: true,
    });
    if (body?.error || body?.result === false)
      throw new Error(
        body?.error_msg || body?.message || _translateCopy("copy.e51c5f7d0545", { defaultValue: "Profile update failed" })
      );
    if (usernameHold) forgetHold();
    if (["username", "displayName", "avatar", "avatarImg", "removeAvatar"].some((field) => field in data)) profileSaved();
    return data as Partial<User>;
  },

  /**
   * Sign out the current user
   */
  async signOut(): Promise<void> {
    try {
      // Revoke the refresh token on the backend (best-effort)
      const refreshToken = await getRefreshToken();
      if (refreshToken) {
        try {
          await apiClient.post('/auth/logout', { refreshToken });
        } catch {}
      }

      // Clear local auth data
      await clearAuthData();
    } catch (error) {
      console.error("Sign out error:", error);
      // Clear local auth data even if API call fails
      await clearAuthData();
      throw error;
    }
  },

  /**
   * Log out from all devices — revokes all refresh tokens for the user
   */
  async logoutAllDevices(): Promise<void> {
    try {
      await apiClient.post('/auth/logout-all', {});
    } catch (error) {
      console.error("Logout all devices error:", error);
    }
    await clearAuthData();
  },

  /**
   * Update the user's profile
   * @param userData Partial user data to update
   * @returns Promise with updated user data
   */
  // (JSON patch updateProfile removed in favor of FormData version above)
};
