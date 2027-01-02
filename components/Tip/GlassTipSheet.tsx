import { useSurfaceDraft, draftIdentity } from '../../hooks/useSurfaceDraft';
import { useSheetClosed } from '../../hooks/useSheetClosed';
/**
 * GlassTipSheet — bottom sheet for sending on-chain token tips.
 *
 * Visual design matches the web "Send Tip" modal (quick-amount grid + custom
 * input), while the on-chain flow mirrors TipModal (approve → sendTip).
 *
 * The surface is a SOLID panel, not a blur. Web can lean on backdrop-filter
 * because the browser genuinely samples what sits behind the dialog; expo-blur
 * on Android only approximates it, so a translucent tint over a bright feed
 * photo or a playing video left the amount field, the balance line and the
 * validation errors reading through the post underneath. Every other sheet in
 * the app — TipAmountSheet, AddToFolderSheet — paints #0C0C0E flat, so match
 * that. Do not reintroduce the BlurView.
 */
import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  Modal,
  Pressable,
  useWindowDimensions,
  StyleSheet,
  Platform,
  Image,
  KeyboardAvoidingView,
  Keyboard,
  ScrollView,
  type ViewStyle,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  withSpring,
  withSequence,
  withDelay,
  runOnJS,
  Easing,
  FadeIn,
  FadeInDown,
  FadeInUp,
  ZoomIn,
} from "react-native-reanimated";
import DraggableSheet, { SheetScrollView } from "../ui/DraggableSheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { LinearGradient } from "expo-linear-gradient";
import Icon from "../ui/Icon";
import { useSolidMain } from "../page/openPage";
import { useUser, useAuthActions } from "../../context/AuthContext";
import { useQueryClient } from "@tanstack/react-query";
import { APP_TOKENS_QUERY_KEY, useAppTokens, useAppTokensConfig, useAppTokensEnabled } from "../../hooks/useAppTokens";
import { noteSentGift, sentGiftComing } from "../../libs/sent-gifts";
import { chatLineGem, flyGiftToPost, gemOnScreen, postGiftComing } from "../../libs/post-gifts";
import { GIFT_DHB_USD, giftSizeInDhb } from "../../libs/gift-layer";
import { newAppTokenKey, tipWithAppTokens, toTokenAmount } from "../../services/app-tokens.service";
import { limitTip, supportedTokens } from "../../config/constants";
import {
  useWeb3Provider,
  useERC20Contract,
  useStreamControllerContract,
  prepareDhbSpend,
} from "../../hooks/use-web3";
import * as ethersImport from "ethers";
import { applyGasMargin, parseTxError } from "../../libs/web3.util";
import { writeContractAA } from "../../libs/aa.write";
import { remixShareFor, splitRemixTip, type RemixShare } from "../../services/remix-links.service";
import { toastWarning } from "../../libs/toast";
import { sendSolanaPayment } from "../../services/solana-payment.service";
import { isSolanaChain } from "../../config/solana.constants";
import { formatCompactNumber } from "../../libs";
import { supabase } from "../../services/supabase";
import { ButtonLoader } from "../DeHubLoader";
import { getAccount } from "../../services/user.service";
import { sanitizeAmountInput } from "../../libs/amount-input";
import { haptic } from "../../libs/haptics";
import TipPayWith, { tipStageLabel } from "./TipPayWith";
import { fundTip, type TipFundingSource } from "../../libs/tip-funding";
import { fundingErrorText } from "../../libs/tip-funding-error";
import { useYieldToWalletUnlock } from "../../hooks/useYieldToWalletUnlock";
import { emitPostTipped, commentTipKey, emitTipMessageSent } from "../../libs/tip-events";
import { registerTipMessage, bindTipMessage, cancelTipMessage, TIP_MESSAGE_MAX_LENGTH } from "../../services/nft.service";
import CreatorSupportAd from './CreatorSupportAd';
import { DIRECT_QUICK_AMOUNTS, MIN_DIRECT_TIP, directTipToken } from "../../libs/direct-tip-tokens";
import GiftPicture from "./GiftPicture";
import TipPages from "./TipPages";
import { SHEET_GLASS_FILL } from "../../theme/sheetGlass";
import { SheetGlassFill } from "../ui/SheetGlass";
import SheetBackdrop, { useSheetBackdrop } from "../ui/SheetBackdrop";
import { useOpenedOnce } from "../ui/WhenOpened";
import { tokenSheet } from "../common/StorefrontGate";
import { DIGITAL_PURCHASES_ENABLED, IS_APP_STORE_BUILD } from "../../config/storefront";
import RiftTipCreditSheet from "./RiftTipCreditSheet";
import { RIFT_TIP_PURCHASES_AVAILABLE } from "../../hooks/useRiftTipCredits";
import { usePersonName } from "../../hooks/usePersonName";
import SocialAvatar from "../common/SocialAvatar";
import AccountBadge from "../common/AccountBadge";
import BuyDhbSheet from "../Dpay/BuyDhbSheet";
import { tokenLabel } from "../../libs/token-label";
import { GIFT_TIERS, pickedTier } from "../../config/gift-tiers";
import TipVoiceNote from "./TipVoiceNote";
import { TIP_VOICE_SECONDS, uploadTipVoice, type TipVoiceClip } from "../../libs/tipVoice";
import { errorLine } from "../../libs/friendly-error";
import KeyboardSpace from "../ui/KeyboardSpace";

/** The strip the drag handle sits in. */
const HANDLE_HEIGHT = 24;

/** The live gift ladder, cheapest first: what each amount plays on stream. */
const GIFT_LADDER = [...GIFT_TIERS].sort((a, b) => a.min - b.min);

/** One picture per gift, served by the site so the app carries no copies of its own. */
/** The step before leaves at once, so the next one starts half there: from nothing, the sheet stood empty for a moment. */
const STEP_IN = FadeIn.duration(180).withInitialValues({ opacity: 0.45 });
/** The steps of the sheet: the options, an amount of the sender's own, a note, then the confirmation. */
type TipStage = "pick" | "amount" | "note" | "confirm";

// ── Assets ───────────────────────────────────────────────────────────────────
const DEHUB_COIN = require("../../assets/web-icons/dehub-coin.png");
const USDC_COIN = require("../../assets/tokens/USDC.png");
const USDT_COIN = require("../../assets/tokens/USDT.png");

// ── Quick-amount presets ─────────────────────────────────────────────────────
const QUICK_AMOUNTS = [500, 1_000, 5_000, 10_000, 25_000, 50_000, 100_000, 1_000_000] as const;

// The chips are redrawn on every keystroke in the sheet, and each
// toLocaleString builds a number formatter (slow on Hermes), so each preset's
// label is worked out once.
const presetLabels = new Map<number, string>();
const formatPreset = (n: number): string => {
  let label = presetLabels.get(n);
  if (label === undefined) {
    label = n >= 1_000_000 ? `${(n / 1_000_000).toLocaleString()}M` : n.toLocaleString();
    presetLabels.set(n, label);
  }
  return label;
};

// ── Monochrome accent gradient (matches AccentButtonGradient) ────────────────
const ACCENT_GRADIENT: [string, string] = [
  "rgba(255,255,255,0.20)",
  "rgba(255,255,255,0.08)",
];

/** The one key that moves a step on or sends: solid on dark and light System, the sheet's glass elsewhere. */
function SendKey({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  if (useSolidMain()) return <View style={[styles.sendGradient, { backgroundColor: "#FFFFFF" }, style]}>{children}</View>;
  return (
    <LinearGradient colors={ACCENT_GRADIENT} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.sendGradient, style]}>
      {children}
    </LinearGradient>
  );
}

function SendWord({ children }: { children: React.ReactNode }) {
  return <Text style={[styles.sendBtnText, useSolidMain() && { color: "#0B0B0C" }]} numberOfLines={1}>{children}</Text>;
}

// ── Props ────────────────────────────────────────────────────────────────────
export interface GlassTipSheetProps {
  visible: boolean;
  onClose: () => void;
  toAddress: string;
  tokenId?: number;
  recipientName?: string;
  /** Their photo, when the page already shows it: no letter first. */
  recipientAvatar?: string;
  /** "content" = tipping a post, "user" = tipping a person (DM etc.) */
  tipContext?: "content" | "user";
  /** Post's chain — when Solana (101/103), tip in SOL via the backend-built tx (#41). */
  paymentChainId?: number;
  /** Tipping a comment's author: stamped on the tip record so the comment can
   *  show its own total. Comment tips always take the EVM DHB path — don't
   *  pass paymentChainId with this. */
  commentId?: number;
  /** Tipping a Build request: pays its poster, from the Tokens balance. */
  requestId?: string;
  /** A tip on a comment under a Build request: pays whoever wrote it. */
  requestCommentId?: string;
  /** Tipping a Public Chat line: pays whoever wrote it, from the Tokens balance. */
  chatMessageId?: string;
  /** Tipping a stage's host from inside the stage: the gift plays for everyone there. */
  stageId?: string;
  /** A diamond that is not a post's, like a story's (`storyGem`): the same gifts, and the one sent flies into it. */
  gemSpot?: string;
  /**
   * Fix the amount and hide the pickers.
   *
   * Set when the sheet is confirming a request raised somewhere else — a
   * television asking this phone to sign for it. The person is approving a
   * SPECIFIC amount that another screen is already showing them; letting them
   * quietly change it here would resolve that request with a number the TV
   * never displayed, and the TV would report a tip that did not happen.
   */
  lockedAmount?: number;
  /**
   * A gift on a live: the quick amounts become the gift ladder, one tile per
   * celebration with its icon, so the viewer sees what each amount plays.
   */
  giftTiers?: boolean;
  /** That gift plays away from a live's own screen: on its video in the feed, or over the whole app (Stories). */
  giftOnStage?: boolean;
  /**
   * `txHash` is present on the EVM (DHB) path only. The Solana path submits
   * through the backend and does not hand a signature back, so callers that
   * need a hash — the TV approval flow — must stay on DHB.
   */
  onSuccess?: (
    amount: number,
    txHash?: string,
    /** Where the payment actually went: the wallet's chain and the signing account.
     *  A tip from the Tokens balance has no hash; it hands back the server's
     *  `receipt` instead, with the public message that went with it. */
    paid?: {
      chainId?: number; payer?: string; receipt?: string; message?: string;
      /** The sender's own recording of that message, when they made one. */
      voice?: string;
      /** The size of the gift in DHB, when it was paid in USDC or USDT. */
      giftAmount?: number;
      selectedTier?: string;
    },
  ) => void;
}

