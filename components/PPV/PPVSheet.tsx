import { TokenText, TokenWord } from "../common/TokenAmount";
import { ppvTokenLabel, tokenSlot } from '../../libs/token-label';
import { useTranslation as _useCopy } from 'react-i18next';
import { useSheetClosed } from '../../hooks/useSheetClosed';
import React, {
  memo,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Modal,
  Pressable,
  useWindowDimensions,
  StyleSheet,
  Platform,
  ActivityIndicator,
  KeyboardAvoidingView,
} from "react-native";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  withSpring,
  runOnJS,
  Easing,
  FadeInDown,
  ZoomIn,
} from "react-native-reanimated";
import DraggableSheet from "../ui/DraggableSheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { useUser, useAuthActions } from "../../context/AuthContext";
import { supportedTokens } from "../../config/constants";
import {
  useWeb3Provider,
  useERC20Contract,
  useStreamControllerContract,
} from "../../hooks/use-web3";
import * as ethersImport from "ethers";
import { applyGasMargin, parseTxError } from "../../libs/web3.util";
import { writeContractAA } from "../../libs/aa.write";
import {
  confirmPPVPurchase,
} from "../../services/payment.service";
import { sendSolanaPayment } from "../../services/solana-payment.service";
import { isSolanaChain } from "../../config/solana.constants";
import { formatCompactNumber } from "../../libs";
import PPVTopUpStep, { type PPVShortfall } from "./PPVTopUpStep";
import { useYieldToWalletUnlock } from "../../hooks/useYieldToWalletUnlock";
import { SHEET_GLASS_FILL } from "../../theme/sheetGlass";
import { SheetGlassFill } from "../ui/SheetGlass";
import SheetBackdrop, { useSheetBackdrop } from "../ui/SheetBackdrop";
import { storefrontSheet } from "../common/StorefrontGate";
import { DIGITAL_PURCHASES_ENABLED, TOKEN_SPENDING_ENABLED } from "../../config/storefront";
import { useQueryClient } from "@tanstack/react-query";
import { APP_TOKENS_QUERY_KEY, useAppTokensEnabled } from "../../hooks/useAppTokens";
import { getMyAppTokens, payPpvWithAppTokens } from "../../services/app-tokens.service";
import { isDhbSymbol } from "../../libs/dhb-symbols";
import { errorLine } from "../../libs/friendly-error";

const PPV_CHAIN_NAMES: Record<number, string> = { 8453: "Base", 56: "BNB Chain" };

export interface PPVSheetProps {
  visible: boolean;
  onClose: () => void;
  tokenId: number | string;
  toAddress: string;
  amount: number | string;
  tokenSymbol: string;
  contentType?: "video" | "image";
  /** Post's PPV payment chain — when Solana (101/103), pay in SOL/SPL (#41). */
  paymentChainId?: number;
  onSuccess?: () => void;
}

