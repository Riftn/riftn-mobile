// Shared post-Supabase-login flow — mirrors dehubweb's proceedToWalletPhase +
// completeLoginWithoutUnlock. Used by the shared native sign-in flow.
import { ChainId } from "../config/constants";
import {
  getPreferredChainId,
  getAuthToken,
  getAuthUser,
  clearAuthData,
  setStoredSupabaseUserId,
  getStoredSupabaseUserId,
} from "./auth.utils";
import { createLogger } from "./logger";
import { translateCopy as _translateCopy } from "../i18n/copy";
import { advanceAuthTrace, beginAuthTrace, readAuthTrace } from './auth-trace';
import {
  resolveEvmWalletForIdentity,
  releaseWalletKeyForSignIn,
  retryPendingResetCleanup,
  createAndSaveEvmWalletForIdentity,
} from "./identity-wallet";
import { markWalletSecureOffer } from "./wallet-core/secure-offer";
import { stageIncomingIdentity } from "./profiles";
import { fetchWalletReliably } from "./wallet-core/store";
import { getSupabaseUserId } from "../services/auth/supabaseAuth.service";
import { getPendingWalletReplacement, noteReplacementFinished, settleFinishedReplacement } from './wallet-core/replacement';
import { AuthService } from '../services';
import type { SupabaseSessionExchangeResult } from "../hooks/useAuthSession";
import type { WalletSetupRequest } from "../components/auth/WalletSetupScreen";

const log = createLogger("provision-and-sign-in");

const TARGET_CHAIN_ID = ChainId.BASE_MAINNET;

export type ProvisionOutcome =
  | { kind: "signed-in" }
  | { kind: "wallet-setup"; request: WalletSetupRequest }
  | { kind: "error"; message: string };

export type ProvisionDeps = {
  getSupabaseAccessToken: () => Promise<string | null>;
  signInWithSupabaseSession: (
    accessToken: string,
    chainId: number,
    expectedAddress?: string,
    supabaseUserId?: string,
    opts?: { allowLocked?: boolean }
  ) => Promise<SupabaseSessionExchangeResult>;
  completeLocalSignIn: (
    address: string,
    privateKey: string,
    web3AuthMeta?: Record<string, any>,
    opts?: { beforeSignIn?: (address: string, chainId: number) => Promise<void> },
  ) => Promise<void>;
  getSupabaseAuthMeta: () => Promise<Record<string, any> | undefined>;
  provisionSolanaAddressForWallet: (
    address: string,
    privateKey: string
  ) => Promise<unknown>;
};

async function ensureSessionMatchesSupabaseIdentity(supabaseUserId: string): Promise<void> {
  const [cachedUid, token, user, liveSupabaseUid] = await Promise.all([
    getStoredSupabaseUserId(),
    getAuthToken(),
    getAuthUser<Record<string, unknown>>(),
    getSupabaseUserId(),
  ]);

  const activeSupabaseUid = liveSupabaseUid || supabaseUserId;
  const identityIsUnknownOrDifferent = !cachedUid || cachedUid !== activeSupabaseUid;
  const hasUntaggedStaleSession = !cachedUid && !!(token || user);

  if ((identityIsUnknownOrDifferent || hasUntaggedStaleSession) && (token || user)) {
    log.info("provision:staging-outgoing-session", {
      cachedUid: cachedUid ? `${cachedUid.slice(0, 8)}...` : null,
      activeSupabaseUid: `${activeSupabaseUid.slice(0, 8)}...`,
      untagged: hasUntaggedStaleSession,
    });
    // Stage, not clear.
    //
    // This ran clearAuthData, which deletes the token, user and address
    // outright. Further down the sign-in, displacesAnotherAccount decides
    // whether the account being replaced should be saved to the profile list —
    // and it answers that by reading those exact keys. Having just deleted
    // them it always answered no, so the outgoing account was never written
    // anywhere and simply ceased to exist on the device.
    //
    // stageIncomingIdentity does everything clearAuthData did — the same
    // session keys, the same Supabase entries — and preserves the outgoing
    // account into the profile list first, which is what makes a second login
    // additive. Add profile was never affected because it adopts the live
    // account before reaching here; every other route into a sign-in was.
    try {
      await stageIncomingIdentity(supabaseUserId);
    } catch (e) {
      // Never block a sign-in on the bookkeeping. Worst case is the old
      // behaviour: the outgoing account is not saved.
      log.warn("provision:stageIncomingIdentity:error", e);
      // Clear Riftn credentials without signing out the incoming identity.
      await clearAuthData();
    }
  }
}

