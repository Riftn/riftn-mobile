import StatusWord from "../ui/StatusWord";
import { WebPurchaseWords } from "../common/WebPurchaseLink";
import { DIGITAL_PURCHASES_ENABLED } from "../../config/storefront";
import { Trans, useTranslation } from "react-i18next";
import { translateCopy as _translateCopy } from "../../i18n/copy";
import { DhbCoin } from "../common/DhbCoin";
import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useNavigation } from "@react-navigation/native";
import { ScreenNames } from "../../navigation/ScreenNames";
import {
  createSubscriberGroup,
  fetchSubscriberGroups,
  subscriberPlanKey,
  type SubscriberGroup,
} from "../../services/subscriber-groups.service";
import { View, Text, TouchableOpacity, ActivityIndicator, StyleSheet } from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import CustomSwitch from "../ui/CustomSwitch";
import SwitchLine from "../ui/SwitchLine";
import Icon from "../ui/Icon";
import GlassModal from "../ui/GlassModal";
import { useKitColors } from "../page/PageKit";
import AccentButtonGradient, { useKeyInk } from "../ui/AccentButtonGradient";
import type { SubscriptionPlan } from "../../services/subscription.service";
import {
  buyPlan,
  payPlanWithTokens,
  clearPendingSubscriptionPayment,
  confirmPlanPublished,
  confirmSubscriptionPurchase,
  formatDuration,
  isPlanPublished,
  normaliseDuration,
  planPrice,
  primaryPlanChain,
  rememberPendingSubscriptionPayment,
  updatePlan,
} from "../../services/subscription.service";
import { useAuthActions } from "../../context/AuthContext";
import { APP_TOKENS_QUERY_KEY } from "../../hooks/useAppTokens";
import { tokenPayErrorKey, useTokenCheckout } from "../../hooks/useTokenCheckout";
import BuyTokensSheet from "../Wallet/BuyTokensSheet";
import { TokenPayRows } from "./TokenPayRows";
import {
  buildContract,
  useWeb3Provider,
} from "../../hooks/use-web3";
import { writeContractAA } from "../../libs/aa.write";
import { markPlanUnlocked } from "../../libs/unlocked-tokens";
import { parseTxError } from "../../libs/web3.util";
import { ethers } from "ethers";
import { toastSuccess, toastError } from "../../libs/toast";
import { DHB_PRELISTING_USD, dhbForUsd, formatDhbPayment } from "../../libs/subscription-pricing";
import ERC20_ABI from "../../config/abis/erc20.json";
import TipPayWith, { tipStageLabel } from "../Tip/TipPayWith";
import { fundTip, type TipFundingSource } from "../../libs/tip-funding";
import { FundingError, fundingErrorText } from "../../libs/tip-funding-error";

const GLASS_GRADIENT: [string, string, string] = [
  "rgba(255,255,255,0.12)",
  "rgba(255,255,255,0.06)",
  "rgba(255,255,255,0.03)",
];

interface PlanCardProps {
  plan: SubscriptionPlan;
  isOwner?: boolean;
  isSubscribed?: boolean;
  onEdit?: () => void;
  onPlanChange?: (plan: SubscriptionPlan) => void;
}

function formatAmount(value: number | undefined, maximumFractionDigits = 4): string {
  if (value === undefined || value === null || Number.isNaN(value)) return _translateCopy("copy.ca1844969742", { defaultValue: "Unavailable" });
  return value.toLocaleString(undefined, { maximumFractionDigits });
}