const PPVSheetComponent: React.FC<PPVSheetProps> = ({
  visible,
  onClose,
  tokenId,
  toAddress,
  amount,
  tokenSymbol,
  contentType = "video",
  paymentChainId,
  onSuccess,
}) => {
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  const yielded = useYieldToWalletUnlock(visible);
  const insets = useSafeAreaInsets();
  const { height: screenHeight } = useWindowDimensions();
  const SHEET_MAX_HEIGHT = screenHeight * 0.52;
  // The top-up step carries more rows than the price view, and on a small phone
  // 52% of the screen clips its last button. It gets its own ceiling; the hide
  // offset covers the taller of the two so the sheet always animates fully off.
  const SHEET_TOPUP_MAX_HEIGHT = screenHeight * 0.72;
  const SHEET_HIDE_OFFSET = screenHeight * 0.75;
  const user = useUser();
  const { requireAuth, patchUser } = useAuthActions();
  const { provider, account, chainId } = useWeb3Provider();

  const translateY = useSharedValue(SHEET_HIDE_OFFSET);
  const backdropOpacity = useSharedValue(0);
  const backdrop = useSheetBackdrop();
  const [isFullyClosed, setIsFullyClosed] = useSheetClosed(visible);

  const [phase, setPhase] = useState<
    "idle" | "approving" | "sending" | "sent" | "error"
  >("idle");
  const [ppvError, setPpvError] = useState<string | null>(null);
  // Not enough DHB is a step, not an error: the sheet turns into a top-up.
  const [shortfall, setShortfall] = useState<PPVShortfall | null>(null);


  const isSolanaPpv = isSolanaChain(paymentChainId);
  // RIFT-priced posts are paid from the in-app balance: nothing goes on chain.
  const appTokensOn = useAppTokensEnabled();
  const payFromApp = appTokensOn && !isSolanaPpv && (!tokenSymbol || isDhbSymbol(tokenSymbol));
  const queryClient = useQueryClient();
  const numericAmount = Number(amount) || 0;
  const userTokenBal = (user?.tokenBalances?.[tokenSymbol] ?? 0) as number;
  // Solana balance is enforced on-chain by the transfer itself; the app
  // balance by the server.
  const insufficient = !isSolanaPpv && !payFromApp && numericAmount > userTokenBal;
  // ETH → DHB auto-swap available only for tokens PPV on Base (#44)
  const canAutoSwap = tokenSymbol === "DHB" && chainId === 8453;
  const isSelf =
    !!user?.walletAddress &&
    user.walletAddress?.toLowerCase() === toAddress?.toLowerCase();
  const isBusy = phase === "approving" || phase === "sending";

  const tokenMeta = useMemo(() => {
    if (!chainId) return undefined;
    return supportedTokens.find(
      (t) => t.chainId === chainId && t.symbol === tokenSymbol,
    );
  }, [chainId, tokenSymbol]);
  const tokenAddress = tokenMeta?.address;
  const tokenDecimals = tokenMeta?.decimals || 18;
  const controllerAddress = chainId
    ? (require("../../config/web3.constants") as any)
        .STREAM_CONTROLLER_CONTRACT_ADDRESSES?.[chainId] || undefined
    : undefined;
  const tokenContract = useERC20Contract(tokenAddress);
  const controllerContract = useStreamControllerContract();


  useEffect(() => {
    if (visible) {
      setIsFullyClosed(false);
      setPhase("idle");
      setPpvError(null);
      setShortfall(null);
      translateY.value = withTiming(0, {
        duration: 300,
        easing: Easing.out(Easing.cubic),
      });
      backdropOpacity.value = withTiming(1, { duration: 250 });
    } else if (translateY.value >= SHEET_HIDE_OFFSET - 1) {
      // Its own swipe or close button already slid it off: drop the window now.
      backdropOpacity.value = 0;
      setIsFullyClosed(true);
    } else {
      // Closed from outside (a pick, a send): slide it away before the window goes.
      translateY.value = withTiming(
        SHEET_HIDE_OFFSET,
        { duration: 220, easing: Easing.in(Easing.cubic) },
        () => runOnJS(setIsFullyClosed)(true),
      );
      backdropOpacity.value = withTiming(0, { duration: 180 });
    }
  }, [visible]);

  const closeSheet = useCallback(() => {
    if (isBusy) return;
    translateY.value = withTiming(
      SHEET_HIDE_OFFSET,
      { duration: 220, easing: Easing.in(Easing.cubic) },
      () => runOnJS(onClose)(),
    );
    backdropOpacity.value = withTiming(0, { duration: 180 });
  }, [onClose, isBusy, SHEET_HIDE_OFFSET]);


  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  const handleUnlock = useCallback(() => {
    requireAuth(async () => {
      // "error" has to be allowed through, not just "idle". Every failure path
      // sets phase to "error", the button relabels itself to Retry, and isBusy
      // covers only the in-flight states — so the button stayed enabled while
      // this guard rejected every press. Nothing else returns phase to "idle"
      // except reopening the sheet, so Retry was dead until you closed it.
      // The two lines below already clear the previous error and shortfall.
      if (isBusy || (phase !== "idle" && phase !== "error")) return;
      setPpvError(null);
      // A retry after a top-up starts clean: the balance has moved, so the
      // last attempt's gap says nothing about this one.
      setShortfall(null);

      if (payFromApp) {
        if (isSelf) { setPpvError(t("ppv.cantPaySelf")); return; }
        setPhase("sending");
        try {
          const res = await payPpvWithAppTokens(tokenId);
          const address = (user?.walletAddress || (user as any)?.address)?.toLowerCase() ?? null;
          queryClient.setQueryData([APP_TOKENS_QUERY_KEY, address], (old: any) => (old ? { ...old, balance: res.balance } : old));
          void queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] });
          setPhase("sent");
          const idStr = String(tokenId);
          await patchUser((prev) => ({
            unlocked: Array.from(new Set([...(prev.unlocked || []), idStr])),
          } as any));
        } catch (e: any) {
          const code = e?.code;
          // Short of Tokens is a step, not an error: show the gap and sell the rest here.
          const held = code === "INSUFFICIENT" ? await getMyAppTokens().then((mine) => Number(mine.balance)).catch(() => null) : null;
          if (held !== null && held < numericAmount) {
            setPhase("idle");
            setShortfall({
              symbol: tokenSymbol, needDhb: numericAmount - held, balanceDhb: held, priceDhb: numericAmount,
              canTopUpInApp: false, inTokens: true,
            });
            return;
          }
          setPhase("error");
          setPpvError(
            code === "INSUFFICIENT" ? t("appTokens.errorInsufficient")
              : code === "RATE_LIMIT" ? t("appTokens.errorRateLimit")
              : t("appTokens.errorGeneric"),
          );
        }
        return;
      }

      // Solana PPV (#41): pay the creator in SOL/SPL via the backend-built tx.
      if (isSolanaPpv) {
        setPhase("sending");
        try {
          await sendSolanaPayment({ tokenId, kind: "ppv", chainId: paymentChainId });
          setPhase("sent");
          const idStr = String(tokenId);
          await patchUser((prev) => ({
            unlocked: Array.from(new Set([...(prev.unlocked || []), idStr])),
          } as any));
        } catch (e) {
          setPhase("error");
          setPpvError(errorLine(e, t("ppv.solanaFailed")));
        }
        return;
      }

      if (
        !provider || !account || !chainId ||
        !tokenContract || !controllerContract ||
        !tokenMeta || !tokenAddress || !controllerAddress
      ) {
        setPpvError(t("ppv.missingWeb3"));
        return;
      }
      // USDC/USDT posts are paid on the post's own chain: the same token on
      // another chain pays the creator but never unlocks the post.
      if (tokenSymbol !== "DHB" && paymentChainId && chainId !== paymentChainId) {
        setPpvError(t("ppv.switchTo", { chain: PPV_CHAIN_NAMES[paymentChainId] || `chain ${paymentChainId}` }));
        return;
      }
      if (isSelf) { setPpvError(t("ppv.cantPaySelf")); return; }

      try {
        const ethers = (ethersImport as any).ethers || ethersImport;
        const amountBN = ethers.utils.parseUnits(String(numericAmount), tokenDecimals);


        // The allowance does not depend on the balance, so both reads go out
        // together and the approve/send step starts one round trip sooner. The
        // balance is still judged first; an allowance error surfaces where it
        // always did.
        const allowanceRequest: Promise<any> = Promise.resolve().then(() => tokenContract.allowance(account, controllerAddress));
        allowanceRequest.catch(() => undefined);

        // Short of DHB: hand the gap to the top-up step.
        const dhbBalance = await tokenContract.balanceOf(account);
        if (ethers.BigNumber.from(dhbBalance).lt(amountBN)) {
          const heldHuman = Number(ethers.utils.formatUnits(dhbBalance, tokenDecimals));
          // USDC/USDT have no top-up step (it buys DHB); the viewer brings them.
          if (tokenSymbol !== "DHB") {
            setPhase("idle");
            setPpvError(t("ppv.notEnoughToken", { amount: numericAmount, symbol: ppvTokenLabel(tokenSymbol), held: heldHuman }));
            return;
          }

          // Every branch from here down that cannot pay hands the gap to the
          // top-up step instead of dead-ending on a red line. `canTopUpInApp`
          // separates "you can fix this in one tap" from "you have to bring
          // tokens with you". Phase goes back to idle so the resumed unlock
          // isn't turned away by the busy guard.
          const raiseShortfall = (canTopUpInApp: boolean) => {
            setPhase("idle");
            setPpvError(null);
            setShortfall({
              symbol: tokenSymbol,
              // Round up, and never to nothing: the exact fractional gap can
              // still leave the wallet a wei short of the price.
              needDhb: Math.max(1, Math.ceil(numericAmount - heldHuman)),
              balanceDhb: heldHuman,
              priceDhb: numericAmount,
              canTopUpInApp,
            });
          };

          // The top-up step funds the gap from any token, Riftn Pay first and
          // Uniswap only as its fallback. A silent ETH swap here would skip
          // Riftn Pay entirely, so every Base shortfall goes to the step.
          raiseShortfall(canAutoSwap);
          return;
        }

        setPhase("approving");
        const curr = await allowanceRequest;
        if (ethers.BigNumber.from(curr).lt(amountBN)) {
          try {
            // The balance read a moment ago, not a second trip for it.
            const bal = ethers.BigNumber.from(dhbBalance);
            const approveAmt = bal.gte(amountBN) ? bal : amountBN;
            await writeContractAA(tokenContract, "approve", [controllerAddress, approveAmt], { context: "approve" });
          } catch (e) {
            setPhase("error");
            setPpvError(parseTxError(e, "approve"));
            return;
          }
        }

        setPhase("sending");
        try {
          const tx = await writeContractAA(
            controllerContract, "sendFundsForPPV",
            [tokenId, amountBN, toAddress, tokenAddress],
            { context: "send" },
          );
          setPhase("sent");
          const idStr = String(tokenId);
          if (tx?.hash) {
            confirmPPVPurchase({ tokenId, txHash: tx.hash, chainId }).catch((err) => {
              console.warn("[PPV] Backend confirm fallback to webhook:", err);
            });
          }
          await patchUser((prev) => ({
            unlocked: Array.from(new Set([...(prev.unlocked || []), idStr])),
            tokenBalances: {
              ...(prev.tokenBalances || {}),
              [tokenSymbol]: Math.max(0, Number((prev.tokenBalances || {})[tokenSymbol] || 0) - numericAmount),
            },
          } as any));
        } catch (e) {
          setPhase("error");
          setPpvError(parseTxError(e, "send"));
        }
      } catch (e) {
        setPhase("error");
        setPpvError(parseTxError(e, "send"));
      }
    });
  }, [
    requireAuth, isBusy, phase, provider, account, chainId,
    tokenContract, controllerContract, canAutoSwap,
    tokenMeta, tokenAddress,
    controllerAddress, isSelf, numericAmount, tokenDecimals,
    tokenId, toAddress, patchUser, tokenSymbol,
    isSolanaPpv, paymentChainId, payFromApp, queryClient, user, t,
  ]);

  const handleSuccessContinue = useCallback(() => {
    translateY.value = withTiming(
      SHEET_HIDE_OFFSET,
      { duration: 220, easing: Easing.in(Easing.cubic) },
      () => {
        runOnJS(onClose)();
        if (onSuccess) runOnJS(onSuccess)();
      },
    );
    backdropOpacity.value = withTiming(0, { duration: 180 });
  }, [onClose, onSuccess, SHEET_HIDE_OFFSET]);

  // A short tick, then the sheet closes itself and the post plays its reveal.
  useEffect(() => {
    if (phase !== "sent") return;
    const id = setTimeout(handleSuccessContinue, 900);
    return () => clearTimeout(id);
  }, [phase, handleSuccessContinue]);

  if (!visible && isFullyClosed) return null;

  return (
    <Modal
      visible={(visible || (Platform.OS === "android" && !isFullyClosed)) && !yielded}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={isBusy ? undefined : closeSheet}
    >
      <GestureHandlerRootView style={{ flex: 1 }}>
        {/* Keep the sheet in normal flex layout so keyboard avoidance can move
            it. Padding cannot reposition an absolute-bottom child on Android. */}
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={{ flex: 1 }}
        >
        <Animated.View style={[StyleSheet.absoluteFill, backdropStyle]}>
          <SheetBackdrop backdrop={backdrop} />
          <Pressable style={{ flex: 1 }} onPress={isBusy ? undefined : closeSheet} />
        </Animated.View>

        <DraggableSheet
          offset={translateY}
          onPullClose={closeSheet}
          enabled={visible && !isBusy}
          dragArea="header"
          style={[styles.sheet, { maxHeight: shortfall ? SHEET_TOPUP_MAX_HEIGHT : SHEET_MAX_HEIGHT, paddingBottom: insets.bottom }]}
        >
          {/* Solid, not glass: expo-blur does not blur on Android, so a tint
              here let the sheet read through whatever it opened over. */}
          <SheetGlassFill backdropBlurred={backdrop.blurred} style={[StyleSheet.absoluteFill, styles.overlay]} />

          <Animated.View style={styles.handleWrap}>
            <View style={styles.handle} />
          </Animated.View>

          {phase !== "sent" && shortfall ? (
            <View style={styles.content}>
              <View style={styles.headerRow}>
                <Icon name="Ticket" size={18} color="#F9FBFF" />
                <Text style={styles.headerTitle}>{t("ppv.topUpToUnlock")}</Text>
              </View>
              <PPVTopUpStep
                shortfall={shortfall}
                account={account}
                // Funded, so send the unlock immediately — handleUnlock clears
                // the shortfall itself and the sheet returns to paying.
                onFunded={handleUnlock}
                onCancel={() => setShortfall(null)}
                onClose={closeSheet}
              />
            </View>
          ) : phase !== "sent" ? (
            <View style={styles.content}>
              <View style={styles.headerRow}>
                <Icon name="Ticket" size={18} color="#F9FBFF" />
                <Text style={styles.headerTitle}>{t("ppv.title")}</Text>
              </View>

              <View style={styles.priceRow}>
                <Text style={styles.priceLabel}>{t("ppv.unlockPrice")}</Text>
                <Text style={styles.priceValue}>
                  {formatCompactNumber(numericAmount)} <TokenWord symbol={tokenSymbol} />
                </Text>
              </View>


              {/* Looking short is no longer a reason to block the button: the
                  balance here is the cached one, and the real check happens
                  on-chain and offers a top-up when it comes back short. */}
              {insufficient && phase === "idle" && tokenSymbol === "DHB" && (
                <Text style={styles.hintText}>{_copy("copy.fefe0a37bf94", { defaultValue: "Low on " })}{ppvTokenLabel(tokenSymbol)}{_copy("copy.1ee7202b84ad", { defaultValue: "? We'll top you up before unlocking." })}</Text>
              )}
              {isSelf && (
                <Text style={styles.errorText}>{t("ppv.cantPaySelf")}</Text>
              )}
              {ppvError && <Text style={styles.errorText}>{ppvError}</Text>}

              {phase === "approving" && (
                <View style={styles.statusRow}>
                  <ActivityIndicator size="small" color="#A6A9AC" />
                  <Text style={styles.statusText}>{_copy("copy.39f4e6134a22", { defaultValue: "Approving " })}{ppvTokenLabel(tokenSymbol)}…</Text>
                </View>
              )}
              {phase === "sending" && (
                <View style={styles.statusRow}>
                  <ActivityIndicator size="small" color="#A6A9AC" />
                  <Text style={styles.statusText}>{t("ppv.processing")}</Text>
                </View>
              )}

              <View style={styles.buttonRow}>
                <TouchableOpacity
                  onPress={isBusy ? undefined : closeSheet}
                  disabled={isBusy}
                  style={[styles.closeBtn, isBusy && { opacity: 0.5 }]}
                  activeOpacity={0.7}
                >
                  <Text style={styles.closeBtnText}>{t("common.close")}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  onPress={handleUnlock}
                  disabled={isBusy || isSelf}
                  style={[styles.payBtn, (isBusy || isSelf) && { opacity: 0.5 }]}
                  activeOpacity={0.7}
                >
                  {isBusy ? (
                    <ActivityIndicator size="small" color="#010305" />
                  ) : (
                    <Text style={styles.payBtnText}>
                      {phase === "error"
                        ? _copy("copy.942087cc2d41", { defaultValue: "Retry" })
                        : <TokenText size={15} text={_copy("copy.f082eb679e6b", { defaultValue: "Pay {{value1}} {{value2}}", value1: formatCompactNumber(numericAmount), value2: tokenSlot(tokenSymbol) })} />}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          ) : (
            <View style={styles.successWrap}>
              <Animated.View entering={ZoomIn.duration(400).springify().damping(12)}>
                <View style={styles.successCircle}>
                  <Icon name="Check" size={36} color="#fff" />
                </View>
              </Animated.View>

              <Animated.Text entering={FadeInDown.delay(200).duration(350)} style={styles.successTitle}>
                {t("ppv.unlocked")}
              </Animated.Text>
              <Animated.Text entering={FadeInDown.delay(300).duration(350)} style={styles.successSub}>
                {contentType === "image" ? t("ppv.canViewImage") : t("ppv.canWatchVideo")}
              </Animated.Text>
            </View>
          )}
        </DraggableSheet>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  sheet: {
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
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 16,
  },
  headerTitle: {
    color: "#F9FBFF",
    fontSize: 17,
    fontWeight: "700",
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginBottom: 12,
  },
  priceLabel: {
    color: "#A6A9AC",
    fontSize: 14,
    fontWeight: "500",
  },
  priceValue: {
    color: "#F9FBFF",
    fontSize: 16,
    fontWeight: "700",
  },
  errorText: {
    color: "#F4F4F5",
    fontSize: 12,
    marginBottom: 8,
  },
  hintText: {
    color: "#A6A9AC",
    fontSize: 12,
    marginBottom: 8,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 8,
  },
  statusText: {
    color: "#A6A9AC",
    fontSize: 13,
  },
  buttonRow: {
    flexDirection: "row",
    gap: 12,
    marginTop: 8,
  },
  closeBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  closeBtnText: {
    color: "#F9FBFF",
    fontSize: 14,
    fontWeight: "600",
  },
  payBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    backgroundColor: "#F4F4F5",
    alignItems: "center",
    justifyContent: "center",
  },
  payBtnText: {
    color: "#010305",
    fontSize: 14,
    fontWeight: "600",
  },
  successWrap: {
    alignItems: "center",
    paddingHorizontal: 20,
    paddingBottom: 16,
    gap: 8,
    paddingTop: 8,
  },
  successCircle: {
    width: 72,
    height: 72,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },
  successTitle: {
    color: "#F9FBFF",
    fontSize: 20,
    fontWeight: "800",
  },
  successSub: {
    color: "#A6A9AC",
    fontSize: 13,
    marginBottom: 8,
  },
  continueBtn: {
    width: "100%",
    height: 46,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  continueBtnText: {
    color: "#F9FBFF",
    fontSize: 14,
    fontWeight: "600",
  },
});

const PPVSheetMemo = memo(PPVSheetComponent);
const PPVSheetWebOnly = storefrontSheet(() => null, (p: React.ComponentProps<typeof PPVSheetComponent>) => ({ visible: p.visible, onClose: p.onClose, path: `/app/post/${p.tokenId}` }));

/** Tokens-priced posts unlock in the App Store build once Tokens are sold through Apple; others stay on the web. */
function PPVSheetGate(props: React.ComponentProps<typeof PPVSheetComponent>) {
  const tokensOn = useAppTokensEnabled();
  const inTokens = !isSolanaChain(props.paymentChainId) && (!props.tokenSymbol || isDhbSymbol(props.tokenSymbol));
  return tokensOn && inTokens ? <PPVSheetMemo {...props} /> : <PPVSheetWebOnly {...props} />;
}

export default DIGITAL_PURCHASES_ENABLED ? PPVSheetMemo : TOKEN_SPENDING_ENABLED ? PPVSheetGate : PPVSheetWebOnly;