async function markSupabaseIdentitySignedIn(supabaseUserId: string): Promise<void> {
  try {
    await setStoredSupabaseUserId(supabaseUserId);
  } catch (e) {
    log.warn("provision:setStoredSupabaseUserId:error", e);
  }
  // Finishes a wallet reset whose cleanup was interrupted. A no-op without a
  // marker, and it re-validates against the live row before touching anything.
  // Deliberately not awaited: it must never delay or fail a sign-in.
  void retryPendingResetCleanup(supabaseUserId).catch((e) =>
    log.warn("provision:retryPendingResetCleanup:error", e)
  );
  // The same for a reset whose app closed after the profile had moved.
  void (async () => {
    const user = await getAuthUser<{ walletAddress?: string; address?: string }>();
    await settleFinishedReplacement(supabaseUserId, user?.walletAddress || user?.address);
  })().catch((e) => log.warn("provision:settleFinishedReplacement:error", e));
}

async function waitForSupabaseSession(expectedUserId: string): Promise<void> {
  for (let i = 0; i < 40; i++) {
    const uid = await getSupabaseUserId();
    if (uid === expectedUserId) return;
    await new Promise((r) => setTimeout(r, 50));
  }
  log.warn("provision:supabase-session-wait-timeout", {
    expectedUserId: `${expectedUserId.slice(0, 8)}...`,
  });
}

async function trySessionExchange(
  accessToken: string,
  chainId: number,
  expectedAddress: string | undefined,
  supabaseUserId: string,
  deps: ProvisionDeps,
  opts?: { allowLocked?: boolean }
): Promise<SupabaseSessionExchangeResult> {
  try {
    return await deps.signInWithSupabaseSession(
      accessToken,
      chainId,
      expectedAddress,
      supabaseUserId,
      opts
    );
  } catch (e) {
    log.warn("provision:session-exchange:unexpected-error", e);
    return "failed";
  }
}

/**
 * After Supabase identity is established (Google/email), finish Riftn sign-in.
 *
 * The server selects the linked profile. A brand-new identity gets its wallet
 * made silently on this device; securing it waits for the first wallet action.
 */
export async function provisionAndSignIn(
  supabaseUserId: string,
  deps: ProvisionDeps
): Promise<ProvisionOutcome> {
  if (!readAuthTrace().auth_attempt_id) beginAuthTrace('resume');
  advanceAuthTrace('identity-established', supabaseUserId);
  log.trace?.('identity-established');
  try {
    const outcome = await provisionAndSignInInner(supabaseUserId, deps);
    log.trace?.(`provision-${outcome.kind}`, outcome.kind === 'error' ? { reason: outcome.message } : {});
    return outcome;
  } catch (e) {
    log.error("provision:unhandled-error", e);
    // eslint-disable-next-line no-console
    console.error("[provision] unhandled error", e);
    const msg = e instanceof Error ? e.message : _translateCopy("copy.d067d2d39ef1", { defaultValue: "Sign-in failed. Try again." });
    return { kind: "error", message: msg };
  }
}