/**
 * Ask for an on-chain tip's record to be written, so the earnings screens and
 * per-comment tip totals include it. The app no longer writes the row itself:
 * it names the payment, and the `tip-record` function writes what the API has
 * on file for it. `commentId` says which comment the tip was for (the chain
 * only carries the post). Fire-and-forget: the API also writes a post tip's
 * row by itself, and a failed save must not error a tip that already moved
 * money.
 */
async function persistTipRecord(params: { txHash: string; commentId: number | null }): Promise<void> {
  // A comment tip needs this call to land after the payment is indexed.
  const attempts = params.commentId != null ? 6 : 3;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const { data, error } = await supabase.functions.invoke("tip-record", {
      body: { txHash: params.txHash, ...(params.commentId != null ? { commentId: String(params.commentId) } : {}) },
    });
    if (!error && (data as { recorded?: boolean } | null)?.recorded) return;
    if (error) console.warn(`[Tip] record attempt ${attempt}/${attempts} failed:`, error.message);
    if (attempt < attempts) await new Promise((r) => setTimeout(r, 1500 * attempt));
  }
}

// ── Component ────────────────────────────────────────────────────────────────
const GlassTipSheetComponent: React.FC<GlassTipSheetProps> = ({
  visible,
  onClose,
  toAddress,
  tokenId = 0,
  recipientName,
  recipientAvatar,
  tipContext = "content",
  paymentChainId,
  commentId,
  requestId,
  requestCommentId,
  chatMessageId,
  stageId,
  gemSpot,
  lockedAmount,
  giftTiers = false,
  giftOnStage = false,
  onSuccess,
}) => {
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  // Tall enough for two rows of gifts on a short phone, so no step has to scroll.
  const SHEET_MAX_HEIGHT = screenHeight * 0.8;
  const shortPhone = screenHeight < 700;
  const user = useUser();
  const { requireAuth, patchUser } = useAuthActions();
  const { provider, account, chainId } = useWeb3Provider();

  // ── Animation ────────────────────────────────────────────────────────────
  const translateY = useSharedValue(SHEET_MAX_HEIGHT);
  const backdropOpacity = useSharedValue(0);
  const backdrop = useSheetBackdrop();
  const [isFullyClosed, setIsFullyClosed] = useSheetClosed(visible);

  useEffect(() => {
    if (visible) {
      setIsFullyClosed(false);
      resetState();
      translateY.value = withTiming(0, {
        duration: 300,
        easing: Easing.out(Easing.cubic),
      });
      backdropOpacity.value = withTiming(1, { duration: 250 });
    } else if (translateY.value >= SHEET_MAX_HEIGHT - 1) {
      // Its own swipe or close button already slid it off: drop the window now.
      backdropOpacity.value = 0;
      setIsFullyClosed(true);
    } else {
      // Closed from outside (a pick, a send): slide it away before the window goes.
      translateY.value = withTiming(
        SHEET_MAX_HEIGHT,
        { duration: 220, easing: Easing.in(Easing.cubic) },
        () => runOnJS(setIsFullyClosed)(true),
      );
      backdropOpacity.value = withTiming(0, { duration: 180 });
    }
  }, [visible]);

  const closeSheet = useCallback(() => {
    translateY.value = withTiming(
      SHEET_MAX_HEIGHT,
      { duration: 220, easing: Easing.in(Easing.cubic) },
      () => runOnJS(onClose)(),
    );
    backdropOpacity.value = withTiming(0, { duration: 180 });
  }, [onClose, SHEET_MAX_HEIGHT]);


  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const { t } = useTranslation();
  const sendInk = useSolidMain() ? "#0B0B0C" : "#fff";
  const yielded = useYieldToWalletUnlock(visible);

  // ── Tip state ────────────────────────────────────────────────────────────
  const isLocked = typeof lockedAmount === "number" && lockedAmount > 0;
  const [amount, setAmount] = useSurfaceDraft("components/Tip/GlassTipSheet.tsx:amount", isLocked ? String(lockedAmount) : "", `${toAddress}:${requestId ?? requestCommentId ?? chatMessageId ?? tokenId ?? ""}:${commentId ?? ""}`);
  const [selectedPreset, setSelectedPreset] = useState<number | null>(null);
  const [apple, setApple] = useState(false);
  const [phase, setPhase] = useState<
    "idle" | "funding" | "approving" | "sending" | "pending" | "sent" | "error"
  >("idle");
  // Sent from the feed or Stories, the gift plays on that live's video, or over the whole app where there is none: that place gets ready now.
  useEffect(() => {
    if (visible && giftTiers && giftOnStage) sentGiftComing(toAddress);
  }, [visible, giftTiers, giftOnStage, toAddress]);
  /** The gift is on its way into the post's diamond, which this sheet covers. */
  const [flying, setFlying] = useState(false);
  useEffect(() => { if (visible) setFlying(false); }, [visible]);
  // A gift plays the moment it is paid, on the screen this sheet covers.
  const giftPaid = (!!giftTiers || flying) && visible && phase === "sent";
  useEffect(() => {
    if (giftPaid) closeSheet();
  }, [giftPaid, closeSheet]);
  // Another token to pay with; it becomes DHB on Base before the tip is sent.
  const [payWith, setPayWith] = useState<TipFundingSource | null>(null);
  const [fundingLabel, setFundingLabel] = useState("");
  const [tipError, setTipError] = useState<string | null>(null);
  const [lastAmount, setLastAmount] = useState<number | null>(null);
  const [recipientPrivate, setRecipientPrivate] = useState(false);
  const [privacyChecking, setPrivacyChecking] = useState(false);
  const sendInFlight = useRef(false);
  // A message rides with a post tip. It is written before the tip goes out and
  // the server posts it only once the tip confirms.
  const [message, setMessage] = useSurfaceDraft("components/Tip/GlassTipSheet.tsx:message", "", `${toAddress}:${tokenId ?? ""}`);
  const [messagePrivate, setMessagePrivate] = useState(false);
  // A live gift's line can be said in the sender's own voice instead of typed.
  const [giftVoice, setGiftVoice] = useState<TipVoiceClip | null>(null);
  const sentVoice = useRef<{ uri: string; key: string } | null>(null);
  const [voiceRecording, setVoiceRecording] = useState(false);
  const tipMessage = useRef<{ id: string; submitted: boolean } | null>(null);
  const pendingConfirmation = useRef<{ hash?: string; amount: number; confirm: () => Promise<void> } | null>(null);

  useEffect(() => {
    if (!visible || !toAddress) return;
    let cancelled = false;
    setPrivacyChecking(true);
    getAccount(toAddress)
      .then((res: any) => {
        const profile = res?.data?.result || res?.result || res;
        if (!cancelled) setRecipientPrivate(profile?.hideBadgeAndBalance === true);
      })
      .catch(() => { if (!cancelled) setRecipientPrivate(false); })
      .finally(() => { if (!cancelled) setPrivacyChecking(false); });
    return () => { cancelled = true; };
  }, [visible, toAddress]);

  // The App Store build never pays on chain: a tip on a Solana post is paid
  // in Tokens there like any other.
  const isSolanaTip = isSolanaChain(paymentChainId) && !IS_APP_STORE_BUILD;

  // ── Steps ─────────────────────────────────────────────────────────────
  // A requested amount has nothing to pick, and SOL has no quick amounts.
  const firstStage: TipStage = isLocked ? "confirm" : isSolanaTip ? "amount" : "pick";
  const [stage, setStage] = useState<TipStage>(firstStage);
  const stageTrail = useRef<TipStage[]>([]);
  const [buyOpen, setBuyOpen] = useState(false);
  const [pickHeight, setPickHeight] = useState(0);
  useEffect(() => {
    if (!visible) return;
    stageTrail.current = [];
    setStage(firstStage);
    setBuyOpen(false);
  }, [visible, firstStage]);
  const goStage = (next: TipStage) => {
    Keyboard.dismiss();
    stageTrail.current.push(stage);
    setStage(next);
  };
  const backStage = () => {
    Keyboard.dismiss();
    setStage(stageTrail.current.pop() ?? firstStage);
  };
  const [keyboardUp, setKeyboardUp] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === "ios";
    const shown = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", () => setKeyboardUp(true));
    const hidden = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () => setKeyboardUp(false));
    return () => { shown.remove(); hidden.remove(); };
  }, []);
  // Tips can be paid in USDC/USDT on the wallet's chain (Base or BNB Chain),
  // straight to the creator through the tip contract. The typed amount is
  // then in that token.
  // In-app DHB: while the token contract is paused, tips come out of the
  // Riftn balance instead of the wallet, a tip asked for on a TV included.
  const appTokensOn = useAppTokensEnabled();
  const canPayWithOther = DIGITAL_PURCHASES_ENABLED && !isSolanaTip && !isLocked && !requestId && !requestCommentId && !chatMessageId && (chainId === 8453 || chainId === 56) && !!account;
  const directToken = canPayWithOther && payWith?.chainId === chainId ? directTipToken(payWith) : null;
  // Tokens pay unless the sender picked USDC or USDT from their wallet for this tip.
  const useApp = appTokensOn && !isSolanaTip && !directToken;
  // Not known yet which balance pays: no "0" from the wrong one, and the Buy tokens key keeps its place.
  const payerUnknown = useAppTokensConfig().isLoading && !isSolanaTip && !directToken;
  const appQuery = useAppTokens(useApp && visible, "tip");
  const appAccount = appQuery.isEnabled && appQuery.isSuccess && appQuery.fetchStatus === "idle" ? appQuery.data : undefined;
  const appBalance = useApp && appAccount ? Math.floor(Number(appAccount.balance) * 100) / 100 : null;
  const queryClient = useQueryClient();
  /** One key per tip attempt, kept across a retry so the tip can't be paid twice. */
  const appTipKey = useRef<string | null>(null);
  const directBalance = directToken && payWith ? Number(((ethersImport as any).ethers || ethersImport).utils.formatUnits(payWith.balance.toString(), payWith.decimals)) : null;
  const coinImage = directToken ? (directToken.symbol === "USDT" ? USDT_COIN : USDC_COIN) : DEHUB_COIN;
  const tipCurrency = isSolanaTip ? "SOL" : directToken?.symbol ?? "DHB";
  const numericAmount = Number(amount) || 0;
  const balance = useApp ? (appBalance ?? 0) : (user?.tokenBalances?.DHB ?? 0) as number;
  const overLimit = !isSolanaTip && !directToken && numericAmount > limitTip;
  const belowDirectMin = !!directToken && numericAmount > 0 && numericAmount < MIN_DIRECT_TIP;
  // Solana balance is enforced on-chain by the transfer itself.
  //
  // `balance` is the cached figure and it is routinely stale -- it is fetched once
  // per session and never reduced when the wallet spends elsewhere. It is fine
  // as a hint, but it must not be the thing that refuses a tip: when it reads
  // low the owner is blocked from spending DHB they actually hold. The real
  // refusal is prepareDhbSpend, which reads the chain at send time.
  const insufficient = !isSolanaTip && (directBalance != null ? numericAmount > directBalance : !payWith && numericAmount > balance);
  const isSelf =
    !!user?.walletAddress &&
    user.walletAddress?.toLowerCase() === toAddress?.toLowerCase();
  const isBusy = phase === "funding" || phase === "approving" || phase === "sending";
  const canMessage = commentId == null && tokenId > 0 && !isSolanaTip && !isLocked;
  /** A tip on a post that is not on air, or on a Public Chat line: the same gifts, and the one sent flies into the diamond there. */
  const postGift = !giftTiers && requestId == null && (chatMessageId != null || gemSpot != null || (canMessage && tipContext === "content"));
  const gemId = gemSpot ?? (chatMessageId != null ? chatLineGem(chatMessageId) : String(tokenId));
  // A stage plays them to everyone in it.
  const gifts = giftTiers || postGift || !!stageId;
  useEffect(() => { if (visible && postGift) postGiftComing(); }, [visible, postGift]);
  /** Tells the post it was tipped: as the gift lands when its diamond is on screen, else straight away. */
  const tellPost = async (amountPaid: number, size: number) => {
    // A chat line hears its new total from the room itself.
    const told = () => { if (chatMessageId == null && gemSpot == null) emitPostTipped(tokenId, amountPaid || undefined); };
    const gem = postGift ? await gemOnScreen(gemId, { width: screenWidth, height: screenHeight }) : null;
    if (!gem) return told();
    setFlying(true);
    flyGiftToPost(gemId, pickedTier(size, apple).key, gem, told);
  };
  const messageText = canMessage ? message.trim() : "";
  const messageTooLong = Math.max(messageText.length, TIP_MESSAGE_MAX_LENGTH) !== TIP_MESSAGE_MAX_LENGTH;
  // The room hears the recording, so it only goes with a public line on a Tokens gift.
  const voiceOffered = !!giftTiers && useApp && canMessage && !messagePrivate;
  const voiceClip = voiceOffered ? giftVoice : null;
  const disableSend =
    messageTooLong || isBusy || privacyChecking || payerUnknown || recipientPrivate || numericAmount <= 0 || overLimit || isSelf || belowDirectMin
    || (directBalance != null && numericAmount > directBalance)
    || (useApp && (appBalance == null || numericAmount > appBalance));

  const tokenMeta = useMemo(() => {
    if (!chainId) return undefined;
    if (directToken) return { address: directToken.address, decimals: directToken.decimals };
    return supportedTokens.find(
      (t) => t.chainId === chainId && t.symbol === "DHB",
    );
  }, [chainId, directToken]);

  const tokenAddress = tokenMeta?.address;
  const controllerAddress = chainId
    ? (require("../../config/web3.constants") as any)
        .STREAM_CONTROLLER_CONTRACT_ADDRESSES?.[chainId] || undefined
    : undefined;
  const tokenContract = useERC20Contract(tokenAddress);
  const controllerContract = useStreamControllerContract();

  const resetState = useCallback(() => {
    // A locked sheet resets TO its amount, not to empty. This runs on every
    // open, so clearing here would blank the figure the moment the sheet
    // appeared and leave the approve button disabled with nothing to explain it.
    const pending = pendingConfirmation.current;
    setAmount.initialize(pending ? String(pending.amount) : isLocked ? String(lockedAmount) : "");
    setSelectedPreset(null);
    if (!pending) setApple(false);
    // Every open starts in DHB. A stablecoin picked last time would otherwise
    // reinterpret this creator's saved DHB draft as USDC.
    if (!pending) setPayWith(null);
    setPhase(pending ? 'pending' : 'idle');
    setTipError(pending ? t('staking.pendingSubmitted', { amount: pending.amount.toLocaleString() }) + '\n' + (pending.hash ?? '') : null);
    setLastAmount(null);
    setGiftVoice(null);
  }, [isLocked, lockedAmount, t, setAmount]);

  // ── Quick amount press ───────────────────────────────────────────────────
  const handlePresetPress = useCallback((preset: number) => {
    if (isLocked || pendingConfirmation.current) return;
    setApple(false);
    setSelectedPreset(preset);
    setAmount(String(preset));
  }, [isLocked, setAmount]);

  const handleInputChange = useCallback((val: string) => {
    if (isLocked || pendingConfirmation.current) return;
    // Allow decimals for SOL tips and cents for stablecoins; integer-only for DHB.
    const cleaned = isSolanaTip
      ? sanitizeAmountInput(val, 9)
      : sanitizeAmountInput(val, directToken ? 2 : 0);
    setAmount(cleaned);
    setSelectedPreset(null);
    setApple(false);
  }, [isSolanaTip, isLocked, setAmount, directToken]);

  // 5,000 Tokens is not 5,000 USDC: the amount picked is carried over at the
  // price a token sells for, so the same tip (and the same gift) is what the
  // other coin pays for.
  const changePayWith = useCallback((source: TipFundingSource | null) => {
    setApple(false);
    const toCoin = !!directTipToken(source) && !directToken;
    const toTokens = !directTipToken(source) && !!directToken;
    const picked = Number(amount) || 0;
    if ((toCoin || toTokens) && picked > 0) {
      setAmount(String(toCoin
        ? Math.max(MIN_DIRECT_TIP, Math.round(picked * GIFT_DHB_USD * 100) / 100)
        : Math.max(1, Math.round(picked / GIFT_DHB_USD))));
      setSelectedPreset(null);
    }
    setPayWith(source);
  }, [directToken, setAmount, amount]);

  // ── Send tip (on-chain) ──────────────────────────────────────────────────
  const handleSend = useCallback(() => {
    // A retry of a submitted tip only reads its receipt, never signs again.
    if (pendingConfirmation.current) {
      const pending = pendingConfirmation.current;
      if (sendInFlight.current) return;
      sendInFlight.current = true;
      setPhase('sending');
      void pending.confirm().catch(() => {
        setPhase('pending');
        setTipError(t('staking.pendingSubmitted', { amount: pending.amount.toLocaleString() }) + '\n' + (pending.hash ?? ''));
      }).finally(() => { sendInFlight.current = false; });
      return;
    }
    // The privacy lookup below is awaited before `phase` moves off "idle", so
    // a second tap in that window would send a second tip. Lock synchronously.
    requireAuth(async () => {
      if (sendInFlight.current) return;
      sendInFlight.current = true;
      try {
        await sendTipNow();
      } finally {
        const waiting = tipMessage.current;
        if (waiting && !waiting.submitted) {
          tipMessage.current = null;
          void cancelTipMessage(waiting.id).catch(() => {});
        }
        sendInFlight.current = false;
        setPrivacyChecking(false);
      }
    });
    async function sendTipNow() {
      try {
        setPrivacyChecking(true);
        const res: any = await getAccount(toAddress);
        const profile = res?.data?.result || res?.result || res;
        if (profile?.hideBadgeAndBalance) {
          setRecipientPrivate(true);
          setTipError(
            t(
              "tip.privateBalanceError",
              "This account has disabled tips while private balance mode is on.",
            ),
          );
          return;
        }
      } catch {
        setTipError(
          t(
            "tip.privacyCheckFailed",
            "Could not verify the recipient privacy setting. No tip was sent.",
          ),
        );
        return;
      }
      setPrivacyChecking(false);
      if (disableSend || (phase !== "idle" && phase !== "error")) return;
      setTipError(null);

      if (messageText && !tipMessage.current) {
        try {
          const reg = await registerTipMessage({ tokenId, amount: numericAmount, content: messageText, isPrivate: messagePrivate });
          if (!reg?.result || !reg.messageId) {
            setTipError(reg?.error || t("tip.messageFailed", "Your message couldn't be added. No tip was sent."));
            return;
          }
          tipMessage.current = { id: reg.messageId, submitted: false };
        } catch {
          setTipError(t("tip.messageFailed", "Your message couldn't be added. No tip was sent."));
          return;
        }
      }

      // In-app DHB: the server checks the balance, picks who is paid and
      // moves it in one step. Nothing is signed and nothing goes on chain.
      if (useApp) {
        if (isSelf) {
          setTipError(t("tip.cannotTipSelf", "You can't tip yourself"));
          return;
        }
        setPhase("sending");
        // The recording is stored first: a gift is never paid for a clip that did not arrive.
        let voice: string | undefined;
        if (voiceClip) {
          try {
            if (sentVoice.current?.uri !== voiceClip.uri) {
              sentVoice.current = { uri: voiceClip.uri, key: await uploadTipVoice(voiceClip) };
            }
            voice = sentVoice.current.key;
          } catch {
            setPhase("error");
            haptic.error();
            setTipError(t("liveGift.voiceFailed", "Your recording was not sent. Try again, or remove it."));
            return;
          }
        }
        if (!appTipKey.current) appTipKey.current = newAppTokenKey();
        if (giftTiers) noteSentGift(appTipKey.current);
        try {
          const res = await tipWithAppTokens({
            tokenId: tokenId > 0 ? String(tokenId) : undefined,
            commentId: commentId != null ? String(commentId) : undefined,
            requestId,
            requestCommentId,
            chatMessageId,
            stageId,
            to: toAddress,
            amount: toTokenAmount(numericAmount),
            key: appTipKey.current,
            // A live gift: what it plays, and the public line read out on stream.
            ...(giftTiers ? {
              selectedTier: pickedTier(numericAmount, apple).name,
              ...(messageText && !messagePrivate ? { message: messageText.slice(0, 200) } : {}),
              ...(voice ? { voice } : {}),
            } : {}),
          });
          appTipKey.current = null;
          if (tipMessage.current) tipMessage.current.submitted = true;
          setPhase("sent");
          haptic.success();
          setLastAmount(numericAmount);
          const me = user?.walletAddress || user?.address;
          queryClient.setQueryData([APP_TOKENS_QUERY_KEY, me?.toLowerCase() ?? null], (old: any) => (old ? { ...old, balance: res.balance } : old));
          void queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] });
          // The server wrote the tip's record with the tip itself; the
          // post's tip figure on screen moves by what was paid right now.
          if (commentId != null) emitPostTipped(commentTipKey(commentId));
          else if (tokenId || chatMessageId != null || gemSpot != null) void tellPost(Number(res.amount) || numericAmount, Number(res.amount) || numericAmount);
          const sentMessage = tipMessage.current;
          tipMessage.current = null;
          if (sentMessage) {
            // The server posts the message with the tip itself.
            setMessage.complete(message, "");
            emitTipMessageSent(tokenId);
          }
          onSuccess?.(numericAmount, undefined, {
            receipt: res.receipt,
            selectedTier: pickedTier(numericAmount, apple).name,
            message: sentMessage && !messagePrivate ? messageText || undefined : undefined,
            voice,
          });
          sentVoice.current = null;
          setGiftVoice(null);
          setAmount.complete(amount, "");
          setSelectedPreset(null);
        } catch (e: any) {
          // The server answered (not enough DHB, tips off…): that attempt is
          // over. A dropped connection keeps the key, so tapping again
          // finishes the same tip instead of paying twice. So does a server
          // that is busy or down: it may have taken the tip already.
          if (e?.status >= 400 && e.status < 500 && e.status !== 429) appTipKey.current = null;
          setPhase("error");
          haptic.error();
          setTipError(errorLine(e, t("tip.appFailed", "Your tip was not sent. Try again.")));
        }
        return;
      }

      // Solana tip (#41): transfer SOL to the creator via the backend-built tx.
      if (isSolanaTip) {
        setPhase("sending");
        try {
          await sendSolanaPayment({
            tokenId,
            kind: "tip",
            amount: numericAmount,
            chainId: paymentChainId,
          });
          setPhase("sent");
          haptic.success();
          setLastAmount(numericAmount);
          if (commentId != null) emitPostTipped(commentTipKey(commentId));
          else if (tokenId) emitPostTipped(tokenId);
          onSuccess?.(numericAmount);
          setAmount.complete(amount, "");
          setSelectedPreset(null);
        } catch (e) {
          setPhase("error");
          haptic.error();
          setTipError(
            e instanceof Error ? e.message : t("tip.solanaFailed", "Solana tip failed"),
          );
        }
        return;
      }

      if (
        !provider ||
        !account ||
        !chainId ||
        !tokenContract ||
        !controllerContract ||
        !tokenMeta ||
        !tokenAddress ||
        !controllerAddress
      ) {
        setTipError(t("tip.missingWeb3", "Missing web3 context"));
        return;
      }
      if (isSelf) {
        setTipError(t("tip.cannotTipSelf", "You can't tip yourself"));
        return;
      }

      try {
        const ethers = (ethersImport as any).ethers || ethersImport;
        const amountBN = ethers.utils.parseUnits(
          String(numericAmount),
          tokenMeta.decimals || 18,
        );
        // A DHB tip on a duet, stitch or reaction sends the original creator
        // their share (web's use-tip-payment). Comment tips, stablecoin tips
        // and unlock payments never split.
        const remixShare: RemixShare | null = !directToken && commentId == null && !isLocked && tokenId > 0
          ? await remixShareFor(tokenId, toAddress, account)
          : null;
        const split = splitRemixTip(numericAmount, remixShare);
        const creatorAmount = split.source ? split.remixer : numericAmount;
        const creatorAmountBN = split.source
          ? ethers.utils.parseUnits(String(creatorAmount), tokenMeta.decimals || 18)
          : amountBN;

        if (payWith && canPayWithOther && !directToken) {
          setPhase("funding");
          try {
            await fundTip({
              source: payWith,
              amountDhb: numericAmount,
              walletAddress: account,
              onStage: (stage) => setFundingLabel(tipStageLabel(t as any, stage, payWith)),
            });
          } catch (e) {
            setPhase("error");
              haptic.error();
            setTipError(fundingErrorText(t as any, e) || t("tip.payFailed", "Could not convert {{symbol}} to tokens", { symbol: payWith.symbol }));
            return;
          }
        }

        // Balance, allowance and approval, all against the address that will
        // actually sign. Replaces a cached-balance gate that could not see a
        // spend made anywhere else.
        setPhase("approving");
        try {
          await prepareDhbSpend(tokenContract, controllerAddress, amountBN);
        } catch (e) {
          setPhase("error");
          haptic.error();
          setTipError(parseTxError(e, "approve"));
          return;
        }

        // Send
        setPhase("sending");
        try {
          const res = await writeContractAA(
            controllerContract,
            "sendTip",
            [tokenId, creatorAmountBN, toAddress, tokenAddress],
            { context: "send" },
          );
          if (tipMessage.current) tipMessage.current.submitted = true;

          // Only a confirmed receipt can update tip history or the displayed balance.
          const confirmTip = async () => {
            let receipt: any;
            try { receipt = await res.wait?.(1); }
            catch (error: any) {
              if (error?.code === 'TRANSACTION_REPLACED' && error.cancelled) {
                pendingConfirmation.current = null;
                setPhase('error');
                setTipError(t('wallet.transactionFailed'));
                return;
              }
              throw error;
            }
            if (!receipt) throw new Error('Receipt unavailable');
            pendingConfirmation.current = null;
            if (receipt.status !== 1) {
              setPhase("error");
            haptic.error();
              setTipError(t("wallet.transactionFailed"));
              return;
            }
            setPhase("sent");
            haptic.success();
            setLastAmount(numericAmount);

            // Record the tip the way web does. Mobile tips never wrote a
            // tip_records row, which is why they're missing from the earnings
            // screens; comment tips additionally need the row for their totals.
            // DHB path only — Solana tips are SOL-denominated and would corrupt
            // the DHB sums this table feeds.
            const txHash: string =
              receipt?.transactionHash || res.hash || "";
            // A stablecoin tip is not DHB: it stays out of tip_records and the
            // DHB balance; the backend records it with its own ticker.
            if (txHash && account && !directToken) {
              void persistTipRecord({ txHash, commentId: commentId ?? null });
            }

            // The original creator's share goes out after the main tip has
            // landed, so a failure here never undoes the tip itself.
            if (remixShare && split.source && account) {
              const share = remixShare;
              const sourceAmount = split.source;
              void (async () => {
                try {
                  const shareBN = ethers.utils.parseUnits(String(sourceAmount), tokenMeta.decimals || 18);
                  const shareTx = await writeContractAA(
                    controllerContract,
                    "sendTip",
                    [share.sourceTokenId, shareBN, share.sourceAddress, tokenAddress],
                    { context: "send" },
                  );
                  const shareReceipt: any = await shareTx.wait?.(1);
                  if (!shareReceipt || shareReceipt.status !== 1) throw new Error("share failed");
                  const shareHash: string = shareReceipt.transactionHash || shareTx.hash || "";
                  if (shareHash) {
                    void persistTipRecord({ txHash: shareHash, commentId: null });
                  }
                } catch {
                  toastWarning(t("remixLinks.shareFailed", { defaultValue: "Your tip was sent, but the original creator's share didn't go through." }));
                }
              })();
            }

            // Optimistic balance patch
            if (!directToken) try {
              await patchUser((prev) => ({
                tokenBalances: {
                  ...(prev.tokenBalances || {}),
                  DHB: Math.max(
                    0,
                    Number((prev.tokenBalances || {}).DHB || 0) - numericAmount,
                  ),
                },
              } as any));
            } catch {}

            if (commentId != null) emitPostTipped(commentTipKey(commentId));
            else if (tokenId || gemSpot != null) void tellPost(directToken ? 0 : numericAmount, giftSizeInDhb(numericAmount, !!directToken));
            const sentMessage = tipMessage.current;
            tipMessage.current = null;
            if (sentMessage) {
              setMessage.complete(message, "");
              const bound = txHash ? bindTipMessage(sentMessage.id, txHash).catch(() => null) : Promise.resolve(null);
              void bound.then(() => emitTipMessageSent(tokenId));
            }
            // A live hears of this gift from the chain; this phone has played it already.
            if (giftTiers && txHash) noteSentGift(txHash);
            onSuccess?.(numericAmount, txHash || undefined, {
              chainId,
              payer: account ?? undefined,
              giftAmount: giftSizeInDhb(numericAmount, !!directToken),
              selectedTier: pickedTier(giftSizeInDhb(numericAmount, !!directToken), apple).name,
            });
            setAmount.complete(amount, "");
            setSelectedPreset(null);
          };
          pendingConfirmation.current = { hash: res.hash, amount: numericAmount, confirm: confirmTip };
          await confirmTip();
        } catch (e) {
          if (pendingConfirmation.current) {
            setPhase('pending');
            setTipError(t('staking.pendingSubmitted', { amount: numericAmount.toLocaleString() }) + '\n' + (pendingConfirmation.current.hash ?? ''));
            return;
          }
          setPhase("error");
          haptic.error();
          setTipError(parseTxError(e, "send"));
        }
      } catch (e) {
        setPhase("error");
        setTipError(parseTxError(e, "send"));
      }
    }
  }, [requireAuth,
    disableSend,
    recipientPrivate,
    phase,
    provider,
    account,
    chainId,
    tokenContract,
    controllerContract,
    tokenMeta,
    tokenAddress,
    controllerAddress,
    isSelf,
    numericAmount,
    tokenId,
    toAddress,
    onSuccess,
    patchUser,
    isSolanaTip,
    paymentChainId,
    payWith,
    canPayWithOther,
    directToken,
    messageText, messagePrivate, message, setMessage, voiceClip,
    useApp, user, queryClient,
    apple,
    t, setAmount, amount]);

  const recipientPersonName = usePersonName(toAddress, { displayName: recipientName });

  // ── Render nothing when fully closed ─────────────────────────────────────
  if (!visible && isFullyClosed) return null;

  const recipientLabel = recipientPersonName;
  const unitWord = isSolanaTip ? "SOL" : directToken?.symbol ?? tokenLabel();
  const heldLine = payerUnknown || (useApp && appBalance == null)
    ? payerUnknown || appQuery.isFetching
      ? "\u00a0"
      : t("tip.balanceUnavailable", "Couldn’t load your token balance.")
    : isSolanaTip
      ? t("tip.paidInSol", "Paid in SOL on Solana")
      : t("tip.youHave", "You have {{amount}} {{unit}}", {
          amount: (directBalance != null ? directBalance : Math.floor(balance)).toLocaleString(undefined, { maximumFractionDigits: 2 }),
          unit: unitWord,
        });
  // Whole Tokens read with their thousands marked; what is typed back is cleaned to digits again.
  const shownAmount = !isSolanaTip && !directToken && amount ? Number(amount).toLocaleString() : amount;
  const quickAmounts: readonly number[] = directToken ? DIRECT_QUICK_AMOUNTS : QUICK_AMOUNTS;
  const maxAmount = directBalance != null ? Math.floor(directBalance * 100) / 100 : Math.min(Math.floor(balance), limitTip);
  // The gifts are the quick amounts, on a live and on a post. A coin from the wallet is counted in dollars, so it gets plain amounts.
  const showGifts = gifts && !isSolanaTip && !isLocked && !directToken;
  const showChips = !isSolanaTip && !isLocked && !showGifts;
  const playsTier = gifts && !isSolanaTip && numericAmount > 0 ? pickedTier(giftSizeInDhb(numericAmount, !!directToken), apple) : null;
  const offerAd = visible && tipContext === 'content' && tokenId > 0 && !commentId && !isLocked && !isSelf && !isSolanaTip && !isBusy && !recipientPrivate;

  // A tip waiting on its receipt reopens on the confirmation, whatever step it was left on.
  const shownStage: TipStage = phase === "pending" ? "confirm" : stage;
  // Every later step keeps the height the options had, so the sheet never changes size under the thumb. Android's
  // keys take their room out of it first, and it grows only by what is missing.
  const steady = firstStage === "pick" && shownStage !== "pick" && pickHeight > 0 && !(keyboardUp && Platform.OS === "ios");
  const afterAmount = () => goStage(canMessage ? "note" : "confirm");
  const pickAmount = (value: number) => {
    haptic.select();
    handlePresetPress(value);
    afterAmount();
  };
  const playsLine = playsTier ? (
    <Text style={styles.playsText} numberOfLines={1}>
      {giftTiers
        ? t("liveGift.plays", "Plays {{tier}} on the stream", { tier: t(`liveGift.tier.${playsTier.key}`, { defaultValue: playsTier.name }) as string })
        : t("tip.sendsGift", "Sends {{tier}}", { tier: t(`liveGift.tier.${playsTier.key}`, { defaultValue: playsTier.name }) as string })}
    </Text>
  ) : null;
  const amountErrors = (
    <>
      {overLimit && (
        <Text style={styles.errorText}>
          {t("tip.max", "Max: {{amount}}", {
            amount: formatCompactNumber(limitTip),
          })}
        </Text>
      )}
      {insufficient && (!useApp || appBalance != null) && (
        <Text style={styles.errorText}>
          {t("tip.notEnough", "You don’t have that much")}
        </Text>
      )}
      {isSelf && (
        <Text style={styles.errorText}>
          {t("tip.cannotTipSelf", "You can't tip yourself")}
        </Text>
      )}
    </>
  );
  // Every gift whole with its cost under it, cheapest first. No name is written: the picture says what it is.
  const giftTiles = (tileWidth: number) => GIFT_LADDER.map((tier) => {
    const isSelected = selectedPreset === tier.min && (tier.key !== "applesauce" || apple);
    const cost = formatCompactNumber(tier.min);
    return (
      <TouchableOpacity
        key={tier.key}
        testID={`gift-tier-${tier.key}`}
        accessibilityRole="button"
        accessibilityLabel={`${t(`liveGift.tier.${tier.key}`, { defaultValue: tier.name }) as string}, ${cost}`}
        accessibilityState={{ selected: isSelected }}
        activeOpacity={0.7}
        onPress={() => { pickAmount(tier.min); setApple(tier.key === "applesauce"); }}
        style={[styles.giftTile, isSelected && styles.giftTileOn]}
      >
        <GiftPicture
          tierKey={tier.key}
          emoji={tier.emoji}
          amount={cost}
          coin={coinImage}
          size={Math.min(tileWidth - 8, shortPhone ? 84 : 120)}
        />
      </TouchableOpacity>
    );
  });
  // The amounts of a tip that is not a live gift, as keys to tap.
  const amountKeys = showChips ? [
    ...quickAmounts.map((preset) => {
      const isSelected = selectedPreset === preset;
      return (
        <TouchableOpacity
          key={preset}
          testID={`tip-amount-${preset}`}
          accessibilityRole="button"
          accessibilityState={{ selected: isSelected }}
          activeOpacity={0.7}
          onPress={() => pickAmount(preset)}
          style={[styles.amountKey, isSelected && styles.amountKeyOn]}
        >
          <Image source={coinImage} style={styles.amountKeyCoin} resizeMode="contain" />
          <Text style={styles.amountKeyText}>{formatCompactNumber(preset)}</Text>
          <Text style={styles.amountKeyUnit} numberOfLines={1}>{unitWord}</Text>
        </TouchableOpacity>
      );
    }),
    <TouchableOpacity
      key="other"
      testID="tip-other-amount"
      accessibilityRole="button"
      activeOpacity={0.7}
      onPress={() => goStage("amount")}
      style={[styles.amountKey, styles.amountKeyOther]}
    >
      <Text style={styles.otherText}>{t("tip.otherAmount", "Other amount")}</Text>
    </TouchableOpacity>,
  ] : [];

  return (
    <Modal
      visible={(visible || (Platform.OS === "android" && !isFullyClosed)) && !yielded}
      transparent
      animationType="none"
      statusBarTranslucent
      // Without it the Modal window stops short of the nav bar and paints
      // that strip light grey under the sheet.
      navigationBarTranslucent
      onRequestClose={isBusy ? undefined : closeSheet}
    >
      <GestureHandlerRootView style={{ flex: 1 }}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={{ flex: 1 }}
        >
          {/* Backdrop */}
          <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
            <SheetBackdrop backdrop={backdrop} />
            <Pressable
              style={{ flex: 1 }}
              onPress={isBusy ? undefined : closeSheet}
            />
          </Animated.View>

          {/* Sheet */}
          <DraggableSheet
            offset={translateY}
            onPullClose={closeSheet}
            enabled={visible && !isBusy}
            headerHeight={24}
            style={[
              styles.sheet,
              { maxHeight: keyboardUp ? Math.max(SHEET_MAX_HEIGHT, screenHeight - insets.top - 8) : SHEET_MAX_HEIGHT, minHeight: steady ? pickHeight + HANDLE_HEIGHT + insets.bottom : undefined, paddingBottom: insets.bottom },
            ]}
          >
            {/* Solid panel — see the note at the top of this file. */}
            <SheetGlassFill backdropBlurred={backdrop.blurred} style={[StyleSheet.absoluteFill, styles.overlay]} />

            {/* Drag handle */}
            <Animated.View style={styles.handleWrap}>
              <View style={styles.handle} />
            </Animated.View>

            {phase !== "sent" ? (
              // Scrolls only where it has to: a small phone with the keyboard up.
              <SheetScrollView
                style={{ flexShrink: 1 }}
                contentContainerStyle={[styles.content, steady ? { flexGrow: 1 } : null]}
                onContentSizeChange={(_width: number, height: number) => {
                  if (shownStage === "pick" && height > 0 && Math.abs(height - pickHeight) > 1) setPickHeight(height);
                }}
                keyboardShouldPersistTaps="handled"
                bounces={false}
              >
                {/* Who the tip goes to, and what there is to send. */}
                <View style={styles.headCol}>
                  <SocialAvatar address={toAddress} uri={recipientAvatar} size={48} name={recipientLabel} />
                  <View style={styles.headNameRow}>
                    <Text style={styles.headTitle} numberOfLines={1}>
                      {t("tip.toCreator", "Tip {{name}}", { name: recipientLabel })}
                    </Text>
                    <AccountBadge lookupId={toAddress} size={16} lineHeight={22} />
                  </View>
                  <Text style={styles.headSub} numberOfLines={1}>{heldLine}</Text>
                </View>
                {useApp && appBalance == null && appQuery.isEnabled && !appQuery.isFetching && appQuery.isError && (
                  <TouchableOpacity accessibilityRole="button" hitSlop={12} onPress={() => void appQuery.refetch()} style={{ alignSelf: "center" }}>
                    <Text style={styles.retryText}>{t("common.retry", "Retry")}</Text>
                  </TouchableOpacity>
                )}

                {recipientPrivate ? (
                  <View style={styles.privateNotice}>
                    <Icon name="EyeOff" size={16} color="#A1A1AA" />
                    <Text style={styles.privateNoticeText}>
                      {t(
                        "tip.privateBalanceNotice",
                        "This account has private balance mode on, so Riftn cannot send tokens or tips to it.",
                      )}
                    </Text>
                  </View>
                ) : null}

                <Animated.View key={shownStage} entering={STEP_IN} style={styles.stage}>
                  {shownStage === "pick" ? (
                    <>
                      {/* Only the options: a live's gifts by their pictures, or the amounts of a tip. */}
                      {recipientPrivate ? null : (
                        <TipPages width={screenWidth - 40} tiles={showGifts ? giftTiles : () => amountKeys} />
                      )}
                      <View style={styles.footRow}>
                        {/* The amounts have a key for it; the gifts are pages of pictures, so it is always in reach here. */}
                        {showGifts && !recipientPrivate ? (
                          <TouchableOpacity
                            testID="tip-other-amount"
                            accessibilityRole="button"
                            onPress={() => goStage("amount")}
                            style={styles.footLink}
                            activeOpacity={0.7}
                          >
                            <Text style={styles.footLinkText}>{t("tip.otherAmount", "Other amount")}</Text>
                          </TouchableOpacity>
                        ) : null}
                        {(useApp || payerUnknown) && !recipientPrivate ? (
                          <TouchableOpacity
                            testID="tip-buy-tokens"
                            accessibilityRole="button"
                            onPress={() => setBuyOpen(true)}
                            style={styles.footLink}
                            activeOpacity={0.7}
                          >
                            <Text style={styles.footLinkText}>{t("liveGift.buyTokens", "Buy tokens")}</Text>
                          </TouchableOpacity>
                        ) : null}
                        {offerAd && user?.walletAddress ? (
                          // Seen from the start, pressed once the account is checked: coming in
                          // late it pushed the gifts up under the thumb.
                          <View collapsable={false} pointerEvents={privacyChecking ? "none" : "auto"}>
                            <CreatorSupportAd key={tokenId} postId={tokenId} wallet={user.walletAddress} quiet />
                          </View>
                        ) : null}
                      </View>
                    </>
                  ) : shownStage === "amount" ? (
                    <>
                      {/* An amount of the sender's own, typed. */}
                      <View style={styles.amountWrap}>
                        <TextInput
                          testID="tip-amount"
                          value={shownAmount}
                          onChangeText={handleInputChange}
                          autoFocus
                          placeholder={isSolanaTip ? "0.0" : "0"}
                          placeholderTextColor="#6F7174"
                          keyboardType={isSolanaTip || directToken ? "decimal-pad" : "number-pad"}
                          maxLength={14}
                          accessibilityLabel={t("tip.enterAmount", "Enter amount")}
                          style={styles.amountInput}
                        />
                        <View style={styles.unitRow}>
                          {!isSolanaTip && (
                            <Image source={coinImage} style={styles.unitCoin} resizeMode="contain" />
                          )}
                          <Text style={styles.unitText}>{unitWord}</Text>
                        </View>
                        {playsLine}
                      </View>
                      {showChips || showGifts ? (
                        <ScrollView
                          horizontal
                          showsHorizontalScrollIndicator={false}
                          keyboardShouldPersistTaps="handled"
                          style={styles.rowBleed}
                          contentContainerStyle={styles.chipRow}
                        >
                          {quickAmounts.map((preset) => {
                            const isSelected = selectedPreset === preset;
                            return (
                              <TouchableOpacity
                                key={preset}
                                accessibilityRole="button"
                                accessibilityState={{ selected: isSelected }}
                                activeOpacity={0.7}
                                onPress={() => handlePresetPress(preset)}
                                style={styles.chip}
                              >
                                <Text style={[styles.chipText, isSelected && styles.chipTextOn]}>
                                  {formatCompactNumber(preset)}
                                </Text>
                                <View style={[styles.chipLine, isSelected && styles.chipLineOn]} />
                              </TouchableOpacity>
                            );
                          })}
                          {maxAmount > 0 ? (
                            <TouchableOpacity
                              accessibilityRole="button"
                              accessibilityState={{ selected: selectedPreset === maxAmount }}
                              activeOpacity={0.7}
                              onPress={() => handlePresetPress(maxAmount)}
                              style={styles.chip}
                            >
                              <Text style={[styles.chipText, selectedPreset === maxAmount && styles.chipTextOn]}>
                                {t("tip.maxChip", "Max")}
                              </Text>
                              <View style={[styles.chipLine, selectedPreset === maxAmount && styles.chipLineOn]} />
                            </TouchableOpacity>
                          ) : null}
                        </ScrollView>
                      ) : null}
                      {amountErrors}
                      <View style={[styles.stageEnd, { opacity: numericAmount > 0 ? 1 : 0.45 }]}>
                        <SendKey>
                          <TouchableOpacity
                            testID="tip-next"
                            onPress={afterAmount}
                            disabled={!(numericAmount > 0)}
                            activeOpacity={0.7}
                            style={styles.sendBtn}
                          >
                            <SendWord>{t("common.next", "Next")}</SendWord>
                          </TouchableOpacity>
                        </SendKey>
                      </View>
                    </>
                  ) : shownStage === "note" ? (
                    <>
                      {/* The pick read back, and room to write a line with it. */}
                      {playsTier ? (
                        <View
                          style={styles.pickedGift}
                          accessible
                          accessibilityLabel={`${t(`liveGift.tier.${playsTier.key}`, { defaultValue: playsTier.name }) as string}, ${numericAmount.toLocaleString()}`}
                        >
                          <GiftPicture
                            tierKey={playsTier.key}
                            emoji={playsTier.emoji}
                            amount={numericAmount.toLocaleString()}
                            coin={coinImage}
                            size={shortPhone ? 72 : 96}
                          />
                        </View>
                      ) : (
                        <View style={styles.pickedRow}>
                          {!isSolanaTip ? <Image source={coinImage} style={styles.unitCoin} resizeMode="contain" /> : null}
                          <Text style={styles.pickedText} numberOfLines={1}>{`${numericAmount.toLocaleString()} ${unitWord}`}</Text>
                        </View>
                      )}
                      <View style={styles.noteBox}>
                        <TextInput
                          testID="tip-message"
                          value={message}
                          onChangeText={setMessage}
                          editable={!isBusy}
                          multiline
                          maxLength={TIP_MESSAGE_MAX_LENGTH + 20}
                          placeholder={t("tip.addNote", "Add a note")}
                          placeholderTextColor="#6F7174"
                          style={styles.noteInput}
                        />
                        <View style={styles.noteFoot}>
                          <TouchableOpacity
                            onPress={() => { haptic.select(); setMessagePrivate((v) => !v); }}
                            style={styles.messageVisibility}
                            activeOpacity={0.7}
                            hitSlop={8}
                            accessibilityRole="switch"
                            accessibilityState={{ checked: messagePrivate }}
                          >
                            <Icon name={messagePrivate ? "Lock" : "Globe"} size={13} color="#F9FBFF" />
                            <Text style={styles.messageVisibilityText} numberOfLines={1}>
                              {messagePrivate
                                ? t("tip.messagePrivate", "Only {{name}}", { name: recipientName || t("tip.theCreator", "the creator") })
                                : t("tip.messagePublic", "Public")}
                            </Text>
                          </TouchableOpacity>
                          {messageText.length >= TIP_MESSAGE_MAX_LENGTH - 40 ? (
                            <Text style={[styles.messageLeft, messageTooLong && { color: "#F87171" }]}>
                              {messageText.length}/{TIP_MESSAGE_MAX_LENGTH}
                            </Text>
                          ) : null}
                        </View>
                        {voiceOffered ? (
                          <TipVoiceNote clip={giftVoice} onClip={setGiftVoice} maxSeconds={TIP_VOICE_SECONDS} disabled={isBusy} onRecording={setVoiceRecording} />
                        ) : null}
                      </View>
                      {voiceClip ? (
                        <Text style={styles.voiceHint} numberOfLines={2}>
                          {t("liveGift.voiceHint", "Everyone watching hears your recording instead of the read-aloud voice.")}
                        </Text>
                      ) : null}
                      <View style={[styles.stageEnd, { opacity: messageTooLong || voiceRecording ? 0.45 : 1 }]}>
                        <SendKey>
                          <TouchableOpacity
                            testID="tip-next"
                            onPress={() => goStage("confirm")}
                            disabled={messageTooLong || voiceRecording}
                            activeOpacity={0.7}
                            style={styles.sendBtn}
                          >
                            <SendWord>
                              {messageText.trim() || voiceClip ? t("common.next", "Next") : t("tip.skipNote", "Skip")}
                            </SendWord>
                          </TouchableOpacity>
                        </SendKey>
                      </View>
                    </>
                  ) : (
                    <>
                      {/* What is about to be sent, the one button that sends it, and the other coins. */}
                      <View style={styles.confirmBody}>
                        {isLocked ? (
                          <Text style={styles.headSub}>{t("tip.amountRequested", "Amount requested")}</Text>
                        ) : null}
                        {playsTier ? (
                          <GiftPicture
                            large
                            tierKey={playsTier.key}
                            emoji={playsTier.emoji}
                            amount={shownAmount || "0"}
                            amountTestID="tip-confirm-amount"
                            coin={coinImage}
                            size={shortPhone ? 112 : 160}
                          />
                        ) : (
                          <>
                            <Text testID="tip-confirm-amount" style={styles.confirmAmount} numberOfLines={1} adjustsFontSizeToFit>
                              {shownAmount || "0"}
                            </Text>
                            <View style={styles.unitRow}>
                              {!isSolanaTip && (
                                <Image source={coinImage} style={styles.unitCoin} resizeMode="contain" />
                              )}
                              <Text style={styles.unitText}>{unitWord}</Text>
                            </View>
                          </>
                        )}
                        {playsLine}
                        {voiceClip ? (
                          <TouchableOpacity
                            testID="tip-voice-shown"
                            accessibilityRole="button"
                            onPress={isBusy ? undefined : backStage}
                            activeOpacity={0.7}
                            style={styles.noteShown}
                          >
                            <Icon name="Mic" size={14} color="#F9FBFF" />
                            <Text style={styles.noteShownText} numberOfLines={1}>{t("liveGift.voiceNote", "Your voice")}</Text>
                            <Text style={styles.noteShownEdit}>{t("common.edit", "Edit")}</Text>
                          </TouchableOpacity>
                        ) : null}
                        {canMessage && messageText.trim() ? (
                          <TouchableOpacity
                            testID="tip-note-shown"
                            accessibilityRole="button"
                            onPress={isBusy ? undefined : backStage}
                            activeOpacity={0.7}
                            style={styles.noteShown}
                          >
                            <Text style={styles.noteShownText} numberOfLines={2}>{messageText.trim()}</Text>
                            <Text style={styles.noteShownEdit}>{t("common.edit", "Edit")}</Text>
                          </TouchableOpacity>
                        ) : null}
                      </View>
                      {amountErrors}
                      {tipError && <Text style={styles.errorText}>{tipError}</Text>}

                      {/* The one button: it says what is about to be sent. */}
                      <View style={[styles.payWrap, { opacity: disableSend && phase === "idle" ? 0.45 : 1 }]}>
                        <SendKey>
                          <TouchableOpacity
                            testID="tip-send"
                            onPress={handleSend}
                            disabled={disableSend && phase === "idle"}
                            activeOpacity={0.7}
                            style={styles.sendBtn}
                          >
                            {isBusy ? (
                              <ButtonLoader size={16} color={sendInk} />
                            ) : phase === "error" ? (
                              <Icon name="CircleAlert" size={16} color={sendInk} />
                            ) : null}
                            <SendWord>
                              {phase === "funding"
                                ? fundingLabel || t("tip.payQuoting", "Getting the best price…")
                                : phase === "approving"
                                ? t("tip.approving", "Approving…")
                                : phase === "sending"
                                  ? t("tip.sending", "Sending…")
                                  : phase === "pending"
                                    ? t('toasts.confirming_transaction')
                                  : phase === "error"
                                    ? t("common.retry", "Retry")
                                    : numericAmount > 0
                                      ? t("tip.payAmount", "Send {{amount}} {{unit}}", { amount: numericAmount.toLocaleString(), unit: unitWord })
                                      : t("tip.send", "Send")}
                            </SendWord>
                          </TouchableOpacity>
                        </SendKey>
                      </View>

                      {/* The other coins, quiet under the button. Their room is kept so the button does not move when they arrive. */}
                      <View style={styles.payWithRoom}>
                        {canPayWithOther ? (
                          <TipPayWith
                            visible={visible}
                            amountDhb={directToken ? 0 : numericAmount}
                            walletAddress={account || undefined}
                            value={payWith}
                            onChange={changePayWith}
                            direct
                            quiet
                            tokenBalance={appTokensOn || payerUnknown ? appBalance : undefined}
                            directChainId={chainId}
                            recipientName={recipientName}
                          />
                        ) : null}
                      </View>
                    </>
                  )}
                </Animated.View>
              </SheetScrollView>
            ) : (
              /* Sent: the person it went to, with a tick. */
              <View style={styles.successWrap}>
                <Animated.View
                  entering={ZoomIn.duration(280).easing(Easing.out(Easing.cubic))}
                  style={styles.sentFace}
                >
                  <SocialAvatar address={toAddress} uri={recipientAvatar} size={72} name={recipientLabel} />
                  <View style={styles.sentTick}>
                    <Icon name="Check" size={14} color="#FFFFFF" />
                  </View>
                </Animated.View>

                <Animated.Text
                  entering={FadeInDown.delay(200).duration(350)}
                  style={styles.successAmount}
                >
                  {`${lastAmount?.toLocaleString()} ${unitWord}`}
                </Animated.Text>
                <Animated.Text
                  entering={FadeIn.delay(300).duration(300)}
                  style={styles.successSub}
                >
                  {t("tip.sentTo", "Sent to {{name}}", { name: recipientLabel })}
                </Animated.Text>

                <Animated.View
                  entering={FadeInUp.delay(400).duration(350)}
                  style={[styles.buttonRow, { alignSelf: "stretch" }]}
                >
                  <TouchableOpacity
                    onPress={() => {
                      stageTrail.current = [];
                      setStage(firstStage);
                      setPhase("idle");
                      setApple(false);
                      setAmount(lastAmount ? String(lastAmount) : "");
                      setSelectedPreset(
                        lastAmount && quickAmounts.includes(lastAmount)
                          ? lastAmount
                          : null,
                      );
                    }}
                    style={[styles.closeBtn, { flex: 1 }]}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.closeBtnText} numberOfLines={1}>
                      {t("tip.again", "Send again")}
                    </Text>
                  </TouchableOpacity>
                  <SendKey style={{ flex: 1 }}>
                    <TouchableOpacity onPress={closeSheet} style={styles.sendBtn} activeOpacity={0.7}>
                      <SendWord>{t("common.done", "Done")}</SendWord>
                    </TouchableOpacity>
                  </SendKey>
                </Animated.View>
              </View>
            )}

            {/* The sheet's own corners: the way out on the right, the step before on the left. */}
            {phase !== "sent" ? (
              <>
                {shownStage !== firstStage && phase !== "pending" ? (
                  <TouchableOpacity
                    testID="tip-back"
                    onPress={isBusy ? undefined : backStage}
                    disabled={isBusy}
                    accessibilityRole="button"
                    accessibilityLabel={t("common.goBack", "Go back")}
                    style={[styles.corner, { left: 6 }, isBusy && { opacity: 0.5 }]}
                  >
                    <Icon name="ArrowLeft" size={20} color="#F9FBFF" />
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  testID="tip-close"
                  onPress={isBusy ? undefined : closeSheet}
                  disabled={isBusy}
                  accessibilityRole="button"
                  accessibilityLabel={t("common.close", "Close")}
                  style={[styles.corner, { right: 6 }, isBusy && { opacity: 0.5 }]}
                >
                  <Icon name="X" size={20} color="#F9FBFF" />
                </TouchableOpacity>
              </>
            ) : null}
            <KeyboardSpace />
          </DraggableSheet>
        </KeyboardAvoidingView>
        {/* Tokens are bought over the tip and it is still there after: the sender picks up where they were. */}
        {useApp ? (
          <BuyDhbSheet visible={visible && buyOpen} onClose={() => setBuyOpen(false)} onDelivered={() => { void appQuery.refetch(); }} />
        ) : null}
      </GestureHandlerRootView>
    </Modal>
  );
};

