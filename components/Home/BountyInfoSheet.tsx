import { TokenWord } from "../common/TokenAmount";
import { afterCoin, tokensWord } from '../../libs/token-label';
import { useTranslation } from "react-i18next";
import React, { memo, useCallback, useEffect, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Image,
  ActivityIndicator,
} from "react-native";
import { DeHubLoader } from "../DeHubLoader";
import Animated, { FadeInDown, ZoomIn } from "react-native-reanimated";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import { formatCompactNumber, toastError, toastSuccess } from "../../libs";
import { getClaimBountySignature, type BountySignature } from "../../services/nft.service";
import { getAppBountyStatus, type AppBountyStatus } from "../../services/app-tokens.service";
import { formatCount } from "../../libs/format-count";
import { useStreamControllerContract, useWeb3Provider } from "../../hooks/use-web3";
import { isV3Chain } from "../../config/constants";
import { ethers } from "ethers";
import { useUser, useAuthState, useAuthActions } from "../../context/AuthContext";
import { writeContractAA } from "../../libs/aa.write";

const DEHUB_COIN = require("../../assets/web-icons/dehub-coin.png");

const BOUNTY_TYPE_VIEWER = 0;
const BOUNTY_TYPE_COMMENTOR = 1;

export interface BountyInfoSheetProps {
  visible: boolean;
  onClose: () => void;
  tokenId: number | string;
  chainId?: number;
  minter?: string;
  bountyAmount: number;
  bountyTokenSymbol: string;
  firstXViewers: number;
  firstXComments: number;
  onBountyClaimed?: () => void;
}

interface ClaimState {
  viewerSignature?: BountySignature;
  commentorSignature?: BountySignature;
  viewerClaimed: boolean;
  commentorClaimed: boolean;
  loading: boolean;
  error?: string;
  /** A bounty held from the poster's app balance: paid out on its own, nothing to claim. */
  auto?: AppBountyStatus;
}

type SheetView = "info" | "confirming" | "claiming" | "success";