async function provisionAndSignInInner(
  supabaseUserId: string,
  deps: ProvisionDeps
): Promise<ProvisionOutcome> {
  if (!supabaseUserId || typeof supabaseUserId !== "string") {
    log.error("provision:invalid-supabase-user-id", { supabaseUserId });
    return { kind: "error", message: _translateCopy("copy.da607aea6b21", { defaultValue: "Google sign-in didn't work. Try again." }) };
  }

  await ensureSessionMatchesSupabaseIdentity(supabaseUserId);
  await waitForSupabaseSession(supabaseUserId);

  const [preferred, accessToken] = await Promise.all([
    getPreferredChainId(), deps.getSupabaseAccessToken(),
  ]);
  if (!accessToken) return { kind: "error", message: _translateCopy("copy.de1ad7135e96", { defaultValue: "Your sign-in session expired. Sign in again." }) };

  // Profile access is decided by the server's verified identity link, before
  // looking at wallet storage. Never release a key merely to enter the app.
  const outcome = await trySessionExchange(
    accessToken, preferred ?? TARGET_CHAIN_ID, undefined, supabaseUserId, deps,
    { allowLocked: true },
  );
  log.trace?.('profile-exchange-result', { outcome });
  if (outcome === "linked") {
    await markSupabaseIdentitySignedIn(supabaseUserId);
    return { kind: "signed-in" };
  }
  // A saved replacement can deliberately disagree with the profile until its
  // rotation finishes. Resume only that durable, identity-owned reset; other
  // failed exchanges must never escalate into a signature login.
  let pendingReplacement = false;
  if (outcome !== 'not-linked') {
    const lookup = await fetchWalletReliably(supabaseUserId);
    if (!lookup.failed && lookup.wallet) {
      pendingReplacement = !!await getPendingWalletReplacement(supabaseUserId, lookup.wallet.ethAddress);
    }
    if (!pendingReplacement) {
      return { kind: "error", message: _translateCopy("copy.62dafb71c505", { defaultValue: "Could not finish signing in to your profile. Try again." }) };
    }
  }

  // The server has confirmed no profile is linked, and the exchange already sent
  // this identity's wallet address, so no profile exists at it either. A wallet
  // here therefore belongs to a sign-up that stopped between saving the wallet
  // and registering the profile (app closed on the backup screen, or the
  // register call failed). Its signature is what finishes that sign-up.
  // Answering with an error instead sent these people back to the sign-in
  // screen on every attempt.
  const resolution = await resolveEvmWalletForIdentity(supabaseUserId);
  log.trace?.('wallet-resolution', { wallet_state: resolution.status });
  switch (resolution.status) {
    case "needs-create-password":
      break;
    case "needs-unlock":
      log.warn("provision:resume-unfinished-signup", { mode: "unlock" });
      return {
        kind: "wallet-setup",
        request: { mode: "unlock", supabaseUserId, address: resolution.address, payload: resolution.payload },
      };
    case "needs-biometric-unlock":
      log.warn("provision:resume-unfinished-signup", { mode: "biometric-unlock" });
      return {
        kind: "wallet-setup",
        request: { mode: "biometric-unlock", supabaseUserId, address: resolution.address, payload: resolution.payload },
      };
    case "needs-web-passkey-sync":
      log.warn("provision:resume-unfinished-signup", { mode: "web-passkey-sync" });
      return {
        kind: "wallet-setup",
        request: { mode: "web-passkey-sync", supabaseUserId, address: resolution.address },
      };
    case "ready": {
      log.warn("provision:resume-unfinished-signup", { mode: "ready" });
      const privateKey = await releaseWalletKeyForSignIn(resolution.address);
      if (!privateKey) {
        return { kind: "error", message: _translateCopy("copy.79b08da3d3f9", { defaultValue: "Unlock your wallet to finish signing up." }) };
      }
      try {
        await deps.provisionSolanaAddressForWallet(resolution.address, privateKey);
      } catch {
        // Best-effort, as in the wallet-setup sign-in: never blocks the sign-up.
      }
      const replacement = pendingReplacement || !!await getPendingWalletReplacement(supabaseUserId, resolution.address);
      await deps.completeLocalSignIn(resolution.address, privateKey, await deps.getSupabaseAuthMeta(),
        replacement ? { beforeSignIn: (address, chainId) => AuthService.rotateWalletForReplacement(address, chainId) } : undefined);
      if (replacement) await noteReplacementFinished(resolution.address);
      await markSupabaseIdentitySignedIn(supabaseUserId);
      return { kind: "signed-in" };
    }
    default:
      return { kind: "error", message: _translateCopy("copy.0cc561cff5de", { defaultValue: "Could not check your wallet. Try again." }) };
  }
  // Read the row once more before minting: one that appeared since the
  // resolution above, or one that could not be read, must never be
  // overwritten by a new wallet.
  const { wallet, failed } = await fetchWalletReliably(supabaseUserId);
  if (failed || wallet) {
    return { kind: "error", message: _translateCopy("copy.62dafb71c505", { defaultValue: "Could not finish signing in to your profile. Try again." }) };
  }
  // A brand-new account. The backend only creates an account from a wallet
  // signature, so the wallet is made here under this device's key and the
  // person goes straight into the app. Asking them to secure it at the door
  // is what App Review hit: Continue with Apple, then a wallet panel before
  // the app had even opened. "Secure your wallet" now waits for the first
  // action that uses the wallet (see wallet-core/secure-offer).
  //
  // Nothing is looked up by email or phone on the way. The server has not
  // linked this login and it has no wallet of its own, so it is a new account,
  // whichever older account its email may once have belonged to. Moving an
  // account from the old sign-in is a support request now, not a sign-in step.
  const created = await createAndSaveEvmWalletForIdentity(supabaseUserId, { kind: "biometric" });
  await markWalletSecureOffer(supabaseUserId, created.address);
  try {
    await deps.provisionSolanaAddressForWallet(created.address, created.privateKey);
  } catch {
    // Best-effort, as in the wallet-setup sign-in: never blocks the sign-up.
  }
  await deps.completeLocalSignIn(created.address, created.privateKey, await deps.getSupabaseAuthMeta());
  await markSupabaseIdentitySignedIn(supabaseUserId);
  return { kind: "signed-in" };
}

/** Call after wallet unlock/create sign-in completes successfully. */
export async function markProvisionedIdentity(supabaseUserId: string): Promise<void> {
  await markSupabaseIdentitySignedIn(supabaseUserId);
}
