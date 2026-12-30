/**
 * The wallet unlock sheet, mounted once for the whole app.
 *
 * Sign-in no longer requires an openable wallet (see libs/wallet-lock and
 * libs/provision-and-sign-in), so the question "can you open your wallet?"
 * moved from the door to the moment it matters — posting, tipping, minting,
 * staking, exporting a key. The locked provider shim raises it by calling
 * requestWalletUnlock; this component is what renders the answer.
 *
 * It reuses WalletSetupScreen rather than growing a second unlock UI, so the
 * password rules, the biometric path and the recovery-phrase restore behave
 * identically whether they are reached at login or mid-session.
 *
 * Every outcome of the wallet lookup lands on a sheet. This used to return
 * false silently for three of them — no Supabase identity, no wallet row, a
 * web-passkey row — and the only thing the user ever saw was a "wallet is
 * locked" toast telling them to unlock something that could not be unlocked.
 * Now the two "nothing anywhere can open this" states get the restore form
 * (recovery phrase / private key, pinned to the session's address), and the
 * web-passkey state gets its own existing screen. Only a cancelled device
 * check and an unreachable wallet record still come back false, and each says
 * so in the toast.
 *
 * Replacement cancels the action requesting the old signature, archives the
 * old wallet, and moves the existing profile before authenticating the new
 * smart wallet. External-wallet sessions still use their own recovery route.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import i18n from "i18next";
import WalletSetupScreen, { type WalletSetupRequest, type CreateProtection, type CreateResult } from "./WalletSetupScreen";
import WhenOpened from "../ui/WhenOpened";
import {
  registerWalletUnlockHandler,
  registerWalletSecureHandler,
  setWalletUnlockRefusal,
  openWalletUnlockPrompt,
  closeWalletUnlockPrompt,
} from "../../libs/wallet-lock";
import { readWalletSecureOffer, clearWalletSecureOffer } from "../../libs/wallet-core/secure-offer";
import { hasBiometricWrapKey, unlockWithBiometrics } from "../../libs/wallet-core/biometric-unlock";
import { getSupabaseUserId } from "../../services/auth/supabaseAuth.service";
import {
  resolveEvmWalletForIdentity,
  finishWalletUnlock,
  finishBiometricUnlock,
  finishPasskeyUnlock,
  releaseWalletKeyForSignIn,
  switchActiveWalletForIdentity,
  createAndSaveEvmWalletForIdentity,
  type EvmWalletResolution,
} from "../../libs/identity-wallet";
import {
  rememberSuccessfulWalletUnlock,
  upsertLocalAccount,
} from "../../libs/wallets.local";
import { getAuthUser } from "../../libs/auth.utils";
import { decryptString, getPayloadKdf, type EncryptedPayload } from "../../libs/wallet-core/crypto";
import { deriveFromSecret, generateMnemonic12 } from "../../libs/wallet-core/derive";
import { fetchWalletReliably } from '../../libs/wallet-core/store';
import { replacementStillPending } from '../../libs/wallet-core/replacement';
import { finishWalletReplacement } from '../../libs/wallet-core/finish-replacement';
import { verifyWalletKeyForAccount } from '../../libs/wallet-core/local-key-recovery';
import { assertWalletAddress } from '../../libs/wallet-core/assert-wallet-address';
import { setupSmartAccountInTime } from "../../libs/wallet-core/smart-account-in-time";
import { getPreferredChainId } from "../../libs/auth.utils";
import { ChainId } from "../../config/constants";
import { useAuthActions } from "../../context/AuthContext";
import { setSigningProvider } from "../../libs/provider.registry";
import { getAppKitInstance } from "../../config/reown.config";
import { createLogger } from "../../libs/logger";

const log = createLogger("WalletUnlockHost");

type Pending = {
  request: WalletSetupRequest;
  /** The address this session is signed in as — see adoptKeyForSession. */
  sessionAddress: string | null;
  resolve: (unlocked: boolean) => void;
};