const BountyInfoSheetComponent: React.FC<BountyInfoSheetProps> = ({
  visible,
  onClose,
  tokenId,
  chainId: bountyChainId,
  minter,
  bountyAmount,
  bountyTokenSymbol,
  firstXViewers,
  firstXComments,
  onBountyClaimed,
}) => {
  const user = useUser();
  const { isSignedIn } = useAuthState();
  const { requireAuth, switchChain } = useAuthActions();
  const { chainId: walletChainId } = useWeb3Provider();
  const streamController = useStreamControllerContract();

  const [claimState, setClaimState] = useState<ClaimState>({
    viewerClaimed: false,
    commentorClaimed: false,
    loading: false,
  });
  const { t } = useTranslation();
  const [sheetView, setSheetView] = useState<SheetView>("info");
  const [pendingClaimType, setPendingClaimType] = useState<"viewer" | "commentor" | null>(null);
  const [txPending, setTxPending] = useState(false);
  const [lastClaimedType, setLastClaimedType] = useState<string | null>(null);

  const userAddress = (user?.walletAddress || user?.address || "").toLowerCase();
  const minterAddress = (minter || "").toLowerCase();
  const isMinter = !!userAddress && !!minterAddress && userAddress === minterAddress;

  const hasViewerReward = firstXViewers > 0 && bountyAmount > 0;
  const hasCommentReward = firstXComments > 0 && bountyAmount > 0;

  const canClaimViewer = hasViewerReward && !claimState.viewerClaimed && !!claimState.viewerSignature;
  const canClaimCommentor = hasCommentReward && !claimState.commentorClaimed && !!claimState.commentorSignature;

  const checkEligibility = useCallback(async () => {
    if (!tokenId || !isSignedIn || isMinter) return;
    setClaimState((prev) => ({ ...prev, loading: true, error: undefined }));
    try {
      const response = await getClaimBountySignature(tokenId);
      if ((response as any).autoPaid) {
        const auto = await getAppBountyStatus(tokenId, true);
        setClaimState({ viewerClaimed: auto.viewer.mine, commentorClaimed: auto.commentor.mine, loading: false, auto });
        return;
      }
      if (response.error === "Not Eligible") {
        setClaimState((prev) => ({
          ...prev,
          loading: false,
          viewerSignature: undefined,
          commentorSignature: undefined,
        }));
        return;
      }
      if (response.error) throw new Error(String(response.error));
      setClaimState({
        viewerSignature: response.result?.viewer,
        commentorSignature: response.result?.commentor,
        viewerClaimed: response.result?.viewer_claimed ?? response.claimed?.viewer ?? false,
        commentorClaimed: response.result?.commentor_claimed ?? response.claimed?.commentor ?? false,
        loading: false,
      });
    } catch (e: any) {
      console.warn("[BountyInfoSheet] checkEligibility error", e);
      setClaimState((prev) => ({
        ...prev,
        loading: false,
        error: e?.message || t("bounty.eligibilityFailed"),
        viewerSignature: undefined,
        commentorSignature: undefined,
      }));
    }
  }, [tokenId, isSignedIn, isMinter, userAddress]);

  useEffect(() => {
    if (visible && isSignedIn) checkEligibility();
  }, [visible, checkEligibility, isSignedIn]);

  useEffect(() => {
    if (visible) {
      setSheetView("info");
      setPendingClaimType(null);
    }
  }, [visible]);

  // A claim in flight is an on-chain transaction; the sheet must stay up until
  // it resolves so its outcome is not lost.
  const closeSheet = useCallback(() => {
    if (!txPending) onClose();
  }, [onClose, txPending]);

  const handleClaimPress = useCallback((type: "viewer" | "commentor") => {
    setPendingClaimType(type);
    setSheetView("confirming");
  }, []);

  const handleCancelConfirm = useCallback(() => {
    setPendingClaimType(null);
    setSheetView("info");
  }, []);

  const handleConfirmClaim = useCallback(() => {
    if (!pendingClaimType || !streamController) return;

    requireAuth?.(async () => {
      const type = pendingClaimType;
      const signature = type === "viewer" ? claimState.viewerSignature : claimState.commentorSignature;
      const bountyType = type === "viewer" ? BOUNTY_TYPE_VIEWER : BOUNTY_TYPE_COMMENTOR;

      if (!signature) {
        toastError(t("bounty.claimUnable"));
        setSheetView("info");
        setPendingClaimType(null);
        return;
      }

      setSheetView("claiming");
      setTxPending(true);

      try {
        if (!bountyChainId || walletChainId !== bountyChainId) {
          throw new Error(t("bounty.switchFirst"));
        }
        const fresh = await getClaimBountySignature(tokenId);
        if (fresh.error) throw new Error(String(fresh.error));
        const freshSignature = fresh.result?.[type];
        if (!freshSignature || fresh.result?.[`${type}_claimed`]) throw new Error(t("bounty.notEligible"));
        const tokenIdNum = typeof tokenId === "string" ? parseInt(tokenId, 10) : tokenId;
        const v3 = isV3Chain(bountyChainId);
        if (v3 && (!freshSignature.signature || !freshSignature.deadline)) throw new Error(t("bounty.missingSignature"));
        const claimContract = v3 ? new ethers.Contract(streamController.address,
          ["function claimBounty(uint256 tokenId, uint8 bountyType, uint256 deadline, bytes signature)"],
          streamController.signer) : streamController;
        const tx = await writeContractAA(
          claimContract,
          "claimBounty",
          v3 ? [tokenIdNum, bountyType, freshSignature.deadline, freshSignature.signature]
            : [tokenIdNum, freshSignature.r, freshSignature.s, freshSignature.v, bountyType],
          { context: "claimBounty" },
        );

        let receipt;
        try {
          receipt = await tx.wait();
        } catch (waitError: any) {
          const errorMsg = waitError?.message || "";
          if (errorMsg.includes("403") || errorMsg.includes("unsupported")) {
            const provider = streamController.provider;
            if (provider && tx.hash) {
              receipt = await provider.getTransactionReceipt(tx.hash);
            }
          }
          if (!receipt) throw waitError;
        }

        const status = typeof receipt.status === "string"
          ? parseInt(receipt.status, 16)
          : receipt.status;

        if (status === 0) throw new Error(t("bounty.txReverted"));

        if (type === "viewer") {
          setClaimState((prev) => ({ ...prev, viewerClaimed: true, viewerSignature: undefined }));
        } else {
          setClaimState((prev) => ({ ...prev, commentorClaimed: true, commentorSignature: undefined }));
        }

        setLastClaimedType(type);
        setSheetView("success");
        toastSuccess(
          t(type === "viewer" ? "bounty.claimedViewer" : "bounty.claimedCommenter")
        );
        onBountyClaimed?.();
      } catch (e: any) {
        console.error("[BountyInfoSheet] claimBounty error", e);
        toastError(e?.reason || e?.message || t("bounty.claimFailed"));
        setSheetView("info");
        setPendingClaimType(null);
      } finally {
        setTxPending(false);
      }
    });
  }, [pendingClaimType, claimState, streamController, tokenId, requireAuth, onBountyClaimed, bountyChainId, walletChainId]);

  const handleSuccessDone = useCallback(() => {
    setSheetView("info");
    setPendingClaimType(null);
    setLastClaimedType(null);
  }, []);

  const isViewerClaim = pendingClaimType === "viewer";

  const renderClaimButton = (type: "viewer" | "commentor") => {
    const claimed = type === "viewer" ? claimState.viewerClaimed : claimState.commentorClaimed;
    const canClaim = type === "viewer" ? canClaimViewer : canClaimCommentor;
    const hasReward = type === "viewer" ? hasViewerReward : hasCommentReward;

    if (!hasReward) return null;
    if (claimed) {
      return (
        <View style={styles.claimedBadge}>
          <Icon name="CircleCheck" size={12} color="#F4F4F5" />
          <Text style={styles.claimedText}>{t(claimState.auto ? "appTokens.bountyYouGotPaid" : "bounty.claimed")}</Text>
        </View>
      );
    }
    // Paid automatically: no button, just how many seats are taken.
    if (claimState.auto) {
      const slot = claimState.auto[type];
      return (
        <Text style={styles.ineligibleText}>
          {t(type === "viewer" ? "appTokens.bountyViewersPaid" : "appTokens.bountyCommentersPaid", {
            paid: formatCount(slot.paid), seats: formatCount(slot.seats),
          })}
        </Text>
      );
    }
    if (canClaim) {
      return (
        <TouchableOpacity
          onPress={async () => {
            if (bountyChainId && walletChainId !== bountyChainId) {
              try { await switchChain(bountyChainId); } catch (error: any) { toastError(error?.message || t("bounty.switchFailed")); }
              return;
            }
            handleClaimPress(type);
          }}
          style={styles.claimBtn}
          activeOpacity={0.7}
        >
          <Text style={styles.claimBtnText}>{bountyChainId && walletChainId !== bountyChainId ? t("bounty.switchNetwork") : t("staking.claim")}</Text>
        </TouchableOpacity>
      );
    }
    return <Text style={styles.ineligibleText}>{t("bounty.notEligible")}</Text>;
  };

  const renderInfoContent = () => (
    <View style={styles.content}>
      <View style={styles.headerRow}>
        <Icon name="Gift" size={18} color="#F9FBFF" />
        <Text style={styles.headerTitle}>{t("drawers.bountyTitle")}</Text>
      </View>

      {claimState.loading ? (
        <View style={styles.loadingRow}>
          <ActivityIndicator size="small" color="#A6A9AC" />
          <Text style={styles.loadingText}>{t("bounty.checking")}</Text>
        </View>
      ) : (
        <>
          {hasViewerReward && (
            <View style={styles.rewardRow}>
              <View style={styles.rewardIconWrap}>
                <Icon name="Eye" size={16} color="#A6A9AC" />
              </View>
              <View style={styles.rewardTextWrap}>
                <Text style={styles.rewardTitle}>
                  {t("drawers.firstViews", { count: firstXViewers })}
                </Text>
                <Text style={styles.rewardSubtitle}>{t("drawers.rewardedWatching")}</Text>
              </View>
              {isSignedIn && !isMinter && renderClaimButton("viewer")}
            </View>
          )}

          {hasCommentReward && (
            <View style={styles.rewardRow}>
              <View style={styles.rewardIconWrap}>
                <Icon name="MessageCircle" size={16} color="#A6A9AC" />
              </View>
              <View style={styles.rewardTextWrap}>
                <Text style={styles.rewardTitle}>
                  {t("drawers.firstComments", { count: firstXComments })}
                </Text>
                <Text style={styles.rewardSubtitle}>{t("drawers.rewardedEngaging")}</Text>
              </View>
              {isSignedIn && !isMinter && renderClaimButton("commentor")}
            </View>
          )}

          {(["liker", "follower"] as const).map((type) => {
            const slot = claimState.auto?.[type];
            if (!slot || slot.seats <= 0) return null;
            const yours = slot.mine
              ? t("appTokens.bountyYouGotPaid")
              : slot.myReleaseAt ? t("appTokens.bountyYoursOnHold") : null;
            return (
              <View key={type} style={styles.rewardRow}>
                <View style={styles.rewardIconWrap}>
                  <Icon name={type === "liker" ? "Heart" : "UserPlus"} size={16} color="#A6A9AC" />
                </View>
                <View style={styles.rewardTextWrap}>
                  <Text style={styles.rewardTitle}>
                    {t(type === "liker" ? "appTokens.bountyLikesPaid" : "appTokens.bountyFollowsPaid", {
                      paid: formatCount(slot.paid), seats: formatCount(slot.seats),
                    })}
                  </Text>
                  <Text style={styles.rewardSubtitle}>
                    {slot.held > 0 ? t("appTokens.bountyOnHold", { held: formatCount(slot.held) }) : t("appTokens.bountyHoldShort")}
                    {yours ? ` · ${yours}` : ""}
                  </Text>
                </View>
              </View>
            );
          })}

          <View style={styles.perUserRow}>
            <Text style={styles.perUserLabel}>{t("drawers.rewardPerUser")}</Text>
            <View style={styles.perUserValueWrap}>
              <Image source={DEHUB_COIN} style={styles.coinIcon} resizeMode="contain" accessibilityLabel={tokensWord(bountyAmount)} />
              <Text style={styles.perUserValue}>
                {formatCompactNumber(bountyAmount)}{afterCoin(bountyTokenSymbol)}
              </Text>
            </View>
          </View>

          {claimState.error && (
            <Text style={styles.errorText}>{claimState.error}</Text>
          )}

          <Text style={styles.footerText}>
            {claimState.auto
              ? t(claimState.auto.ended ? "appTokens.bountyEnded" : "appTokens.bountyAutoPayViewer")
              : t("drawers.bountyDescription")}
          </Text>
        </>
      )}
    </View>
  );

  const renderConfirmContent = () => (
    <View style={styles.content}>
      <View style={styles.headerRow}>
        <Icon name="Gift" size={18} color="#F9FBFF" />
        <Text style={styles.headerTitle}>
          {t(isViewerClaim ? "bounty.claimViewerTitle" : "bounty.claimCommenterTitle")}
        </Text>
      </View>

      <View style={styles.detailRow}>
        <Text style={styles.detailLabel}>{t("bounty.rewardType")}</Text>
        <Text style={styles.detailValue}>
          {t(isViewerClaim ? "bounty.viewerReward" : "bounty.commenterReward")}
        </Text>
      </View>
      <View style={styles.detailRow}>
        <Text style={styles.detailLabel}>{t("commandCentre.amount")}</Text>
        <Text style={[styles.detailValue, { color: "#F4F4F5" }]}>
          {formatCompactNumber(bountyAmount)} <TokenWord symbol={bountyTokenSymbol} count={bountyAmount} />
        </Text>
      </View>
      <View style={[styles.detailRow, { marginBottom: 16 }]}>
        <Text style={styles.detailLabel}>{t("bounty.transaction")}</Text>
        <Text style={styles.detailValue}>{t("bounty.onChainClaim")}</Text>
      </View>

      <Text style={styles.confirmHint}>
        {t("bounty.gasHint")}
      </Text>

      <View style={styles.buttonRow}>
        <TouchableOpacity
          onPress={handleCancelConfirm}
          style={styles.cancelBtn}
          activeOpacity={0.7}
        >
          <Text style={styles.cancelBtnText}>{t("common.cancel")}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          onPress={handleConfirmClaim}
          style={styles.confirmBtn}
          activeOpacity={0.7}
        >
          <Text style={styles.confirmBtnText}>{t("bounty.confirmClaim")}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  const renderClaimingContent = () => (
    <View style={styles.centeredContent}>
      <DeHubLoader size={56} />
      <Text style={styles.claimingTitle}>
        {t(isViewerClaim ? "bounty.claimingViewer" : "bounty.claimingCommenter")}
      </Text>
      <Text style={styles.claimingSubtitle}>{t("bounty.processing")}</Text>
    </View>
  );

  const renderSuccessContent = () => (
    <View style={styles.centeredContent}>
      <Animated.View entering={ZoomIn.duration(400).springify().damping(12)}>
        <View style={styles.successCircle}>
          <Icon name="Check" size={36} color="#fff" />
        </View>
      </Animated.View>
      <Animated.Text entering={FadeInDown.delay(200).duration(350)} style={styles.successTitle}>
        {t("bounty.success")}
      </Animated.Text>
      <Animated.Text entering={FadeInDown.delay(300).duration(350)} style={styles.successSub}>
        {t(lastClaimedType === "viewer" ? "bounty.earnedViewer" : "bounty.earnedCommenter")}
      </Animated.Text>
      <Animated.View entering={FadeInDown.delay(400).duration(350)} style={styles.successAmountWrap}>
        <Image source={DEHUB_COIN} style={styles.successCoin} resizeMode="contain" accessibilityLabel={tokensWord(bountyAmount)} />
        <Text style={styles.successAmount}>
          +{formatCompactNumber(bountyAmount)}{afterCoin(bountyTokenSymbol)}
        </Text>
      </Animated.View>
      <TouchableOpacity
        onPress={handleSuccessDone}
        style={styles.doneBtn}
        activeOpacity={0.7}
      >
        <Text style={styles.doneBtnText}>{t("bounty.awesome")}</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    // Scrollable: the height cap stays, and at large font sizes the claim
    // buttons scroll into reach instead of being clipped off the bottom.
    <GlassModal
      visible={visible}
      onClose={closeSheet}
      presentation="bottom"
      maxHeight="65%"
      dismissible={!txPending}
      scrollable
    >
      <View style={styles.handleWrap}>
        <View style={styles.handle} />
      </View>

      {sheetView === "info" && renderInfoContent()}
      {sheetView === "confirming" && renderConfirmContent()}
      {sheetView === "claiming" && renderClaimingContent()}
      {sheetView === "success" && renderSuccessContent()}
    </GlassModal>
  );
};

const styles = StyleSheet.create({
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
    paddingBottom: 16,
  },
  centeredContent: {
    alignItems: "center",
    paddingHorizontal: 20,
    paddingBottom: 16,
    paddingTop: 8,
    gap: 8,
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
  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 20,
  },
  loadingText: {
    color: "#A6A9AC",
    fontSize: 13,
  },
  rewardRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    paddingHorizontal: 14,
    paddingVertical: 14,
    marginBottom: 8,
    gap: 12,
  },
  rewardIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  rewardTextWrap: {
    flex: 1,
  },
  rewardTitle: {
    color: "#F9FBFF",
    fontSize: 14,
    fontWeight: "600",
    marginBottom: 2,
  },
  rewardSubtitle: {
    color: "#6F7174",
    fontSize: 12,
  },
  claimBtn: {
    backgroundColor: "rgba(255,255,255,0.1)",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  claimBtnText: {
    color: "#F9FBFF",
    fontSize: 12,
    fontWeight: "600",
  },
  claimedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "rgba(255,255,255,0.15)",
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  claimedText: {
    color: "#F4F4F5",
    fontSize: 11,
    fontWeight: "600",
  },
  ineligibleText: {
    color: "#6F7174",
    fontSize: 11,
  },
  perUserRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    paddingHorizontal: 16,
    paddingVertical: 14,
    marginTop: 4,
    marginBottom: 12,
  },
  perUserLabel: {
    color: "#A6A9AC",
    fontSize: 14,
    fontWeight: "500",
  },
  perUserValueWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  coinIcon: {
    width: 20,
    height: 20,
  },
  perUserValue: {
    color: "#F9FBFF",
    fontSize: 16,
    fontWeight: "700",
  },
  errorText: {
    color: "#F4F4F5",
    fontSize: 12,
    marginBottom: 8,
  },
  footerText: {
    color: "#6F7174",
    fontSize: 13,
    textAlign: "center",
  },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginBottom: 6,
  },
  detailLabel: {
    color: "#A6A9AC",
    fontSize: 13,
  },
  detailValue: {
    color: "#F9FBFF",
    fontSize: 13,
    fontWeight: "600",
  },
  confirmHint: {
    color: "#6F7174",
    fontSize: 12,
    textAlign: "center",
    marginBottom: 16,
  },
  buttonRow: {
    flexDirection: "row",
    gap: 12,
  },
  cancelBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  cancelBtnText: {
    color: "#F9FBFF",
    fontSize: 14,
    fontWeight: "600",
  },
  confirmBtn: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  confirmBtnText: {
    color: "#F9FBFF",
    fontSize: 14,
    fontWeight: "600",
  },
  claimingTitle: {
    color: "#F9FBFF",
    fontSize: 17,
    fontWeight: "700",
    marginTop: 12,
  },
  claimingSubtitle: {
    color: "#A6A9AC",
    fontSize: 13,
  },
  successCircle: {
    width: 72,
    height: 72,
    borderRadius: 16,
    backgroundColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
  },
  successTitle: {
    color: "#F9FBFF",
    fontSize: 20,
    fontWeight: "800",
    marginTop: 4,
  },
  successSub: {
    color: "#A6A9AC",
    fontSize: 13,
  },
  successAmountWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.15)",
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    marginTop: 4,
  },
  successCoin: {
    width: 22,
    height: 22,
  },
  successAmount: {
    color: "#F4F4F5",
    fontSize: 20,
    fontWeight: "700",
  },
  doneBtn: {
    width: "100%",
    height: 46,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
    marginTop: 8,
  },
  doneBtnText: {
    color: "#F9FBFF",
    fontSize: 14,
    fontWeight: "600",
  },
});

export default memo(BountyInfoSheetComponent);
