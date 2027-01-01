/**
 * ReelLockSlide
 * =============
 * A paid, held or subscriber-only post as a slide of the full-screen viewer.
 * It is paid for or verified right here, over the slide, and the post takes
 * the lock's place: nothing sends the viewer to the post page.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import PPVSheet from "../PPV/PPVSheet";
import HoldGateSheet from "../common/HoldGateSheet";
import { ChromeFill } from "../common/ViewerChrome";
import { TokenText } from "../common/TokenAmount";
import { useAuthActions } from "../../context/AuthContext";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { WebPurchaseWords } from "../common/WebPurchaseLink";
import { DIGITAL_PURCHASES_ENABLED, TOKEN_SPENDING_ENABLED } from "../../config/storefront";
import { formatCompactNumber } from "../../libs/numbers.util";
import { tokenSlot } from "../../libs/token-label";
import { markTokenUnlocked, useTokenUnlocked } from "../../libs/unlocked-tokens";
import { useStreamAccessInfo } from "../../libs/validators.util";
import Icon from "../ui/Icon";

/** `refresh`: read the post again without taking it as unlocked. */
export type OpenLocked = (item: Record<string, any>, how: "unlocked" | "refresh") => Promise<void> | void;

export default function ReelLockSlide({ item, cover, isActive, action, onOpen }: {
  item: Record<string, any>;
  cover?: string;
  isActive: boolean;
  /** The button, drawn by the slide's own pill. */
  action: (label: string, onPress: () => void) => React.ReactNode;
  onOpen: OpenLocked;
}) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { requireAuth } = useAuthActions();
  const { showUserProfile, subscribeProfileVisible } = useUserProfileSheet();
  const tokenId = item.tokenId ?? item.id;
  const info = item.streamInfo || {};
  const status = useStreamAccessInfo(item as any)?.streamStatus;
  const paidNow = useTokenUnlocked(tokenId);
  const held = !!status?.isLockedWithLockContent;
  const paid = !!status?.isLockedWithPPV && !paidNow;
  const subscribers = !held && !paid && !!status?.isLockedWithSubscription;
  const locked = held || paid || subscribers;
  const [sheet, setSheet] = useState<"pay" | "hold" | null>(null);

  // Paid, verified, or a holder all along: put the post in the lock's place.
  const open = useRef(onOpen);
  open.current = onOpen;
  const asked = useRef(false);
  useEffect(() => {
    if (locked || !isActive || sheet || asked.current) return;
    asked.current = true;
    void open.current(item, "unlocked");
  }, [locked, isActive, sheet, item]);

  // Plans are sold on the creator's profile, over this slide or as its own
  // screen: look again on the way back.
  const subscribing = useRef(false);
  useEffect(() => {
    const back = () => {
      if (!subscribing.current) return;
      subscribing.current = false;
      void open.current(item, "refresh");
    };
    const offSheet = subscribeProfileVisible(visible => { if (!visible) back(); });
    const offFocus = navigation.addListener("focus", back);
    return () => { offSheet(); offFocus(); };
  }, [navigation, subscribeProfileVisible, item]);

  const press = useCallback(() => {
    if (subscribers) {
      const id = item.minterUser?.username || item.minterUsername || item.minter;
      if (!id) return;
      subscribing.current = true;
      showUserProfile(id, DIGITAL_PURCHASES_ENABLED ? { source: "subscription-gate" } : undefined);
      return;
    }
    requireAuth(() => setSheet(paid ? "pay" : "hold"));
  }, [subscribers, paid, item, showUserProfile, requireAuth]);

  // The App Store build sells no way through some locks, so it only says so.
  const sellable = paid ? TOKEN_SPENDING_ENABLED : DIGITAL_PURCHASES_ENABLED;
  const line = !sellable
    ? t("storefront.unavailable")
    : paid
      ? t("feedCard.unlockFor", { price: formatCompactNumber(info.payPerViewAmount), symbol: tokenSlot(info.payPerViewTokenSymbol) })
      : held
        ? t("player.holdAtLeast", { amount: formatCompactNumber(info.lockContentAmount ?? info.lockAmount), symbol: tokenSlot(info.lockContentTokenSymbol) })
        : subscribers ? t("feedCard.subscribersOnly") : "";
  const chain = info.payPerViewChainIds;

  return (
    <View style={[StyleSheet.absoluteFill, styles.center]} className="dark-surface">
      {cover ? <Image source={{ uri: cover }} style={[StyleSheet.absoluteFill, { opacity: 0.6 }]} blurRadius={40} contentFit="cover" /> : null}
      {locked ? <>
        <View style={styles.badge}><ChromeFill top radius={16} /><Icon name="Lock" size={24} color="#fff" /></View>
        <Text style={styles.title}>{t("profile.lockedPost", "Locked post")}</Text>
        <Text style={styles.line}><TokenText size={14} text={line} /></Text>
        {!sellable && <WebPurchaseWords path={`/app/post/${tokenId}`} />}
        {sellable && <View style={{ marginTop: 16 }}>
          {action(subscribers ? t("subscriptions.subscribe") : t("walletSetup.unlock"), press)}
        </View>}
      </> : <ActivityIndicator color="#fff" />}
      {sheet === "pay" && <PPVSheet visible onClose={() => setSheet(null)} tokenId={tokenId}
        toAddress={item.minter || item.minterUser?.address} amount={info.payPerViewAmount || 0}
        tokenSymbol={info.payPerViewTokenSymbol || "DHB"} contentType={item.postType === "feed-images" ? "image" : "video"}
        paymentChainId={Array.isArray(chain) ? chain[0] : chain} onSuccess={() => markTokenUnlocked(tokenId)} />}
      {sheet === "hold" && <HoldGateSheet visible onClose={() => setSheet(null)} post={item} />}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: "center", justifyContent: "center", backgroundColor: "#0a0a0d", paddingHorizontal: 32 },
  badge: { width: 56, height: 56, alignItems: "center", justifyContent: "center" },
  title: { color: "#fff", fontSize: 16, fontWeight: "600", marginTop: 12, textAlign: "center" },
  line: { color: "rgba(255,255,255,0.8)", fontSize: 14, lineHeight: 20, marginTop: 6, textAlign: "center" },
});
