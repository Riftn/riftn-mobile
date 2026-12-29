import React, {
  useState,
  useCallback,
  useEffect,
  useRef,
} from "react";
import { View, Text, StyleSheet, Platform, Modal, type TextStyle } from "react-native";
import CustomSwitch from "../../components/ui/CustomSwitch";
import SwitchLine from "../../components/ui/SwitchLine";
import { usePhoneCheck } from "../../components/auth/usePhoneCheck";
import { toastInfo, toastSuccess } from "../../libs";
import { GestureDetector, GestureHandlerRootView, ScrollView } from "react-native-gesture-handler";
import Animated, { FadeIn } from "react-native-reanimated";
import { useComposerSheet } from "../../hooks/useComposerSheet";
import { Trans, useTranslation } from "react-i18next";
import { AuthErrorNotice, authColors, authText } from "../../components/auth/AuthControls";
import { useSafeAreaFrame, useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuthState, useAuthActions } from "../../context/AuthContext";
import { ScreenNames } from "../../navigation/ScreenNames";
import { ChainId } from "../../config/constants";
import { SignInWaitVeil, warmRift } from "../../components/auth/SignInHandoff";
import SocialLoginIcons from "../../components/auth/SocialLoginIcons";
import { TwoFactorSignIn, useScreenTwoFactorPrompt } from "../../components/auth/TwoFactorPromptHost";
import { ScreenWalletPicker } from "../../components/auth/WalletRuntimeHost";
import SignInSavedProfiles from "../../components/auth/SignInSavedProfiles";
import EmailCodeEntry from "../../components/auth/EmailCodeEntry";
import PhoneBackups from "../../components/auth/PhoneBackups";
import { loginMethodsEnabled } from "../../services/auth/loginMethods.service";
import { UsernameRequiredForm } from "../../components/auth/UsernameRequiredForm";
import LoginShortsStack from "../../components/auth/LoginShortsStack";
import WalletSetupScreen, {
  type WalletSetupRequest,
  type CreateProtection,
  type CreateResult,
} from "../../components/auth/WalletSetupScreen";
import { openInApp } from "../../libs/links.utils";
import { TERMS_OF_SERVICE_LINK, PRIVACY_POLICY_LINK } from "../../config/links";
import { getPreferredChainId } from "../../libs/auth.utils";
import { KeyboardAvoidingView, Keyboard } from "react-native";
import { CommonActions, useIsFocused } from "@react-navigation/native";
import { useKeyboardOffset } from "../../hooks/useKeyboardLayout";
import { AuthService } from "../../services";
import { createLogger } from "../../libs/logger";
import { beginAuthTrace, readAuthTrace } from "../../libs/auth-trace";
import { isSignInCancelled, serverAuthText } from "../../libs/auth-error-text";
import {
  sendEmailOtp,
  verifyEmailOtp,
  sendPhoneOtp,
  verifyPhoneOtp,
  signInWithGoogle,
  signInWithApple,
  signInWithTelegram,
  getSupabaseAccessToken,
  getSupabaseAuthMeta,
  finishSignInCallback,
} from "../../services/auth/supabaseAuth.service";
import { takeHeldCallback } from "../../libs/oauth-cold-start";
import {
  finishWalletUnlock,
  finishBiometricUnlock,
  finishPasskeyUnlock,
  createAndSaveEvmWalletForIdentity,
  provisionSolanaAddressForWallet,
  switchActiveWalletForIdentity,
} from "../../libs/identity-wallet";
import { provisionAndSignIn, markProvisionedIdentity } from "../../libs/provision-and-sign-in";
import { decryptString, getPayloadKdf } from "../../libs/wallet-core/crypto";
import { fetchWalletReliably } from "../../libs/wallet-core/store";
import { getPendingWalletReplacement, noteReplacementFinished } from '../../libs/wallet-core/replacement';
import { deriveFromSecret, generateMnemonic12, isValidMnemonic } from "../../libs/wallet-core/derive";
import { assertWalletAddress } from "../../libs/wallet-core/assert-wallet-address";
import { createLocalEip1193ProviderForChain } from "../../services/localwallet.provider";
import { setSigningProvider, setEoaSigningProvider, clearSigningProvider } from "../../libs/provider.registry";
import { setupSmartAccountInTime } from "../../libs/wallet-core/smart-account-in-time";
import { useWalletAuth } from "../../hooks/useWalletAuth";
import { useScrollFieldIntoView } from "../../hooks/useScrollFieldIntoView";
import { steadyHeight } from "../../libs/steady-height";
import PageSafeArea from "../../components/common/PageSafeArea";
import { noteSignInPageClosed } from "../../libs/signInPage";
import { errorLine } from "../../libs/friendly-error";


/**
 * The last email code sent from this app session. Kept outside the screen so
 * Back and leaving the screen cannot quietly send a second code: every new
 * code replaces the previous one.
 */
/** Height of the sign-in options as last drawn, held open for them on the next opening so nothing moves when they land. */
let lastFormHeight = 246;
/** The room above the legal line as last measured, for the same reason. */
let lastViewport: { window: number; height: number } | null = null;
/** The legal line on one row, with its padding: the first guess at that room. */
const LEGAL_H = 41;
let lastEmailCode: { email: string; resendAt: number } | null = null;

/** One text per minute and a half, and other ways in are offered after half a minute. */
const PHONE_RESEND_MS = 90_000;
const PHONE_LATE_MS = 30_000;

const log = createLogger("SignInScreen");

// Target chain for wallet sign-in (Base Mainnet)
const TARGET_CHAIN_ID = ChainId.BASE_MAINNET;

const legalLink: TextStyle = {
  color: authColors.label,
  textDecorationLine: "underline",
};

interface SignInScreenProps {
  navigation: any;
}

function SignInScreen({ navigation }: SignInScreenProps) {
  const isFocused = useIsFocused();
  return <SignInFlow navigation={navigation} isFocused={isFocused} />;
}

export function SignInOverlay({ onClose }: { onClose: () => void }) {
  return <SignInFlow isFocused onClose={onClose} />;
}