// ── Styles ───────────────────────────────────────────────────────────────────
const styles = StyleSheet.create({
  sheet: {
    // A flex-end child can be lifted by KeyboardAvoidingView. Absolute-bottom
    // positioning leaves the amount input behind the keyboard on Android.
    marginTop: "auto",
    width: "100%",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: "hidden",
  },
  overlay: {
    backgroundColor: SHEET_GLASS_FILL,
    borderTopWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
  },
  handleWrap: {
    alignItems: "center",
    paddingVertical: 10,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: "rgba(255,255,255,0.2)",
  },
  content: {
    paddingHorizontal: 20,
    paddingBottom: 12,
  },
  privateNotice: { flexDirection: "row", alignItems: "flex-start", marginTop: 12 },
  privateNoticeText: {
    flex: 1,
    marginLeft: 8,
    color: "#D4D4D8",
    fontSize: 12,
    lineHeight: 17,
  },
  messageVisibility: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    maxWidth: 140,
    paddingVertical: 6,
  },
  messageVisibilityText: {
    color: "#F9FBFF",
    fontSize: 12,
  },
  errorText: {
    color: "#F4F4F5",
    fontSize: 12,
    marginBottom: 4,
  },
  buttonRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 16,
  },
  closeBtn: {
    flex: 0.7,
    height: 46,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  closeBtnText: {
    color: "#F9FBFF",
    fontSize: 14,
    fontWeight: "600",
  },
  sendBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 46,
    backgroundColor: "transparent",
  },
  sendBtnText: {
    color: "#F9FBFF",
    fontSize: 14,
    fontWeight: "600",
  },
  sendGradient: {
    borderRadius: 12,
    overflow: "hidden",
  },
  successWrap: {
    alignItems: "center",
    paddingHorizontal: 20,
    paddingBottom: 16,
    gap: 8,
    paddingTop: 16,
  },
  successAmount: {
    color: "#F9FBFF",
    fontSize: 24,
    fontWeight: "700",
  },
  successSub: {
    color: "#A6A9AC",
    fontSize: 13,
    marginBottom: 8,
  },
  // Their picture, then their name and badge under it, in the middle like everything below.
  headCol: {
    alignItems: "center",
    paddingHorizontal: 36,
    marginBottom: 12,
  },
  headNameRow: {
    flexDirection: "row",
    alignItems: "center",
    maxWidth: "100%",
    marginTop: 8,
  },
  headTitle: {
    color: "#F9FBFF",
    fontSize: 16,
    lineHeight: 22,
    fontWeight: "700",
    flexShrink: 1,
  },
  // The same distance from the top as from its side, on the sheet itself.
  corner: {
    position: "absolute",
    top: 6,
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  stage: {
    flexGrow: 1,
  },
  // The button a step ends on sits at the foot of the sheet, where the pay button is on the last one.
  stageEnd: {
    marginTop: "auto",
    paddingTop: 12,
  },
  footRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
    marginTop: "auto",
  },
  footLink: {
    height: 44,
    paddingHorizontal: 12,
    justifyContent: "center",
  },
  footLinkText: {
    color: "#A6A9AC",
    fontSize: 13,
    fontWeight: "600",
  },
  giftTile: {
    alignItems: "center",
    paddingTop: 4,
    paddingBottom: 6,
    borderRadius: 12,
  },
  giftTileOn: {
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  pickedGift: {
    alignItems: "center",
    marginBottom: 12,
  },
  amountKey: {
    height: 88,
    borderRadius: 12,
    alignItems: "flex-start",
    paddingLeft: 12,
    paddingTop: 10,
    overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
  },
  amountKeyOn: {
    backgroundColor: "rgba(255,255,255,0.14)",
    borderColor: "rgba(255,255,255,0.6)",
  },
  amountKeyOther: {
    backgroundColor: "transparent",
    alignItems: "center",
    justifyContent: "center",
    paddingLeft: 8,
    paddingRight: 8,
    paddingTop: 0,
  },
  // The coin being sent, in the key's corner and cut by it.
  amountKeyCoin: {
    position: "absolute",
    right: -16,
    bottom: -16,
    width: 56,
    height: 56,
  },
  amountKeyText: {
    color: "#F9FBFF",
    fontSize: 22,
    lineHeight: 28,
    fontWeight: "700",
  },
  amountKeyUnit: {
    color: "#A6A9AC",
    fontSize: 11,
    lineHeight: 16,
    maxWidth: 64,
  },
  otherText: {
    color: "#D4D4D8",
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "600",
    textAlign: "center",
  },
  pickedRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginBottom: 12,
  },
  pickedText: {
    color: "#D4D4D8",
    fontSize: 13,
    lineHeight: 20,
    flexShrink: 1,
  },
  noteBox: {
    flexGrow: 1,
    minHeight: 120,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "rgba(255,255,255,0.05)",
  },
  noteInput: {
    flexGrow: 1,
    minHeight: 66,
    color: "#F9FBFF",
    fontSize: 16,
    lineHeight: 22,
    padding: 0,
    textAlignVertical: "top",
  },
  voiceHint: {
    marginTop: 8,
    color: "rgba(249,251,255,0.7)",
    fontSize: 12,
    lineHeight: 16,
    textAlign: "center",
  },
  noteFoot: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    minHeight: 32,
  },
  confirmBody: {
    flexGrow: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  },
  confirmAmount: {
    alignSelf: "stretch",
    textAlign: "center",
    color: "#F9FBFF",
    fontSize: 40,
    lineHeight: 46,
    fontWeight: "700",
  },
  noteShown: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    maxWidth: "100%",
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    backgroundColor: "rgba(255,255,255,0.05)",
  },
  noteShownText: {
    color: "#F9FBFF",
    fontSize: 13,
    lineHeight: 18,
    flexShrink: 1,
  },
  noteShownEdit: {
    color: "#A6A9AC",
    fontSize: 12,
    fontWeight: "600",
  },
  payWithRoom: {
    minHeight: 40,
    justifyContent: "center",
  },
  headSub: {
    color: "#A6A9AC",
    fontSize: 12,
  },
  retryText: {
    color: "#F9FBFF",
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 8,
  },
  amountWrap: {
    alignItems: "center",
    paddingTop: 8,
    paddingBottom: 16,
    gap: 4,
  },
  amountInput: {
    alignSelf: "stretch",
    textAlign: "center",
    color: "#F9FBFF",
    fontSize: 44,
    fontWeight: "700",
    lineHeight: 52,
    height: 56,
    padding: 0,
  },
  unitRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  unitCoin: {
    width: 14,
    height: 14,
  },
  unitText: {
    color: "#F9FBFF",
    fontSize: 13,
    fontWeight: "600",
  },
  playsText: {
    color: "#A6A9AC",
    fontSize: 12,
  },
  // The amounts under the typed one run to the sheet's edges.
  rowBleed: {
    marginHorizontal: -20,
    flexGrow: 0,
    marginBottom: 12,
  },
  chipRow: {
    paddingHorizontal: 20,
    gap: 4,
  },
  chip: {
    minWidth: 44,
    height: 44,
    paddingHorizontal: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  chipText: {
    color: "#A6A9AC",
    fontSize: 14,
    fontWeight: "600",
  },
  chipTextOn: {
    color: "#F9FBFF",
  },
  chipLine: {
    position: "absolute",
    left: 10,
    right: 10,
    bottom: 6,
    height: 2,
    borderRadius: 1,
    backgroundColor: "transparent",
  },
  chipLineOn: {
    backgroundColor: "#F9FBFF",
  },
  messageLeft: {
    color: "#A6A9AC",
    fontSize: 12,
    textAlign: "right",
    marginTop: 4,
  },
  payWrap: {
    marginTop: 12,
  },
  sentFace: {
    width: 72,
    height: 72,
    marginBottom: 16,
  },
  sentTick: {
    position: "absolute",
    right: -4,
    bottom: -4,
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#16A34A",
  },
});