/**
 * Put the freshly-opened key where the provider will look for it.
 *
 * `finishWalletUnlock` stores it under the address the seed derives to — the
 * plain EOA. Most accounts are signed in as their Safe smart account instead
 * (completeLocalSignIn resolves it before authenticating), and
 * LocalProviderAdapter looks the key up by that signed-in address; it expects
 * to find the owner EOA key filed under the Safe, which is exactly what
 * isSmartAccountAddress downstream of it tests for. Writing only the EOA entry
 * would leave the rebuild unable to find anything and the unlock would look
 * like it had silently failed.
 */
async function adoptKeyForSession(
  supabaseUserId: string | null,
  expectedWalletAddress: string,
  privateKey: string,
  sessionAddress: string | null,
): Promise<void> {
  // The cloud row may name the EOA or its Safe. Derive the actual key owner
  // and verify BOTH the row and the signed-in account before writing aliases.
  const owner = await verifyWalletKeyForAccount(privateKey, expectedWalletAddress, sessionAddress);
  const ownerAddress = owner.ethAddress;
  if (supabaseUserId) {
    await finishWalletUnlock(supabaseUserId, ownerAddress, privateKey);
  } else {
    await upsertLocalAccount({ address: ownerAddress, privateKey });
  }
  if (sessionAddress && sessionAddress.toLowerCase() !== ownerAddress.toLowerCase()) {
    await upsertLocalAccount({ address: sessionAddress, privateKey });
    log.info("adoptKeyForSession:filed-under-session-address", {
      owner: `${ownerAddress.slice(0, 6)}...${ownerAddress.slice(-4)}`,
      session: `${sessionAddress.slice(0, 6)}...${sessionAddress.slice(-4)}`,
    });
  }
}

/**
 * Does `secret` open the wallet this session is signed in as? Both the raw
 * EOA and the Safe smart account it owns count, since sessions run as either.
 */
async function secretMatchesSession(
  derivedEoa: string,
  privateKey: string,
  sessionAddress: string,
): Promise<boolean> {
  if (derivedEoa.toLowerCase() === sessionAddress.toLowerCase()) return true;
  const chainId = (await getPreferredChainId().catch(() => null)) ?? ChainId.BASE_MAINNET;
  // Outside the try: no connection is not the same answer as "wrong wallet".
  const aa = await setupSmartAccountInTime(derivedEoa, privateKey, chainId);
  try {
    if (!aa) return false;
    const accounts = (await aa.request({ method: "eth_accounts" })) as string[];
    return !!accounts?.[0] && accounts[0].toLowerCase() === sessionAddress.toLowerCase();
  } catch (e) {
    log.warn("secretMatchesSession:aa-resolve-failed", e);
    return false;
  }
}

async function sessionAddressOf(): Promise<string | null> {
  const user = await getAuthUser<any>().catch(() => null);
  return user?.walletAddress || user?.address || null;
}