function SignInFlow({ navigation, isFocused, onClose }: {
  navigation?: SignInScreenProps["navigation"];
  isFocused: boolean;
  onClose?: () => void;
}) {
  // The keyboard offset is the chrome above the KeyboardAvoidingView, which
  // here is the status-bar inset alone. A literal 64 over-lifted the form by
  // up to 44pt on SE/8-class iPhones and iPads.
  const keyboardOffset = useKeyboardOffset(0);
  const [isLocalLoading, setIsLocalLoading] = useState(false);
  // The account is being opened: the person has done their part (Google's own
  // screen has closed, the code is in). Only this shows the wait, so the spin
  // is never spent behind Google's account picker or on sending a code.
  const [sessionWait, setSessionWait] = useState(false);
  const [currentProvider, setCurrentProvider] = useState("");
  const { t } = useTranslation();
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [passkeyError, setPasskeyError] = useState<string | null>(null);
  const [passkeyNotSetUp, setPasskeyNotSetUp] = useState(false);
  const [authStep, setAuthStep] = useState<"main" | "email-code" | "phone-code">("main");
  const insets = useSafeAreaInsets();
  // The whole window: Android's own window height leaves a bar out of it, and
  // the sign-in options then moved down by that much after their first frame.
  const { height: windowHeight } = useSafeAreaFrame();
  const [loginViewportHeight, setLoginViewportHeight] = useState<number | undefined>(() =>
    lastViewport?.window === windowHeight ? lastViewport.height : windowHeight - insets.top - insets.bottom - LEGAL_H);
  const [loginFormHeight, setLoginFormHeight] = useState(lastFormHeight);
  // Email/Phone expand a field mid-stack and autoFocus it; without this the
  // keyboard opens over the field that was just revealed.
  const { scrollViewProps, scrollIntoView } = useScrollFieldIntoView();
  const [pendingEmail, setPendingEmail] = useState("");
  const [codeRevision, setCodeRevision] = useState(0);
  const [emailResendAt, setEmailResendAt] = useState(() => lastEmailCode?.resendAt ?? 0);
  const [emailNotice, setEmailNotice] = useState<string | null>(null);
  const [pendingPhone, setPendingPhone] = useState("");
  const [phoneResendAt, setPhoneResendAt] = useState(0);
  const [addPhonePasskey, setAddPhonePasskey] = useState(false);
  const [canLinkPhone, setCanLinkPhone] = useState(false);
  const { check: checkPhone, widget: phoneWidget } = usePhoneCheck();
  // Another way in when a text does not come: shown half a minute after it was
  // sent, or at once when it could not be sent.
  const [emailBackup, setEmailBackup] = useState(false);
  const [failedPhone, setFailedPhone] = useState("");
  const [phoneLate, setPhoneLate] = useState(false);
  const [codeByEmail, setCodeByEmail] = useState(false);
  useEffect(warmRift, []);
  useEffect(() => {
    if (authStep !== "phone-code" && !failedPhone) return;
    let active = true;
    void loginMethodsEnabled().then((on) => { if (active) setEmailBackup(on); });
    return () => { active = false; };
  }, [authStep, failedPhone]);
  useEffect(() => {
    if (authStep !== "phone-code") return;
    const wait = phoneResendAt - PHONE_RESEND_MS + PHONE_LATE_MS - Date.now();
    setPhoneLate(wait <= 0);
    if (wait <= 0) return;
    const id = setTimeout(() => setPhoneLate(true), wait);
    return () => clearTimeout(id);
  }, [authStep, phoneResendAt]);
  useEffect(() => {
    if (authStep !== "phone-code") return;
    let active = true;
    void import("../../services/auth/passkeyAuth.service").then(service => {
      if (active) setCanLinkPhone(service.isPasskeyLoginAvailable());
    }).catch(() => { if (active) setCanLinkPhone(false); });
    return () => { active = false; };
  }, [authStep]);
  // Set when resolveEvmWalletForIdentity finds a Supabase-backed wallet that
  // needs unlocking (password or biometric), or no wallet at all (needs setup
  // for a new one). Cleared once WalletSetupScreen succeeds or is cancelled.
  const [walletSetupRequest, setWalletSetupRequest] = useState<WalletSetupRequest | null>(null);
  // Secret from a create attempt that has not finished yet: it is saved to
  // Supabase, and either the optional backup offer is still open or the Riftn
  // sign-in step failed (reused on retry so the saved row isn't overwritten by
  // a fresh mnemonic). See handleWalletCreate / handleWalletCreateConfirmed.
  const pendingCreateRef = useRef<{ supabaseUserId: string; secret: string; saved?: { address: string; privateKey: string } } | null>(null);
  useEffect(() => {
    if (!readAuthTrace().auth_attempt_id) beginAuthTrace('undecided');
  }, []);
  useEffect(() => {
    log.trace?.('screen-view', {
      surface: 'signin-screen',
      screen: walletSetupRequest ? 'wallet-setup' : authStep,
      method: currentProvider || 'undecided',
    });
  }, [authStep, walletSetupRequest, currentProvider]);

  const { provisionalUser, isLoading: authLoading, needsUsername, isSignedIn } = useAuthState();
  const { signInWithWallet, signInWithSupabaseSession, completeUsername, signOut } = useAuthActions();
  const { isWalletLoading, isWalletSheetOpen, isSignupBlocked, handleWalletConnect } = useWalletAuth(isSignedIn);
  const isLoading = authLoading || isLocalLoading || isWalletLoading;
  const dismiss = useCallback(() => {
    if (onClose) onClose();
    else if (navigation?.canGoBack()) navigation.goBack();
  }, [navigation, onClose]);
  // Android, opened over the app from "Log in": a sheet that follows a pull
  // down, closes past half way (or on a flick) and springs back otherwise.
  // As the first screen of the signed-out flow there is nothing under it, so
  // it stays a plain page. Only the app stack opens it as that overlay; the
  // signed-out stack is the one that also holds SetProfile.
  const [{ asSheet, wholeWindow }] = useState(() => {
    const names: string[] = navigation?.getState?.()?.routeNames ?? [];
    const overlay = !names.includes(ScreenNames.SetProfile);
    return {
      asSheet: !!onClose || (overlay && !!navigation?.canGoBack?.()),
      // Android gives the overlay the whole window (MediaSteadyPage), so it keeps between the bars itself.
      wholeWindow: Platform.OS === "android" && !onClose && overlay && !!navigation,
    };
  });
  // iPhone opens this page from "Log in" as a native modal, which UIKit puts
  // above the app's root view, where the wallet picker normally lives. The
  // picker is drawn inside this page instead (ScreenWalletPicker below), or
  // Connect Wallet opens it out of sight. While it is up, a pull on its list
  // must not close the page underneath.
  // Only while on top: a page left mounted under another must not hold it.
  const ownsWalletPicker = Platform.OS === "ios" && asSheet && isFocused;
  const twoFactor = useScreenTwoFactorPrompt(ownsWalletPicker);
  const dismissible = !isLoading && !needsUsername && !isWalletSheetOpen && !twoFactor;
  useEffect(() => {
    if (!ownsWalletPicker || !navigation) return;
    navigation.setOptions?.({ gestureEnabled: dismissible });
  }, [ownsWalletPicker, dismissible, navigation]);
  const sheet = useComposerSheet({
    navigation,
    active: asSheet,
    enabled: asSheet && dismissible,
    onDismiss: dismiss,
    willPrompt: useCallback(() => false, []),
    onDragStart: useCallback(() => {
      const up = Keyboard.isVisible();
      if (up) Keyboard.dismiss();
      return up;
    }, []),
    onSettleOpen: useCallback(() => {}, []),
    grabZone: 1,
  });

  // Opened as the Android sheet from "Log in": the first frame is the sheet
  // with the options' space held empty (no sketch: it never matched what
  // landed), so the slide (on the UI thread) starts right
  // away; the real options and the closed wallet sheet are built a
  // frame later, while it is already moving. Building them inside the tap is
  // what made "Log in" feel late.
  const [built, setBuilt] = useState(!asSheet || !navigation);
  useEffect(() => {
    if (built) return;
    const id = requestAnimationFrame(() => setBuilt(true));
    return () => cancelAnimationFrame(id);
  }, [built]);
  // The clips above start once the options are on screen: opening their players
  // in the same moment kept the form empty for seconds on a slow phone.
  const [formUp, setFormUp] = useState(false);

  // Track if we've already handled navigation for this sign-in attempt
  const hasNavigatedRef = useRef(false);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => { isMountedRef.current = false; };
  }, []);

  /**
   * Navigate to the main app
   * Uses reset to clear the auth stack from history
   */
  const navigateToApp = useCallback(() => {
    if (!isMountedRef.current || !navigation) return;
    
    log.info("Navigating to App");

    // Opened over a page (a guest tapped Log in, like or follow): close back
    // onto that page, as the old sign-in sheet did, so the action that opened
    // it carries on there instead of the app restarting on Home.
    if (asSheet && navigation.canGoBack()) {
      navigation.goBack();
      return;
    }

    // Reset to App stack, clearing auth from history
    navigation.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [{ name: ScreenNames.App }],
      })
    );
  }, [navigation, asSheet]);

  // Opened over a page: tell the auth layer when it goes, so an action that
  // was waiting on a sign-in that never came is dropped.
  useEffect(() => {
    if (!asSheet || !navigation) return;
    return () => noteSignInPageClosed();
  }, [asSheet, navigation]);

  /**
   * Navigate to SetProfile screen
   * SignInScreen can be rendered in two contexts:
   *   1. Inside AuthNavigator (SetProfile is a sibling screen)
   *   2. As a modal in AppNavigator (SetProfile does NOT exist here)
   * To handle both, reset to the Auth stack with SetProfile as the initial route.
   */
  const navigateToSetProfile = useCallback(() => {
    if (!isMountedRef.current || !navigation) return;
    
    log.info("Navigating to SetProfile");
    
    navigation.dispatch(
      CommonActions.reset({
        index: 0,
        routes: [
          {
            name: ScreenNames.Auth,
            state: {
              routes: [{ name: ScreenNames.SetProfile }],
            },
          },
        ],
      })
    );
  }, [navigation]);

  // Handle auth state changes for navigation
  useEffect(() => {
    // Skip if already navigating or still loading
    if (!navigation || !isFocused || hasNavigatedRef.current || authLoading || isLocalLoading) {
      return;
    }

    // User needs to set username - go to SetProfile
    if (needsUsername && provisionalUser) {
      hasNavigatedRef.current = true;
      log.info("Auth complete, username required");
      navigateToSetProfile();
      return;
    }

    // Fully signed in - go to App
    if (isSignedIn && !needsUsername) {
      hasNavigatedRef.current = true;
      log.info("Auth complete, fully signed in");
      navigateToApp();
      return;
    }
  }, [
    navigation,
    isFocused,
    isSignedIn, 
    needsUsername, 
    provisionalUser, 
    authLoading, 
    isLocalLoading,
    navigateToApp, 
    navigateToSetProfile
  ]);

  // Identity established via Supabase (Google/email) -> resolve/create the
  // local wallet for it -> sign the Riftn auth message with it -> the
  // existing signInWithWallet action does the /mobile/auth handshake exactly
  // as it does for the "Import Wallet" (pasted private key) flow.
  // web3AuthMeta (when present) is what lets the backend recognize this same
  // Supabase identity on a future login without a wallet signature — see
  // provisionAndSignIn below.
  const completeLocalSignIn = useCallback(
    async (evmAddress: string, privateKey: string, web3AuthMeta?: Record<string, any>,
      /**
       * Runs once the signing address and provider are resolved, immediately
       * before the account is authenticated. The wallet-replacement path uses
       * it to move the existing account onto this address first, so the
       * sign-in that follows finds an account rather than creating one.
       */
      opts?: { beforeSignIn?: (address: string, chainId: number) => Promise<void> }) => {
      const preferred = await getPreferredChainId();
      const effectiveChainId = preferred ?? TARGET_CHAIN_ID;

      // Resolve to the Safe smart-account address when available, matching
      // web (which authenticates as its Safe address -- "method: 'smart-sa'"
      // in its own login logs) and this app's OWN posting path
      // (services/auth/localProviderAdapter.ts, used for every write after
      // sign-in). Without this, sign-in registers the raw EOA address while
      // every post/tip/mint afterwards happens from the Safe address --
      // splitting one identity into two different backend accounts (root
      // cause of a post showing up under an unrelated auto-named account).
      // setupAAProvider never throws -- returns null on unsupported chains
      // or a Pimlico outage, in which case we fall back to the plain EOA
      // provider/address exactly as before.
      let signInAddress = evmAddress;
      const eoaProvider: any = createLocalEip1193ProviderForChain(privateKey, effectiveChainId);
      let localProvider: any = eoaProvider;
      // Outside the try: a stalled connection has to end in an error the
      // person can retry, not in a sign-in as the bare key's address.
      const aaProvider = await setupSmartAccountInTime(evmAddress, privateKey, effectiveChainId);
      try {
        if (aaProvider) {
          const accounts = (await aaProvider.request({ method: "eth_accounts" })) as string[];
          if (accounts?.[0]) {
            signInAddress = accounts[0];
            localProvider = aaProvider;
          }
        }
      } catch (e) {
        log.warn("completeLocalSignIn:aa-resolve-failed", e);
      }

      if (opts?.beforeSignIn && signInAddress.toLowerCase() === evmAddress.toLowerCase()) {
        throw new Error(t('walletSetup.couldNotStartOver'));
      }
      setSigningProvider(localProvider);
      // Kept separately: `localProvider` is the Safe above, and a message
      // signed by a Safe is a different value from the owner's signature over
      // the same text. Anything deriving a key from one signs with the EOA.
      setEoaSigningProvider(eoaProvider);
      try {
        // Runs here rather than in the caller: it needs the resolved
        // `signInAddress` — the Safe where there is one, which is the address
        // the backend keys the account by — and it needs the provider live to
        // sign with. Both only exist inside this function. It must also run
        // BEFORE signInWithWallet; see AuthService.rotateWallet for why.
        await opts?.beforeSignIn?.(signInAddress, effectiveChainId);
        await signInWithWallet(signInAddress, effectiveChainId, privateKey, web3AuthMeta);
      } finally {
        clearSigningProvider();
      }
    },
    [signInWithWallet]
  );

  const runProvisionAndSignIn = useCallback(
    async (supabaseUserId: string) => {
      setSessionWait(true);
      let outcome: Awaited<ReturnType<typeof provisionAndSignIn>>;
      try {
        outcome = await provisionAndSignIn(supabaseUserId, {
          getSupabaseAccessToken,
          signInWithSupabaseSession,
          completeLocalSignIn,
          getSupabaseAuthMeta,
          provisionSolanaAddressForWallet,
        });
      } finally {
        if (isMountedRef.current) setSessionWait(false);
      }

      switch (outcome.kind) {
        case "signed-in":
          return;
        case "wallet-setup":
          setWalletSetupRequest(outcome.request);
          return;
        case "error":
          log.error("provision:outcome-error", outcome.message);
          setInlineError(outcome.message);
          return;
      }
    },
    [completeLocalSignIn, signInWithSupabaseSession]
  );

  const finishWalletSetupSignIn = useCallback(
    async (address: string, privateKey: string) => {
      const web3AuthMeta = await getSupabaseAuthMeta();
      // Awaited so the Solana address cache is populated before sign-in
      // completes — see libs/provision-and-sign-in.ts for the race this avoids.
      await provisionSolanaAddressForWallet(address, privateKey).catch(() => {});
      // Replacing a wallet nobody can open any more. Keep the account: move
      // it onto the new address before the sign-in, so the sign-in finds it
      // instead of minting a fresh, empty one under a generated username
      // while the old account keeps the handle forever.
      const replacing = walletSetupRequest?.mode === "create" ? walletSetupRequest.replacing
        : walletSetupRequest?.supabaseUserId ? await getPendingWalletReplacement(walletSetupRequest.supabaseUserId, address) : null;
      await completeLocalSignIn(address, privateKey, web3AuthMeta, {
        beforeSignIn: replacing
          ? async (signInAddress, chainId) => {
              try {
                await AuthService.rotateWalletForReplacement(signInAddress, chainId);
                log.info("walletSetup:rotate:ok", {
                  to: `${signInAddress.slice(0, 6)}...${signInAddress.slice(-4)}`,
                });
              } catch (e: any) {
                log.warn("walletSetup:rotate:failed", e);
                throw e;
              }
            }
          : undefined,
      });
      if (replacing) await noteReplacementFinished(address);
      if (walletSetupRequest?.supabaseUserId) {
        await markProvisionedIdentity(walletSetupRequest.supabaseUserId);
      }
      setWalletSetupRequest(null);
    },
    [completeLocalSignIn, walletSetupRequest]
  );

  const handleWalletUnlock = useCallback(
    async (password: string) => {
      if (
        !walletSetupRequest ||
        (walletSetupRequest.mode !== "unlock" && walletSetupRequest.mode !== "biometric-unlock")
      ) {
        return;
      }
      const secret = await decryptString(walletSetupRequest.payload, password);
      const derived = deriveFromSecret(secret);
      await assertWalletAddress(derived.ethAddress, walletSetupRequest.address);
      // Preserve the cloud-address alias so the next resolve finds this key.
      await finishWalletUnlock(walletSetupRequest.supabaseUserId, walletSetupRequest.address, derived.ethPrivateKey);
      await finishWalletUnlock(walletSetupRequest.supabaseUserId, derived.ethAddress, derived.ethPrivateKey);
      await finishWalletSetupSignIn(derived.ethAddress, derived.ethPrivateKey);
    },
    [walletSetupRequest, finishWalletSetupSignIn]
  );

  const handleWalletBiometricUnlock = useCallback(async () => {
    if (walletSetupRequest?.mode === 'web-passkey-sync') {
      const recovered = await finishPasskeyUnlock(walletSetupRequest.supabaseUserId, walletSetupRequest.address);
      await finishWalletSetupSignIn(recovered.address, recovered.privateKey);
      return;
    }
    if (!walletSetupRequest || walletSetupRequest.mode !== "biometric-unlock") return;
    const { address, privateKey } = await finishBiometricUnlock(
      walletSetupRequest.supabaseUserId,
      walletSetupRequest.address,
      walletSetupRequest.payload
    );
    await finishWalletSetupSignIn(address, privateKey);
  }, [walletSetupRequest, finishWalletSetupSignIn]);

  const handleWalletCreate = useCallback(
    async (protection: CreateProtection): Promise<CreateResult> => {
      if (!walletSetupRequest || walletSetupRequest.mode !== "create") return undefined;
      // A retry after "wallet saved but sign-in failed" must re-protect the
      // SAME wallet (possibly under a newly-typed password), not mint a new
      // mnemonic that overwrites the row just saved to Supabase.
      const prior = pendingCreateRef.current;
      const existingSecret =
        prior && prior.supabaseUserId === walletSetupRequest.supabaseUserId
          ? prior.secret
          : generateMnemonic12();
      pendingCreateRef.current = { supabaseUserId: walletSetupRequest.supabaseUserId, secret: existingSecret };

      const created = await createAndSaveEvmWalletForIdentity(
        walletSetupRequest.supabaseUserId,
        protection,
        existingSecret,
        walletSetupRequest.replacing
      );
      pendingCreateRef.current = {
        supabaseUserId: walletSetupRequest.supabaseUserId,
        secret: created.secret,
        saved: { address: created.address, privateKey: created.privateKey },
      };
      // Saved first, for password and biometric alike, so the optional backup
      // offer can be skipped or abandoned without losing anything. Sign-in
      // finishes in handleWalletCreateConfirmed once the offer is done.
      if (isValidMnemonic(created.secret)) {
        return { recoveryPhrase: created.secret, address: created.address };
      }
      await finishWalletSetupSignIn(created.address, created.privateKey);
      pendingCreateRef.current = null;
      return undefined;
    },
    [walletSetupRequest, finishWalletSetupSignIn]
  );

  const handleWalletCreateConfirmed = useCallback(async () => {
    const pending = pendingCreateRef.current;
    if (!walletSetupRequest || walletSetupRequest.mode !== "create" || !pending) return;
    // Already saved by handleWalletCreate; only the sign-in is left.
    if (!pending.saved) return;
    await finishWalletSetupSignIn(pending.saved.address, pending.saved.privateKey);
    pendingCreateRef.current = null;
  }, [walletSetupRequest, finishWalletSetupSignIn]);

  // biometric-unlock: the user is restoring the wallet this row already names,
  // from its recovery phrase, because the device that held its wrap key is
  // gone. The address is known, and enforcing it stops a mistyped-but-valid
  // phrase from overwriting the row and stranding the account it pointed at.
  const handleWalletSwitchAccount = useCallback(
    async (secret: string, password: string) => {
      if (!walletSetupRequest || walletSetupRequest.mode !== "biometric-unlock") return;
      const { address, privateKey: derivedPk } = await switchActiveWalletForIdentity(
        walletSetupRequest.supabaseUserId,
        secret,
        password,
        walletSetupRequest.address
      );
      await finishWalletSetupSignIn(address, derivedPk);
    },
    [walletSetupRequest, finishWalletSetupSignIn]
  );

  // Last-resort escape from a wallet whose key nobody has: abandon it and mint
  // a replacement. WalletSetupScreen owns the confirmation gate; this owns the
  // pre-flight, which is the part that must not be skipped.
  //
  // The re-read matters because the whole screen was drawn from a resolution
  // taken minutes ago. Between then and now the row may have gained a password
  // backup from another device, or been replaced entirely — in which case the
  // user is no longer locked out and must not be allowed to throw the wallet
  // away. And if the row simply cannot be read, that is a transient failure,
  // never grounds to overwrite it.
  const handleResetWallet = useCallback(async () => {
    if (
      !walletSetupRequest ||
      (walletSetupRequest.mode !== "unlock" && walletSetupRequest.mode !== "biometric-unlock" &&
        walletSetupRequest.mode !== "web-passkey-sync")
    ) {
      return;
    }
    const { supabaseUserId, address } = walletSetupRequest;

    const { wallet, failed } = await fetchWalletReliably(supabaseUserId);
    if (failed) {
      throw new Error(
        t("copy.dd8476cbf099", { defaultValue: "Couldn't reach your wallet record. Check your connection and try again. Nothing has been changed." })
      );
    }
    if (!wallet?.ethAddress) {
      throw new Error(
        t("copy.70a116672a2c", { defaultValue: "There is no wallet on this account any more. Close this and sign in again." })
      );
    }
    if (wallet.ethAddress.toLowerCase() !== address.toLowerCase()) {
      throw new Error(
        t("copy.041dc898c488", { defaultValue: "This account's wallet changed while this screen was open. Close this and sign in again. You may not need to start over." })
      );
    }
    // A changed password backup may restore access on another device. An
    // unchanged password wrap does not imply the user still knows its password.
    if (wallet.payload && getPayloadKdf(wallet.payload) !== "hkdf" &&
        (walletSetupRequest.mode === "web-passkey-sync" ||
         wallet.payload.ciphertext !== walletSetupRequest.payload.ciphertext)) {
      throw new Error(
        t("copy.539ee12b2254", { defaultValue: "This wallet now has a password backup, so it can be unlocked. Close this and sign in again." })
      );
    }

    // A reset must mint a NEW mnemonic; a parked one belongs to the wallet
    // being abandoned or to an unrelated create attempt.
    pendingCreateRef.current = null;
    setWalletSetupRequest({
      mode: "create",
      supabaseUserId,
      replacing: { address: wallet.ethAddress, clearOtherSeedCopies: true },
    });
  }, [walletSetupRequest, t]);

  const handleGoogleLogin = useCallback(async () => {
    hasNavigatedRef.current = false;
    setInlineError(null);
    setIsLocalLoading(true);
    setCurrentProvider("google");
    try {
      // Show the wait once Google returns a session to apply.
      const supabaseUserId = await signInWithGoogle({ onReturned: () => { if (isMountedRef.current) setSessionWait(true); } });
      await runProvisionAndSignIn(supabaseUserId);
    } catch (e: any) {
      if (isMountedRef.current) setSessionWait(false);
      log.error("Google login error", e?.stack || e);
      if (!isSignInCancelled(e)) setInlineError(serverAuthText(e?.message, t("auth.loginFailedRetry")));
      hasNavigatedRef.current = false;
    } finally {
      if (isMountedRef.current) {
        setIsLocalLoading(false);
        setCurrentProvider("");
      }
    }
  }, [runProvisionAndSignIn, t]);

  const handleAppleLogin = useCallback(async () => {
    hasNavigatedRef.current = false;
    setInlineError(null);
    setIsLocalLoading(true);
    setCurrentProvider("apple");
    try {
      const supabaseUserId = await signInWithApple();
      await runProvisionAndSignIn(supabaseUserId);
    } catch (e: any) {
      log.error("Apple login error", e?.stack || e);
      if (!isSignInCancelled(e)) setInlineError(serverAuthText(e?.message, t("auth.loginFailedRetry")));
      hasNavigatedRef.current = false;
    } finally {
      if (isMountedRef.current) {
        setIsLocalLoading(false);
        setCurrentProvider("");
      }
    }
  }, [runProvisionAndSignIn, t]);

  // A Google, Apple or Telegram page that came back after Android closed the
  // app while it was open. The link opened this screen; finish that sign-in.
  useEffect(() => {
    const url = takeHeldCallback();
    if (!url) return;
    hasNavigatedRef.current = false;
    setInlineError(null);
    setIsLocalLoading(true);
    (async () => {
      try {
        await runProvisionAndSignIn(await finishSignInCallback(url));
      } catch (e: any) {
        log.error("Resumed sign-in error", e?.message);
        if (!isSignInCancelled(e)) setInlineError(serverAuthText(e?.message, t("auth.loginFailedRetry")));
        hasNavigatedRef.current = false;
      } finally {
        if (isMountedRef.current) setIsLocalLoading(false);
      }
    })();
    // Once per screen: the held link is taken on first look.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /**
   * Passkey-only sign-in (see services/auth/passkeyAuth.service). The OS sheet
   * hands back a Supabase session; from there it is any other provider.
   */
  const handlePasskey = useCallback(async (mode: "signin" | "signup") => {
    hasNavigatedRef.current = false;
    setInlineError(null);
    setIsLocalLoading(true);
    setCurrentProvider(mode === "signup" ? "passkey-signup" : "passkey-signin");
    setPasskeyError(null);
    try {
      const { signInWithPasskey, signUpWithPasskey, PasskeyCancelledError, PasskeyLoginError } =
        await import("../../services/auth/passkeyAuth.service");
      try {
        const supabaseUserId = mode === "signup" ? await signUpWithPasskey() : await signInWithPasskey();
        await runProvisionAndSignIn(supabaseUserId);
      } catch (e: any) {
        if (e instanceof PasskeyCancelledError) return;
        log.error("Passkey login error", e?.stack || e);
        if (e instanceof PasskeyLoginError && e.code === "UNKNOWN_CREDENTIAL") {
          setPasskeyNotSetUp(true);
          setPasskeyError(t("loginModal.passkeyNotSetUp", "This fingerprint isn't set up for sign-in yet. Sign in the way you usually do."));
        } else if (e instanceof PasskeyLoginError && e.code === "ALREADY_REGISTERED") {
          setPasskeyError(t("loginModal.passkeyAlreadyRegistered", "That fingerprint already has an account. Use Sign in instead."));
        } else {
          setPasskeyError(errorLine(e, t("loginModal.passkeyFailed", "Fingerprint sign-in failed. Try again.")));
        }
        hasNavigatedRef.current = false;
      }
    } finally {
      if (isMountedRef.current) {
        setIsLocalLoading(false);
        setCurrentProvider("");
      }
    }
  }, [runProvisionAndSignIn, t]);

  const handleTelegramLogin = useCallback(async () => {
    hasNavigatedRef.current = false;
    setInlineError(null);
    setIsLocalLoading(true);
    setCurrentProvider("telegram");
    try {
      const supabaseUserId = await signInWithTelegram();
      await runProvisionAndSignIn(supabaseUserId);
    } catch (e: any) {
      log.error("Telegram login error", e?.stack || e);
      // Closing Telegram's consent screen is a choice, not a failure.
      if (!isSignInCancelled(e)) {
        setInlineError(serverAuthText(e?.message, t("auth.loginFailedRetry")));
      }
      hasNavigatedRef.current = false;
    } finally {
      if (isMountedRef.current) {
        setIsLocalLoading(false);
        setCurrentProvider("");
      }
    }
  }, [runProvisionAndSignIn, t]);

  const handleEmailSubmit = useCallback(async (email: string, resend = false) => {
    setInlineError(null);
    const address = email.trim().toLowerCase();
    if (!resend && lastEmailCode && lastEmailCode.email === address && Date.now() < lastEmailCode.resendAt) {
      // A code to this address is already on its way and is the live one;
      // sending another would make it stop working.
      setPendingEmail(email);
      setEmailResendAt(lastEmailCode.resendAt);
      setEmailNotice(t("auth.codeAlreadySent"));
      setAuthStep("email-code");
      return;
    }
    setIsLocalLoading(true);
    setCurrentProvider("email");
    try {
      const sent = await sendEmailOtp(email);
      if (resend && !sent.alreadySent) setCodeRevision((value) => value + 1);
      const resendAt = Date.now() + sent.retryInSeconds * 1000;
      lastEmailCode = { email: address, resendAt };
      setEmailResendAt(resendAt);
      setEmailNotice(sent.alreadySent ? t("auth.codeAlreadySent") : resend ? t("auth.newCodeSent") : null);
      setPendingEmail(email);
      setAuthStep("email-code");
    } catch (e: any) {
      log.error("Email OTP send error", e);
      setInlineError(serverAuthText(e?.message, t("auth.sendCodeFailedRetry")));
    } finally {
      if (isMountedRef.current) {
        setIsLocalLoading(false);
        setCurrentProvider("");
      }
    }
  }, [t]);

  const handleEmailCodeSubmit = useCallback(
    async (code: string) => {
      hasNavigatedRef.current = false;
      setInlineError(null);
      setIsLocalLoading(true);
      try {
        const supabaseUserId = await verifyEmailOtp(pendingEmail, code);
        await runProvisionAndSignIn(supabaseUserId);
      } catch (e: any) {
        log.error("Email code verify error", e);
        // "Token has expired or is invalid" is mostly a code a newer email replaced.
        setInlineError(/expired or is invalid/i.test(String(e?.message ?? ""))
          ? t("auth.codeExpiredOrReplaced")
          : serverAuthText(e?.message, t("auth.invalidCodeRetry")));
        hasNavigatedRef.current = false;
      } finally {
        if (isMountedRef.current) setIsLocalLoading(false);
      }
    },
    [pendingEmail, runProvisionAndSignIn, t]
  );

  const handleResendEmailCode = useCallback(() => {
    handleEmailSubmit(pendingEmail, true);
  }, [pendingEmail, handleEmailSubmit]);

  const handlePhoneSubmit = useCallback(async (phone: string) => {
    if (pendingPhone === phone && Date.now() < phoneResendAt) {
      setAuthStep("phone-code");
      return;
    }
    setInlineError(null);
    setFailedPhone("");
    setIsLocalLoading(true);
    setCurrentProvider("phone");
    try {
      const proof = await checkPhone();
      if (!isMountedRef.current) return;
      if (!proof) {
        setInlineError(t("loginModal.phoneCheckFailed", "Security check unavailable. Try again or use another sign-in method."));
        return;
      }
      await sendPhoneOtp(phone, proof);
      setPhoneResendAt(Date.now() + PHONE_RESEND_MS);
      setCodeByEmail(false);
      // Someone whose fingerprint only opens their wallet asked to sign in
      // with it: this sign-in can add it.
      setAddPhonePasskey(passkeyNotSetUp && canLinkPhone);
      setCodeRevision((value) => value + 1);
      setPendingPhone(phone);
      setAuthStep("phone-code");
    } catch (e: any) {
      log.error("Phone OTP send error", e);
      setFailedPhone(phone);
      setInlineError(serverAuthText(e?.message, t("auth.sendCodeFailedRetry")));
    } finally {
      if (isMountedRef.current) {
        setIsLocalLoading(false);
        setCurrentProvider("");
      }
    }
  }, [t, checkPhone, pendingPhone, phoneResendAt, passkeyNotSetUp, canLinkPhone]);

  const handlePhoneByEmail = useCallback(async () => {
    const phone = failedPhone || pendingPhone;
    setInlineError(null);
    setIsLocalLoading(true);
    setCurrentProvider("phone-email");
    try {
      const proof = await checkPhone();
      if (!isMountedRef.current) return;
      if (!proof) {
        setInlineError(t("loginModal.phoneCheckFailed", "Security check unavailable. Try again or use another sign-in method."));
        return;
      }
      await sendPhoneOtp(phone, proof, "email");
      setCodeByEmail(true);
      setFailedPhone("");
      setAddPhonePasskey(false);
      setCodeRevision((value) => value + 1);
      setPendingPhone(phone);
      setAuthStep("phone-code");
    } catch (e: any) {
      log.error("Phone code by email error", e);
      setInlineError(serverAuthText(e?.message, t("auth.sendCodeFailedRetry")));
    } finally {
      if (isMountedRef.current) {
        setIsLocalLoading(false);
        setCurrentProvider("");
      }
    }
  }, [t, checkPhone, failedPhone, pendingPhone]);

  const handlePhoneCodeSubmit = useCallback(
    async (code: string) => {
      hasNavigatedRef.current = false;
      setInlineError(null);
      setIsLocalLoading(true);
      try {
        const supabaseUserId = await verifyPhoneOtp(pendingPhone, code, addPhonePasskey ? async (userId, ticket) => {
          try {
            if (!ticket) throw new Error();
            const { linkPhonePasskey } = await import("../../services/auth/passkeyAuth.service");
            await linkPhonePasskey(userId, ticket);
            toastSuccess(t("loginModal.passkeyLinked", "Passkey saved. Use Bio next time."));
          } catch {
            toastInfo(t("loginModal.passkeySkipped", "Passkey not saved. Continuing with phone sign-in."));
          }
        } : undefined);
        await runProvisionAndSignIn(supabaseUserId);
      } catch (e: any) {
        log.error("Phone code verify error", e);
        setInlineError(serverAuthText(e?.message, t("auth.invalidCodeRetry")));
        hasNavigatedRef.current = false;
      } finally {
        if (isMountedRef.current) setIsLocalLoading(false);
      }
    },
    [pendingPhone, runProvisionAndSignIn, t, addPhonePasskey]
  );

  const handleResendPhoneCode = useCallback(() => {
    handlePhoneSubmit(pendingPhone);
  }, [pendingPhone, handlePhoneSubmit]);

  const showLoader = (sessionWait || isWalletLoading) && !needsUsername;
  const content = onClose && needsUsername && provisionalUser ? (
    <PageSafeArea above={!!onClose || (wholeWindow && !asSheet)} className="bg-theme-background">
      <KeyboardAvoidingView behavior="padding" keyboardVerticalOffset={keyboardOffset} style={{ flex: 1 }}>
        <ScrollView {...scrollViewProps} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 24 }}>
          <UsernameRequiredForm
            visible
            provisionalUser={provisionalUser}
            onComplete={completeUsername}
            onSignOut={() => { void signOut().catch(() => {}); }}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </PageSafeArea>
  ) : (
    <PageSafeArea above={!!onClose || (wholeWindow && !asSheet)} className="bg-theme-background">
      {showLoader && (
        <SignInWaitVeil atRoot={!onClose} label={t("copy.afc99407f777", { defaultValue: "Signing you in…" })} />
      )}

      {/* "padding" on BOTH platforms, deliberately. The manifest still says
          `adjustResize`, but this app is edge-to-edge (gradle.properties
          `edgeToEdgeEnabled=true`, targetSdk 35) and the framework then stops
          applying the IME inset to the content view — so on Android nothing
          shrinks by itself and `behavior="height"` was the only thing keeping
          the field reachable at all. It is also what the rest of the repo
          already concluded: GlassModal, ChatScreen and TVScreen all lift
          manually on both platforms for exactly this reason.

          The lift matters twice over: useScrollFieldIntoView takes its
          viewport from the ScrollView's own onLayout, so if the frame never
          shrinks the hook can never see the field as clipped either. */}
      <KeyboardAvoidingView
        behavior="padding"
        keyboardVerticalOffset={keyboardOffset}
        style={{ flex: 1 }}
      >
        <GestureDetector gesture={sheet.scroll}>
          <ScrollView
            {...scrollViewProps}
            onScroll={(event) => {
              scrollViewProps.onScroll(event);
              sheet.onScroll(event);
            }}
            onLayout={(event) => {
              scrollViewProps.onLayout(event);
              if (!Keyboard.isVisible()) {
                const { height } = event.nativeEvent.layout;
                lastViewport = { window: windowHeight, height };
                setLoginViewportHeight(steadyHeight(height));
              }
            }}
            // LoginShortsStack counts on exactly 24 here. `px-6` is 21 on a phone
            // (a rem is 14), which left the clips 3 off centre.
            contentContainerStyle={{ flexGrow: 1, paddingHorizontal: 24 }}
          >
            <View style={{ marginBottom: 20 }}>
              <LoginShortsStack active={isFocused && !showLoader && formUp} viewportHeight={loginViewportHeight} reservedHeight={loginFormHeight + 20} />
            </View>
            <View onLayout={(event) => {
              const { height } = event.nativeEvent.layout;
              if (built && authStep === "main" && !inlineError) lastFormHeight = height;
              setLoginFormHeight(steadyHeight(height));
            }}>
              <AuthErrorNotice
                message={inlineError ?? (authStep === "main" && isSignupBlocked ? t("auth.walletSignupBlocked") : null)}
                style={{ marginBottom: 16 }}
              />
              {phoneWidget}
              {authStep === "phone-code" && canLinkPhone && (
                <SwitchLine style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 16 }}>
                  <Text style={[authText.body, { flex: 1 }]}>
                    {t("loginModal.phonePasskey", "Use a passkey next time instead of a text")}
                  </Text>
                  <CustomSwitch
                    accessibilityLabel={t("loginModal.phonePasskey", "Use a passkey next time instead of a text")}
                    value={addPhonePasskey}
                    disabled={isLoading}
                    onValueChange={setAddPhonePasskey}
                  />
                </SwitchLine>
              )}
              {authStep === "main" ? (
                <>
                {failedPhone && emailBackup ? (
                  <PhoneBackups
                    onEmail={() => void handlePhoneByEmail()}
                    busy={isLocalLoading ? currentProvider : undefined}
                    disabled={isLoading}
                    style={{ marginBottom: 20 }}
                  />
                ) : null}
                {/* Accounts still saved on this phone (logging out of one keeps
                    the others), same rows as the sign-in sheet. */}
                {built ? <SignInSavedProfiles disabled={isLoading} /> : null}
                {!built ? <View style={{ height: loginFormHeight }} /> : <Animated.View onLayout={() => setFormUp(true)} entering={asSheet ? FadeIn.duration(180) : undefined}><SocialLoginIcons
                  onGoogle={handleGoogleLogin}
                  onApple={handleAppleLogin}
                  onTelegram={handleTelegramLogin}
                  onPasskeySignIn={() => void handlePasskey("signin")}
                  onPasskeySignUp={() => void handlePasskey("signup")}
                  passkeyError={passkeyError}
                  passkeyNotSetUp={passkeyNotSetUp}
                  onEmailSubmit={handleEmailSubmit}
                  onPhoneSubmit={handlePhoneSubmit}
                  onConnectWallet={handleWalletConnect}
                  busyProvider={isLocalLoading ? currentProvider : isWalletLoading ? "wallet" : undefined}
                  disabled={isLoading}
                  onFieldExpand={scrollIntoView}
                /></Animated.View>}
                </>
              ) : authStep === "email-code" ? (
                <EmailCodeEntry
                  codeRevision={codeRevision}
                  email={pendingEmail}
                  replaceOnPaste
                  onSubmit={handleEmailCodeSubmit}
                  onBack={() => { setInlineError(null); setAuthStep("main"); }}
                  onResend={handleResendEmailCode}
                  resendAt={emailResendAt}
                  notice={inlineError ? null : emailNotice}
                  loading={isLocalLoading}
                  disabled={authLoading}
                  onFieldExpand={scrollIntoView}
                />
              ) : (
                <>
                <EmailCodeEntry
                  codeRevision={codeRevision}
                  email={pendingPhone}
                  checksItself={!canLinkPhone || addPhonePasskey}
                  onSubmit={handlePhoneCodeSubmit}
                  onBack={() => { setInlineError(null); setAuthStep("main"); }}
                  onResend={handleResendPhoneCode}
                  resendAt={phoneResendAt}
                  notice={codeByEmail && !inlineError ? t("loginModal.codeByEmailSent") : null}
                  loading={isLocalLoading && !currentProvider}
                  disabled={isLoading}
                  onFieldExpand={scrollIntoView}
                />
                {phoneLate || codeByEmail ? (
                  <PhoneBackups
                    onEmail={emailBackup && !codeByEmail ? () => void handlePhoneByEmail() : undefined}
                    onTelegram={() => void handleTelegramLogin()}
                    busy={isLocalLoading ? currentProvider : undefined}
                    disabled={isLoading}
                    style={{ marginTop: 16 }}
                  />
                ) : null}
                </>
              )}
            </View>
            {built && <WalletSetupScreen
              visible={!!walletSetupRequest}
              request={walletSetupRequest}
              onClose={() => setWalletSetupRequest(null)}
              onUnlock={handleWalletUnlock}
              onBiometricUnlock={handleWalletBiometricUnlock}
              onCreate={handleWalletCreate}
              onCreateConfirmed={handleWalletCreateConfirmed}
              onSwitchAccount={handleWalletSwitchAccount}
              onResetWallet={handleResetWallet}
            />}


          </ScrollView>
        </GestureDetector>
        <View style={{ paddingHorizontal: 24, paddingTop: 8, paddingBottom: 16 }}>
            <Text style={[authText.caption, { textAlign: "center" }]}>
              {/* The links travel with the sentence so languages that reorder
                  the terms and the policy still read correctly. */}
              <Trans
                i18nKey="auth.legalLine"
                components={{
                  terms: (
                    <Text
                      style={legalLink}
                      onPress={() => openInApp(TERMS_OF_SERVICE_LINK)}
                      accessibilityRole="link"
                    />
                  ),
                  privacy: (
                    <Text
                      style={legalLink}
                      onPress={() => openInApp(PRIVACY_POLICY_LINK)}
                      accessibilityRole="link"
                    />
                  ),
                }}
              />
            </Text>
        </View>
      </KeyboardAvoidingView>
    </PageSafeArea>
  );

  if (!asSheet) return content;
  const isAndroid = Platform.OS === "android";
  const sheetContent = isAndroid ? (
    <View style={{ flex: 1 }}>
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "#000" }, sheet.dimStyle]} />
      <GestureDetector gesture={sheet.sheetPan}>
        <Animated.View style={[{ flex: 1 }, wholeWindow && { marginTop: insets.top, paddingBottom: insets.bottom }, sheet.sheetStyle]}>
          {/* The page's own ground, on behind the system buttons. */}
          {wholeWindow ? <View className="bg-theme-background" style={StyleSheet.absoluteFill} /> : null}
          {content}
        </Animated.View>
      </GestureDetector>
    </View>
  ) : (
    <View style={{ flex: 1 }}>
      {twoFactor ? <TwoFactorSignIn prompt={twoFactor} /> : content}
      {ownsWalletPicker ? <ScreenWalletPicker /> : null}
    </View>
  );

  if (!onClose) return sheetContent;

  return (
    <Modal
      visible={!isAndroid || !isWalletSheetOpen}
      transparent={isAndroid}
      statusBarTranslucent={isAndroid}
      navigationBarTranslucent={isAndroid}
      presentationStyle={isAndroid ? "overFullScreen" : "pageSheet"}
      animationType={isAndroid ? "none" : "slide"}
      allowSwipeDismissal={dismissible}
      onRequestClose={() => { if (dismissible) dismiss(); }}
    >
      <GestureHandlerRootView style={{ flex: 1 }}>
        {sheetContent}
      </GestureHandlerRootView>
    </Modal>
  );
}

export default SignInScreen;