const tipGate = (p: GlassTipSheetProps) => ({ visible: p.visible, onClose: p.onClose, path: p.requestId ? `/build?feature=${p.requestId}` : p.requestCommentId ? "/build" : p.chatMessageId ? "/chat" : p.tokenId != null ? `/app/post/${p.tokenId}` : "/app" });
// Tips are paid from the Tokens balance, so they open wherever Tokens can be
// spent (on iOS once Tokens are sold through Apple).
const StandardTipSheet = tokenSheet(memo(GlassTipSheetComponent), tipGate);

export default function GlassTipSheet(props: GlassTipSheetProps) {
  // Held back until it is first opened. Post detail, Shorts and the profile
  // sheet keep one mounted closed, where it still built the token and tip
  // contracts (signer checks and two ABI parses) while that page was opening,
  // and ran all its hooks on every render of the page.
  const opened = useOpenedOnce(props.visible);
  if (!opened) return null;
  if (!RIFT_TIP_PURCHASES_AVAILABLE) return <StandardTipSheet {...props} />;
  return <RiftTipCreditSheet
    visible={props.visible}
    onClose={props.onClose}
    target={{
      to: props.toAddress,
      // A comment is named by its post too: the server finds it by both.
      tokenId: props.tipContext === "user" && props.commentId === undefined ? undefined : props.tokenId,
      commentId: props.commentId === undefined ? undefined : String(props.commentId),
      requestId: props.requestId,
      requestCommentId: props.requestCommentId,
      chatMessageId: props.chatMessageId,
      name: props.recipientName,
    }}
    onSent={props.commentId === undefined ? (tokens) => props.onSuccess?.(tokens) : undefined}
  />;
}