const WalletUnlockHost: React.FC = () => {
  const { signOut, signInWithWallet } = useAuthActions();
  const [pending, setPending] = useState<Pending | null>(null);
  // Held separately from state so the resolver survives the unmount-safety
  // checks below: a promise nobody settles would hang the signing call that
  // is waiting on it forever, which is worse than a refused unlock.
  const pendingRef = useRef<Pending | null>(null);
  const replacementSecretRef = useRef<string | null>(null);
  // The replacement once saved, so finishing does not derive it again.
  const replacementRef = useRef<{ address: string; privateKey: string } | null>(null);
  // The saved wallet of a silent sign-up, while "Secure your wallet" is up.
  const securePayloadRef = useRef<EncryptedPayload | null>(null);

  const settle = useCallback((unlocked: boolean) => {
    const current = pendingRef.current;
    pendingRef.current = null;
    replacementSecretRef.current = null;
    replacementRef.current = null;
    securePayloadRef.current = null;
    setPending(null);
    closeWalletUnlockPrompt();
    if (current) {
      log.error("unlock:sheet-settled", { unlocked, mode: current.request.mode });
      current.resolve(unlocked);
    }
  }, []);

  useEffect(() => {
    const unregister = registerWalletUnlockHandler(async () => {
      // Two independent reads (Supabase session, SecureStore): neither throws,
      // so they run together instead of one after the other on a tap path.
      const [supabaseUserId, sessionAddress] = await Promise.all([getSupabaseUserId(), sessionAddressOf()]);

      const ask = async (request: WalletSetupRequest) => {
        // The sheet that asked (tip, gift, checkout) is its own modal window;
        // it has to step aside first or this one opens behind it.
        await openWalletUnlockPrompt();
        return new Promise<boolean>((resolve) => {
          const next: Pending = { request, sessionAddress, resolve };
          pendingRef.current = next;
          setPending(next);
        });
      };

      const refuse = (why: string, message: string): false => {
        log.error(`unlock:${why}`);
        setWalletUnlockRefusal(message);
        return false;
      };

      if (!supabaseUserId) {
        // An imported-wallet or Connect Wallet session: no cloud row exists
        // for it, so the only way to sign here is to bring the key over.
        if (!sessionAddress) return refuse("no-session-address", i18n.t("wallet.unlockNoAccount"));
        return ask({ mode: "restore", supabaseUserId: null, address: sessionAddress });
      }

      let resolution: EvmWalletResolution = await resolveEvmWalletForIdentity(supabaseUserId);
      if (resolution.status === "wallet-lookup-failed") {
        // One blip must not become "import your recovery phrase".
        resolution = await resolveEvmWalletForIdentity(supabaseUserId);
      }

      log.error("unlock:resolution", {
        status: resolution.status,
        sessionAccountAddress: sessionAddress,
        cloudWalletAddress: "address" in resolution ? resolution.address : null,
      });

      switch (resolution.status) {
        case "ready": {
          // The device does hold this wallet's key — just filed under the
          // owner EOA, while the session runs as the Safe smart account and
          // the provider looks it up by that. Re-filing it is the whole fix;
          // asking the user for a password they already proved they do not
          // need would be a dead end. (Also covers a key that landed via a
          // concurrent unlock between the shim giving up and this running.)
          const pk = await releaseWalletKeyForSignIn(resolution.address);
          if (!pk) return refuse("ready-but-key-not-released", i18n.t("wallet.unlockCancelled"));
          if (await replacementStillPending(supabaseUserId, resolution.address, sessionAddress)) {
            await finishWalletReplacement(resolution.address, pk, signInWithWallet);
            return false;
          }
          await adoptKeyForSession(supabaseUserId, resolution.address, pk, sessionAddress);
          log.info("unlock:adopted-existing-device-key");
          return true;
        }
        case "needs-unlock":
        case "needs-biometric-unlock":
          return ask({
            mode: resolution.status === "needs-biometric-unlock" ? "biometric-unlock" : "unlock",
            supabaseUserId,
            address: resolution.address,
            payload: resolution.payload,
          });
        case "needs-web-passkey-sync":
          return ask({ mode: "web-passkey-sync", supabaseUserId, address: resolution.address });
        case "needs-create-password":
          // A Supabase identity with no wallet row, signed in as an address
          // the backend recognised some other way. Minting a wallet here would
          // be a different account; restoring the one the session names is
          // the only thing that keeps them where they are.
          if (!sessionAddress) return refuse("no-session-address", i18n.t("wallet.unlockNoAccount"));
          return ask({ mode: "restore", supabaseUserId, address: sessionAddress });
        case "wallet-lookup-failed":
          return refuse("wallet-lookup-failed", i18n.t("wallet.unlockLookupFailed"));
        default:
          return refuse("not-unlockable", i18n.t("wallet.unlockNoAccount"));
      }
    });
    // "Secure your wallet" for a wallet sign-up made silently: asked once, at
    // the first action that uses it, before that action signs anything.
    const unregisterSecure = registerWalletSecureHandler(async () => {
      const supabaseUserId = await getSupabaseUserId();
      if (!supabaseUserId) return true;
      const address = await readWalletSecureOffer(supabaseUserId);
      if (!address) return true;
      const { wallet, failed } = await fetchWalletReliably(supabaseUserId);
      if (failed) return true;
      const payload = wallet?.payload ?? null;
      // Secured some other way since (a password added on dehub.io), replaced,
      // or not openable on this phone: there is nothing left to offer here.
      if (
        !wallet ||
        !payload ||
        wallet.ethAddress.toLowerCase() !== address ||
        getPayloadKdf(payload) !== "hkdf" ||
        !(await hasBiometricWrapKey(address))
      ) {
        await clearWalletSecureOffer(supabaseUserId);
        return true;
      }
      securePayloadRef.current = payload;
      const sessionAddress = await sessionAddressOf();
      await openWalletUnlockPrompt();
      return new Promise<boolean>((resolve) => {
        const next: Pending = {
          request: { mode: "create", supabaseUserId, securing: { address } },
          sessionAddress,
          resolve,
        };
        pendingRef.current = next;
        setPending(next);
      });
    });
    return () => {
      unregister();
      unregisterSecure();
      // Anything still waiting is answered rather than abandoned.
      if (pendingRef.current) settle(false);
    };
  }, [settle, signInWithWallet]);

  const handleUnlock = useCallback(async (password: string) => {
    const current = pendingRef.current;
    if (!current || current.request.mode !== "unlock") return;
    const { supabaseUserId, address, payload } = current.request;

    const secret = await decryptString(payload, password);
    const derived = deriveFromSecret(secret);
    await assertWalletAddress(derived.ethAddress, address);
    if (await replacementStillPending(supabaseUserId, derived.ethAddress, current.sessionAddress)) {
      await finishWalletReplacement(derived.ethAddress, derived.ethPrivateKey, signInWithWallet);
      settle(false);
      return;
    }
    await adoptKeyForSession(
      supabaseUserId,
      derived.ethAddress,
      derived.ethPrivateKey,
      current.sessionAddress,
    );
    // Set this before settling the request. Settling wakes the locked provider,
    // which immediately reloads the key; the password just accepted here is
    // sufficient proof for that same action and must not produce a second,
    // surprise fingerprint sheet.
    rememberSuccessfulWalletUnlock();
    settle(true);
  }, [settle, signInWithWallet]);

  const handleBiometricUnlock = useCallback(async () => {
    const current = pendingRef.current;
    if (!current) return;
    if (current.request.mode === 'web-passkey-sync') {
      const recovered = await finishPasskeyUnlock(current.request.supabaseUserId, current.request.address);
      if (await replacementStillPending(current.request.supabaseUserId, recovered.address, current.sessionAddress)) {
        await finishWalletReplacement(recovered.address, recovered.privateKey, signInWithWallet);
        settle(false);
        return;
      }
      await adoptKeyForSession(current.request.supabaseUserId, recovered.address, recovered.privateKey, current.sessionAddress);
      rememberSuccessfulWalletUnlock();
      settle(true);
      return;
    }
    if (current.request.mode !== "biometric-unlock") return;
    const { supabaseUserId, address, payload } = current.request;
    const { address: derivedAddress, privateKey } = await finishBiometricUnlock(
      supabaseUserId,
      address,
      payload,
    );
    if (await replacementStillPending(supabaseUserId, derivedAddress, current.sessionAddress)) {
      await finishWalletReplacement(derivedAddress, privateKey, signInWithWallet);
      settle(false);
      return;
    }
    await adoptKeyForSession(supabaseUserId, derivedAddress, privateKey, current.sessionAddress);
    rememberSuccessfulWalletUnlock();
    settle(true);
  }, [settle, signInWithWallet]);

  /**
   * The recovery-phrase route into a wallet this phone cannot open. Pinned to
   * the address the request names — the cloud row's for the device-bound
   * cases, the session's for a restore — so a valid-but-wrong phrase cannot
   * quietly repoint the identity at a different account mid-session.
   */
  const handleSwitchAccount = useCallback(async (secret: string, password: string) => {
    const current = pendingRef.current;
    if (!current) return;
    const req = current.request;
    if (req.mode !== "unlock" && req.mode !== "biometric-unlock" && req.mode !== "restore") return;
    const { supabaseUserId, address } = req;

    if (!supabaseUserId) {
      // No cloud row to write: the key lives on this phone and nowhere else.
      const derived = deriveFromSecret(secret);
      if (!(await secretMatchesSession(derived.ethAddress, derived.ethPrivateKey, address))) {
        throw new Error(i18n.t("wallet.restoreWrongWallet", { address: `${address.slice(0, 6)}…${address.slice(-4)}` }));
      }
      await adoptKeyForSession(null, derived.ethAddress, derived.ethPrivateKey, current.sessionAddress);
      rememberSuccessfulWalletUnlock();
      settle(true);
      return;
    }

    const { address: newAddress, privateKey } = await switchActiveWalletForIdentity(
      supabaseUserId,
      secret,
      password,
      address,
    );
    await adoptKeyForSession(supabaseUserId, newAddress, privateKey, current.sessionAddress);
    rememberSuccessfulWalletUnlock();
    settle(true);
  }, [settle]);

  /** Continue an identity-backed replacement without asking for the old key. */
  const handleResetWallet = useCallback(async () => {
    const current = pendingRef.current;
    const request = current?.request;
    if (!current || !request) return;
    if (request.mode === 'restore') {
      settle(false);
      await signOut();
      return;
    }
    if (request.mode !== 'unlock' && request.mode !== 'biometric-unlock' && request.mode !== 'web-passkey-sync') return;
    const { wallet, failed } = await fetchWalletReliably(request.supabaseUserId);
    if (failed || !wallet || wallet.ethAddress.toLowerCase() !== request.address.toLowerCase()) {
      throw new Error(i18n.t('walletSetup.couldNotStartOver'));
    }
    // Cancel the action that asked for the old signature. Renewal completes
    // its own sign-in before a new action can use the replacement wallet.
    current.resolve(false);
    replacementSecretRef.current = null;
    replacementRef.current = null;
    const next: Pending = {
      ...current,
      request: { mode: 'create', supabaseUserId: request.supabaseUserId,
        replacing: { address: wallet.ethAddress, clearOtherSeedCopies: false } },
      resolve: () => {},
    };
    pendingRef.current = next;
    setPending(next);
  }, [settle, signOut]);

  const handleCreate = useCallback(async (protection: CreateProtection): Promise<CreateResult> => {
    const request = pendingRef.current?.request;
    if (request?.mode === 'create' && request.securing) {
      if (protection.kind === 'password') {
        // A password re-wraps the same wallet so it opens on any device. Its
        // words are under this device's key, so this is the Face ID / passcode
        // check the waiting action would have asked for anyway.
        const payload = securePayloadRef.current;
        if (!payload) throw new Error(i18n.t("walletSetup.couldNotSecure"));
        const secret = await unlockWithBiometrics(request.securing.address, payload);
        await createAndSaveEvmWalletForIdentity(request.supabaseUserId, protection, secret);
        // Covers the waiting action, so it is not followed by a second check.
        rememberSuccessfulWalletUnlock();
      }
      // Face ID / the device key leaves the wallet exactly as sign-up saved it;
      // the waiting action's own device check follows. No recovery phrase
      // here: backing up is the Wallet tab's reminder afterwards.
      await clearWalletSecureOffer(request.supabaseUserId);
      settle(true);
      return undefined;
    }
    if (request?.mode !== 'create' || !request.replacing) return undefined;
    const secret = replacementSecretRef.current ?? generateMnemonic12();
    replacementSecretRef.current = secret;
    const created = await createAndSaveEvmWalletForIdentity(request.supabaseUserId, protection, secret, request.replacing);
    replacementRef.current = created;
    return { recoveryPhrase: created.secret, address: created.address };
  }, [settle]);

  const handleCreateConfirmed = useCallback(async () => {
    const request = pendingRef.current?.request;
    const saved = replacementRef.current;
    if (request?.mode !== 'create' || !request.replacing || !saved) return;
    await finishWalletReplacement(saved.address, saved.privateKey, signInWithWallet);
    // Closed while this was finishing, the sheet may be up for something else by now.
    if (pendingRef.current?.request === request) settle(false);
  }, [settle, signInWithWallet]);

  /**
   * The external-wallet route: reopen the WalletConnect picker and wait for
   * the session's own address to come back. Resolves quietly if the picker is
   * closed without connecting (the sheet stays up, nothing changes); rejects
   * if a different wallet connects, so the user sees which one they picked.
   */
  const handleConnectWallet = useCallback(async () => {
    const current = pendingRef.current;
    if (!current || current.request.mode !== "restore") return;
    const address = current.request.address.toLowerCase();
    const kit = getAppKitInstance();
    if (!kit) throw new Error(i18n.t("wallet.connectUnavailable"));

    const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
    const adopt = (provider: any): boolean => {
      if (!provider || typeof provider.request !== "function") return false;
      setSigningProvider(provider);
      log.info("unlock:adopted-connected-wallet", { address: short(address) });
      settle(true);
      return true;
    };

    if (kit.getIsConnected() && kit.getAddress()?.toLowerCase() === address && adopt(kit.getWalletProvider())) {
      return;
    }

    await new Promise<void>((resolve, reject) => {
      let done = false;
      const finish = (fn: () => void) => {
        if (done) return;
        done = true;
        unsubProvider();
        unsubOpen();
        fn();
      };
      const unsubProvider = kit.subscribeProvider((state) => {
        if (!state.isConnected || !state.address) return;
        if (state.address.toLowerCase() !== address) {
          finish(() =>
            reject(
              new Error(
                i18n.t("wallet.connectedWrongWallet", {
                  connected: short(state.address as string),
                  address: short(address),
                }),
              ),
            ),
          );
          return;
        }
        if (adopt(state.provider)) finish(resolve);
      });
      const unsubOpen = kit.subscribeStateKey("open", (open) => {
        // Picker dismissed without a matching connection: back to the sheet.
        if (!open) setTimeout(() => finish(resolve), 500);
      });
      kit.open().catch((e: unknown) => finish(() => reject(e instanceof Error ? e : new Error(String(e)))));
    });
  }, [settle]);

  const handleClose = useCallback(() => {
    setWalletUnlockRefusal(i18n.t("wallet.unlockCancelled"));
    settle(false);
  }, [settle]);

  // Not built until the first unlock is asked for. This host sits at the app
  // root, and the closed sheet used to render (and probe biometrics) during
  // boot for every launch. Once opened it stays mounted, as before.
  return (
    <WhenOpened open={!!pending}>
      {() => (
        <WalletSetupScreen
          visible={!!pending}
          request={pending?.request ?? null}
          onClose={handleClose}
          onUnlock={handleUnlock}
          onBiometricUnlock={handleBiometricUnlock}
          onSwitchAccount={handleSwitchAccount}
          onResetWallet={handleResetWallet}
          onConnectWallet={handleConnectWallet}
          onCreate={handleCreate}
          onCreateConfirmed={handleCreateConfirmed}
        />
      )}
    </WhenOpened>
  );
};

export default WalletUnlockHost;