const PlanCard: React.FC<PlanCardProps> = ({ plan, isOwner, isSubscribed, onEdit, onPlanChange }) => {
  const { t } = useTranslation();
  const keyInk = useKeyInk();
  const [confirmVisible, setConfirmVisible] = useState(false);
  const [subscribing, setSubscribing] = useState(false);
  const queryClient = useQueryClient();
  const [pinning, setPinning] = useState(false);
  const [savedPinned, setSavedPinned] = useState<boolean | undefined>();
  const pinned = savedPinned ?? plan.isPinned === true;
  const [stage, setStage] = useState<string>("");
  // Another token to pay with; it becomes the plan's DHB on Base first.
  const [payWith, setPayWith] = useState<TipFundingSource | null>(null);
  const { requireAuth, switchChain } = useAuthActions();
  const { account, chainId, provider } = useWeb3Provider();
  const navigation = useNavigation<any>();
  // One group chat per plan: subscribers are added while subscribed and taken
  // out when it ends (services/subscriber-groups.service.ts).
  const planKey = subscriberPlanKey(plan);
  const creatorAddress = String(plan.address || plan.creatorAddress || (isOwner ? account : "") || "").toLowerCase();
  const groupsQuery = useQuery({
    queryKey: ["subscriber-groups", creatorAddress],
    queryFn: () => fetchSubscriberGroups(creatorAddress),
    enabled: !!planKey && /^0x[0-9a-f]{40}$/.test(creatorAddress),
    staleTime: 60_000,
  });
  const group = planKey ? groupsQuery.data?.[planKey] : undefined;
  const [makingGroup, setMakingGroup] = useState(false);
  const openGroup = (slug: string) => navigation.navigate(ScreenNames.CommunityDetail as any, { slug, tab: "chat" });
  const handleGroup = async () => {
    if (group) return openGroup(group.slug);
    if (!account || makingGroup) return;
    setMakingGroup(true);
    try {
      const made = await createSubscriberGroup(account, plan, t("subscriptions.groupChatDescription", { plan: plan.name }));
      queryClient.setQueryData<Record<string, SubscriberGroup>>(["subscriber-groups", creatorAddress], (prev) => ({
        ...(prev ?? {}),
        [made.subscriber_plan_id]: made,
      }));
      toastSuccess(t("subscriptions.groupChatMade"));
      openGroup(made.slug);
    } catch {
      toastError(null, t("subscriptions.groupChatFailed"));
    } finally {
      setMakingGroup(false);
    }
  };

  const price = planPrice(plan);
  const chainEntry = primaryPlanChain(plan);
  const targetChainId = chainEntry?.chainId || plan.chainId || 8453;
  const currency = (chainEntry?.currency || plan.currency || "DHB").toUpperCase();
  const isUsdPriced = ["USD", "USDT", "USDC"].includes(currency);
  const dhbUsd = DHB_PRELISTING_USD;
  const dhbEstimate = isUsdPriced ? dhbForUsd(Number(price || 0), dhbUsd) ?? 0 : Number(price || 0);
  const formattedPrice = isUsdPriced
    ? `${formatAmount(price, 2)} USD`
    : t("subscriptions.tokenPrice", { amount: formatAmount(price) });
  const tokenPay = useTokenCheckout(dhbEstimate, confirmVisible);
  const [confirmedMethod, setConfirmedMethod] = useState<boolean | null>(null);
  const [autoRenew, setAutoRenew] = useState(true);
  const term = normaliseDuration(plan.duration) ?? 0;
  const checkoutBlocked = tokenPay.unavailable || confirmedMethod !== tokenPay.on;
  const [buyOpen, setBuyOpen] = useState(false);
  // Android opens the wallet's Buy tab, which takes any currency; the App
  // Store build sells tokens through Apple only.
  const buyTokens = () => {
    setConfirmVisible(false);
    if (DIGITAL_PURCHASES_ENABLED) navigation.navigate(ScreenNames.Dpay, { initialTab: "buy" });
    else setBuyOpen(true);
  };
  const published = isPlanPublished(plan);
  // 999 is what lifetime plans were stored as before the contract's 0–12 range
  // was respected. Buying one reverts, so it is surfaced rather than hidden.
  const isBuyable = normaliseDuration(plan.duration) !== null;

  const handlePin = async () => {
    if (pinning || !plan.id) return;
    setPinning(true);
    try {
      const updated = await updatePlan(plan.id, { isPinned: !pinned });
      if (!updated || updated.isPinned !== !pinned) throw new Error(t("copy.d3f74b46d00a", { defaultValue: "Plan pin was not saved" }));
      setSavedPinned(updated.isPinned);
      onPlanChange?.(updated);
      await queryClient.invalidateQueries({ queryKey: ['cc-creator-plans'] });
      toastSuccess(t(updated.isPinned ? 'postOptions.postPinned' : 'postOptions.postUnpinned'));
    } catch (error) {
      toastError(error, t("copy.eabb5c136be4", { defaultValue: "Couldn't update plan" }));
    } finally {
      setPinning(false);
    }
  };

  const [publishing, setPublishing] = useState(false);
  const handlePublish = async () => {
    const planId = plan.id || plan._id;
    if (publishing || !planId) return;
    setPublishing(true);
    try {
      await confirmPlanPublished(String(planId), targetChainId);
      onPlanChange?.({ ...plan, isPublished: true, chains: plan.chains?.map((c) => ({ ...c, isPublished: true })) });
      await queryClient.invalidateQueries({ queryKey: ["cc-creator-plans"] });
      toastSuccess(t("subscriptions.planLive"));
    } catch (error) {
      toastError(error, t("subscriptions.publishFailed"));
    } finally {
      setPublishing(false);
    }
  };

  const handleSubscribe = () => {
    if (tokenPay.unavailable) return;
    requireAuth(async () => {
      try {
        if (!tokenPay.on && chainId !== targetChainId) await switchChain(targetChainId);
        setConfirmedMethod(tokenPay.on);
        setConfirmVisible(true);
      } catch (error) {
        toastError(error, t("subscriptions.switchFailed"));
      }
    });
  };

  const handleConfirm = async () => {
    if (checkoutBlocked || subscribing) return;
    const planId = plan.id || plan._id;
    if (!planId) return;
    if (!tokenPay.on && (!provider || !account)) {
      toastError(null, t("subscriptions.connectWallet"));
      return;
    }
    const months = normaliseDuration(plan.duration);
    if (months === null) {
      toastError(null, t("subscriptions.notBuyable"));
      return;
    }

    setSubscribing(true);
    try {
      // 1. Reserve the row the purchase settles against.
      setStage(t("subscriptions.preparing"));
      const intent = await buyPlan(String(planId), targetChainId, tokenPay.on);
      if (!intent?.id) throw new Error(t("subscriptions.startFailed"));

      if (tokenPay.on) {
        if (intent.settlementMode !== "app_tokens" || intent.chainId !== targetChainId ||
            intent.price !== Number(price) || intent.currency?.toUpperCase() !== currency ||
            intent.duration !== months || String(intent.planId) !== String(planId)) {
          throw new Error(t("subscriptions.priceChanged"));
        }
        setStage(t("subscriptions.finishing"));
        await payPlanWithTokens(String(intent.id), months > 0 && autoRenew);
        for (const key of ["cc-creator-plans", "cc-my-subscriptions"]) void queryClient.invalidateQueries({ queryKey: [key] });
        markPlanUnlocked(plan);
        toastSuccess(t("filters.subscribed"));
        setConfirmVisible(false);
        return;
      }

      if (
        intent.settlementMode !== "dhb_custody" ||
        !intent.dhbToken ||
        !intent.treasuryAddress ||
        !intent.dhbAmountWei
      ) {
        throw new Error(t("subscriptions.tokenCheckoutNotReady", { defaultValue: "The token subscription checkout is not ready. Try again shortly" }));
      }

      // Paying with another token: Riftn Pay (or Uniswap as the fallback)
      // turns it into exactly this plan's DHB on Base before the transfer.
      if (payWith && account && targetChainId === 8453) {
        await fundTip({
          source: payWith,
          amountDhb: Number(ethers.utils.formatUnits(intent.dhbAmountWei, 18)),
          walletAddress: account,
          onStage: (s) => setStage(tipStageLabel(t as any, s, payWith)),
        });
      }

      // DHB is transferred into treasury custody and is not sold. The server
      // verifies this payment before it activates access and credits the
      // creator the plan's frozen USDT value.
      setStage(t("upload.stageConfirming"));
      const dhbContract = await buildContract(provider, ERC20_ABI, intent.dhbToken, true);
      const tx = await writeContractAA(
        dhbContract,
        "transfer",
        [intent.treasuryAddress, ethers.BigNumber.from(intent.dhbAmountWei)],
        { context: "send" },
      );
      setStage(t("subscriptions.waitingTx"));
      await tx.wait(1);

      if (!tx?.hash) throw new Error(t("subscriptions.noTxHash"));

      // 3. Have the server verify the transfer and create the creator credit.
      setStage(t("subscriptions.finishing"));
      const paymentChainId = intent.chainId || chainId || targetChainId;
      await rememberPendingSubscriptionPayment({
        subId: String(intent.id),
        hash: tx.hash,
        chainId: paymentChainId,
      });
      await confirmSubscriptionPurchase(String(intent.id), tx.hash, paymentChainId);
      await clearPendingSubscriptionPayment(String(intent.id));
      for (const key of ["cc-creator-plans", "cc-my-subscriptions"]) void queryClient.invalidateQueries({ queryKey: [key] });
      markPlanUnlocked(plan);

      toastSuccess(t("filters.subscribed"));
      setConfirmVisible(false);
    } catch (e: any) {
      const refused = tokenPayErrorKey(e);
      toastError(null, refused ? t(refused) : tokenPay.on ? e?.message || t("subscriptions.startFailed") : e instanceof FundingError ? fundingErrorText(t as any, e) : parseTxError(e, "send"));
    } finally {
      setSubscribing(false);
      setStage("");
      void queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] });
    }
  };

  const total = isUsdPriced
    ? Number(price || 0)
    : Number(price || 0) * DHB_PRELISTING_USD;
  const totalDhbEstimate = dhbEstimate;

  const kit = useKitColors();
  return (
    <>
      <View style={[s.card, { backgroundColor: kit.card }]}>
        <LinearGradient
          colors={GLASS_GRADIENT}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <View style={[StyleSheet.absoluteFill, s.cardBorder]} pointerEvents="none" />

        <View style={s.content}>
          {/* Header */}
          <View style={s.header}>
            <View style={{ flex: 1 }}>
              <Text style={s.name}>{plan.name}</Text>
              {plan.description ? (
                <Text style={s.desc} numberOfLines={2}>{plan.description}</Text>
              ) : null}
            </View>
            {isSubscribed && (
              <StatusWord>{t("filters.subscribed")}</StatusWord>
            )}
          </View>

          {/* Price + duration */}
          <View>
            <View style={s.priceRow}>
              <DhbCoin size={20} />
              <Text style={[s.price, { marginLeft: 6 }]}>{dhbEstimate.toLocaleString(undefined, { maximumFractionDigits: 3 })}</Text>
              <Text style={s.duration}> / {formatDuration(plan.duration)}</Text>
            </View>
            <View style={s.dhbEquivalentRow}>
              <Text style={s.dhbEquivalentText}>≈ {total.toLocaleString(undefined, { style: "currency", currency: "USD" })} USD</Text>
            </View>
          </View>

          {/* Benefits */}
          {plan.benefits && plan.benefits.length > 0 && (
            <View style={s.benefits}>
              {plan.benefits.map((b, i) => (
                <View key={i} style={s.benefitRow}>
                  <Icon name="Check" size={14} color="#D4D4D8" />
                  <Text style={s.benefitText}>{b}</Text>
                </View>
              ))}
            </View>
          )}

          {/* Subscribers are let into the plan's group chat, so it reads as a perk. */}
          {group && !isOwner ? (
            <View style={s.benefitRow}>
              <Icon name="Users" size={14} color="#D4D4D8" />
              <Text style={s.benefitText}>{t("subscriptions.groupChatBenefit")}</Text>
            </View>
          ) : null}

          {/* Subscriber count */}
          {typeof plan.subscriberCount === "number" && (
            <View style={s.subCountRow}>
              <Icon name="Users" size={14} color="#A1A1AA" />
              <Text style={s.subCountText}>
                {t("subscriptions.subscriberCount", { count: plan.subscriberCount })}
              </Text>
            </View>
          )}

          {/* Actions */}
          {isOwner && planKey ? (
            <TouchableOpacity
              onPress={handleGroup}
              disabled={makingGroup}
              activeOpacity={0.7}
              style={[s.editBtn, { opacity: makingGroup ? 0.5 : 1 }]}
              accessibilityRole="button"
            >
              {makingGroup ? <ActivityIndicator color="#fff" size="small" /> : <Icon name="Users" size={16} color="#fff" />}
              <Text style={s.editBtnText}>{group ? t("subscriptions.openGroupChat") : t("subscriptions.makeGroupChat")}</Text>
            </TouchableOpacity>
          ) : null}
          {isOwner && (
            <TouchableOpacity
              onPress={handlePin}
              disabled={pinning || (!pinned && (!published || !isBuyable))}
              activeOpacity={0.7}
              style={[s.editBtn, { marginBottom: 8, opacity: pinning || (!pinned && (!published || !isBuyable)) ? 0.5 : 1 }]}
            >
              {pinning ? <ActivityIndicator color="#fff" size="small" /> : <Icon name="Pin" size={16} color="#fff" />}
              <Text style={s.editBtnText}>{pinned ? t('postOptions.unpinPost') : t('postOptions.pinPost')}</Text>
            </TouchableOpacity>
          )}
          {isOwner && !published && isBuyable ? (
            <Text style={s.desc}>{t("subscriptions.draftNoticeOwner")}</Text>
          ) : null}
          {isOwner ? (
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TouchableOpacity onPress={onEdit} activeOpacity={0.7} style={[s.editBtn, { flex: 1 }]}>
                <Text style={s.editBtnText}>{t("subscriptions.editPlan")}</Text>
              </TouchableOpacity>
              {!published && isBuyable && DIGITAL_PURCHASES_ENABLED ? (
                <TouchableOpacity
                  onPress={handlePublish}
                  disabled={publishing}
                  activeOpacity={0.7}
                  style={[s.editBtn, { flex: 1, opacity: publishing ? 0.5 : 1 }]}
                  accessibilityRole="button"
                >
                  {publishing ? <ActivityIndicator color="#fff" size="small" /> : <Icon name="Upload" size={16} color="#fff" />}
                  <Text style={s.editBtnText}>{t("subscriptions.publish")}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : isSubscribed ? (
            <View style={{ gap: 8 }}>
              <View style={[s.editBtn, { opacity: 0.5 }]}>
                <Icon name="Check" size={16} color="#808089" />
                <Text style={[s.editBtnText, { color: "#808089" }]}>{t("filters.subscribed")}</Text>
              </View>
              {group ? (
                <TouchableOpacity onPress={() => openGroup(group.slug)} activeOpacity={0.7} style={s.editBtn} accessibilityRole="button">
                  <Icon name="Users" size={16} color="#fff" />
                  <Text style={s.editBtnText}>{t("subscriptions.openGroupChat")}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : !DIGITAL_PURCHASES_ENABLED && !tokenPay.on ? (
            /* The App Store build shows the plan but cannot sell it (3.1.1). */
            <>
              <View style={[s.editBtn, { opacity: 0.6 }]}>
                <Icon name="Clock" size={14} color="#808089" />
                <Text style={[s.editBtnText, { color: "#808089" }]}>{t("storefront.unavailable")}</Text>
              </View>
              {creatorAddress ? <WebPurchaseWords path={`/${creatorAddress}`} style={{ textAlign: "center" }} /> : null}
            </>
          ) : !published || !isBuyable ? (
            /* A draft can't be bought, so say so instead of offering a button
               that fails. */
            <View style={[s.editBtn, { opacity: 0.6 }]}>
              <Icon name="Clock" size={14} color="#808089" />
              <Text style={[s.editBtnText, { color: "#808089" }]}>{t("subscriptions.notAvailableYet")}</Text>
            </View>
          ) : (
            <AccentButtonGradient inked>
              <TouchableOpacity disabled={tokenPay.unavailable} onPress={handleSubscribe} activeOpacity={0.7} style={s.subBtn}>
                <Icon name="Star" size={16} color={keyInk} />
                <Text style={[s.subBtnText, { color: keyInk }]}>{t("subscriptions.subscribe")}</Text>
              </TouchableOpacity>
            </AccentButtonGradient>
          )}
        </View>
      </View>

      <GlassModal
        visible={confirmVisible}
        onClose={() => setConfirmVisible(false)}
        presentation="center"
      >
        <View style={s.confirmContent}>
          <Text style={s.confirmTitle}>{t("subscriptions.confirmTitle")}</Text>
          <Text style={s.confirmDesc}>
            <Trans
              i18nKey="subscriptions.subscribeToForRich"
              values={{
                name: plan.name,
                price: `${tokenPay.on ? total.toLocaleString(undefined, { style: "currency", currency: "USD" }) : formattedPrice} / ${formatDuration(plan.duration)}`,
              }}
              components={{
                name: <Text style={{ color: "#fff", fontWeight: "600" }} />,
                price: <Text style={{ color: "#D4D4D8", fontWeight: "600" }} />,
              }}
            />
          </Text>
          {tokenPay.on ? (
            <>
              <TokenPayRows cost={dhbEstimate} balance={tokenPay.balance} />
              {term > 0 && (
                <SwitchLine style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: "#fff" }}>{t("subscriptions.renewEvery", { amount: dhbEstimate.toLocaleString(undefined, { maximumFractionDigits: 3 }), days: term === 12 ? 365 : term * 30 })}</Text>
                    <Text style={s.confirmCheckoutDhb}>{t("subscriptions.renewHelp")}</Text>
                  </View>
                  <CustomSwitch value={autoRenew} disabled={subscribing} onValueChange={setAutoRenew}
                    accessibilityLabel={t("subscriptions.renewSetting")} />
                </SwitchLine>
              )}
              <Text style={s.confirmCheckoutDhb}>
                {t(tokenPay.short ? "appTokens.errorInsufficient" : "subscriptions.creatorPaidTokensNote")}
              </Text>
              {!tokenPay.short && DIGITAL_PURCHASES_ENABLED ? (
                <TouchableOpacity onPress={buyTokens} disabled={subscribing} style={s.otherPay} accessibilityRole="button">
                  <Text style={s.otherPayText}>{t("agents.fee.otherCurrencies")}</Text>
                </TouchableOpacity>
              ) : null}
            </>
          ) : (
          <>
          {isUsdPriced && (
            <View style={s.confirmEquivalentRow}>
              <DhbCoin size={14} />
              <Text style={s.confirmEquivalentText}>{formatDhbPayment(dhbEstimate)}</Text>
            </View>
          )}
          <Text style={s.confirmTotal}>
            {total != null
              ? t("subscriptions.youPay", { amount: formatDhbPayment(totalDhbEstimate) })
              : t("subscriptions.calculating")}
          </Text>
          {totalDhbEstimate !== null && (
            <Text style={s.confirmCheckoutDhb}>
              {t("subscriptions.paidToCreatorWallet")}
            </Text>
          )}
          {isUsdPriced && (
            <Text style={s.smartFundingText}>
              {t("subscriptions.creatorPaidDirectNote")}
            </Text>
          )}
          {targetChainId === 8453 && account && totalDhbEstimate ? (
            <TipPayWith
              visible={confirmVisible}
              amountDhb={totalDhbEstimate}
              walletAddress={account}
              value={payWith}
              onChange={setPayWith}
            />
          ) : null}
          </>
          )}
          {!!stage && <Text style={s.confirmStage}>{stage}</Text>}
          <View style={s.confirmBtns}>
            <TouchableOpacity
              onPress={() => setConfirmVisible(false)}
              disabled={subscribing}
              style={s.cancelBtn}
              activeOpacity={0.7}
            >
              <Text style={s.cancelBtnText}>{t("common.cancel")}</Text>
            </TouchableOpacity>
            <AccentButtonGradient inked style={{ flex: 1 }}>
              <TouchableOpacity
                onPress={tokenPay.short ? buyTokens : handleConfirm}
                disabled={subscribing || checkoutBlocked}
                style={s.confirmBtn}
                activeOpacity={0.7}
              >
                {subscribing ? (
                  <ActivityIndicator color={keyInk} />
                ) : (
                  <Text style={[s.confirmBtnText, { color: keyInk }]}>{t(tokenPay.short ? "badgeShowcase.buyTokens" : "common.confirm")}</Text>
                )}
              </TouchableOpacity>
            </AccentButtonGradient>
          </View>
        </View>
      </GlassModal>
      {buyOpen ? <BuyTokensSheet open onClose={() => setBuyOpen(false)} /> : null}
    </>
  );
};

const s = StyleSheet.create({
  card: {
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: "#18181B",
    marginBottom: 12,
  },
  cardBorder: {
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.1)",
  },
  content: {
    padding: 16,
    gap: 12,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
  },
  name: {
    color: "#fff",
    fontSize: 17,
    fontWeight: "700",
  },
  desc: {
    color: "#a1a1aa",
    fontSize: 13,
    marginTop: 4,
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "baseline",
  },
  price: {
    color: "#fff",
    fontSize: 24,
    fontWeight: "700",
  },
  duration: {
    color: "#a1a1aa",
    fontSize: 14,
  },
  dhbEquivalentRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 4,
  },
  dhbEquivalentText: {
    color: "#A1A1AA",
    fontSize: 12,
  },
  benefits: {
    gap: 6,
  },
  benefitRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  benefitText: {
    color: "#d4d4d8",
    fontSize: 13,
  },
  subCountRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  subCountText: {
    color: "#A1A1AA",
    fontSize: 12,
  },
  editBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: "rgba(255,255,255,0.2)",
    backgroundColor: "rgba(255,255,255,0.08)",
  },
  editBtnText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
  },
  subBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
  },
  subBtnText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "700",
  },
  confirmContent: {
    padding: 24,
    gap: 16,
  },
  confirmTitle: {
    color: "#fff",
    fontSize: 18,
    fontWeight: "700",
    textAlign: "center",
  },
  confirmDesc: {
    color: "#a1a1aa",
    fontSize: 14,
    textAlign: "center",
    lineHeight: 20,
  },
  confirmTotal: {
    color: "#D4D4D8",
    fontSize: 13,
    textAlign: "center",
    fontWeight: "600",
  },
  confirmEquivalentRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 6,
  },
  confirmEquivalentText: {
    color: "#D4D4D8",
    fontSize: 13,
    fontWeight: "600",
  },
  confirmCheckoutDhb: {
    color: "#A1A1AA",
    fontSize: 12,
    textAlign: "center",
  },
  smartFundingText: {
    color: "#71717A",
    fontSize: 11,
    lineHeight: 16,
    textAlign: "center",
  },
  otherPay: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  otherPayText: { color: "#D4D4D8", fontSize: 14, fontWeight: "600" },
  confirmStage: {
    color: "#808089",
    fontSize: 12,
    textAlign: "center",
  },
  confirmBtns: {
    flexDirection: "row",
    gap: 12,
  },
  cancelBtn: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
  },
  cancelBtnText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
  },
  confirmBtn: {
    paddingVertical: 12,
    alignItems: "center",
  },
  confirmBtnText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "700",
  },
});

export default PlanCard;
