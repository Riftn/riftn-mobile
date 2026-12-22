/**
 * What you hold, what you have listed, what you have bid, and what you owe.
 *
 * The settlement rail sits at the top on purpose: an open trade is the one
 * thing here with a clock on it, and burying it under a grid of holdings is
 * how a seller misses a delivery window.
 *
 * Offers aimed at you are answered right here. Web sends them to the post's
 * info page, which has no native twin, and an offer you cannot act on from the
 * app is one that expires unanswered.
 */
import { fractionPostNumber } from "../../libs/fractionPostNumber";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon, { type IconName } from "../ui/Icon";
import { DhbCoin } from "../common/DhbCoin";
import { DeHubLoader } from "../DeHubLoader";
import { DeHubRefreshControl } from "../Feed/DeHubRefreshControl";
import SettlementRail from "./SettlementRail";
import { KitButton, PageEmpty, PageSection, ThemeIcon } from "../page/PageKit";
import { useNavigation } from "@react-navigation/native";
import { ScreenNames } from "../../navigation/ScreenNames";
import { OwnedFractions, OwnedFractionsBar, useOwnedFractions } from "./OwnedFractions";
import { toastError, toastSuccess } from "../../libs/toast";
import { hasDeletedPosition } from "../../libs/fractionPostStatus";
import { useFractionPortfolio, livePositions, wholeDeletedPositions, readFractionBalance, type PortfolioPosition } from "../../hooks/useFractionPortfolio";
import { useOfferResponse } from "../../hooks/useFractionCheckout";
import {
  useCancelListing,
  useCancelOffer,
  useFractionWallet,
  useMyListings,
  useMyOffers,
  useOpenTrades,
  type FractionOffer,
} from "../../hooks/useFractionMarket";

interface Props {
  onSignIn: () => void;
  onSell: (position: PortfolioPosition) => void;
  onSend: (position: PortfolioPosition) => void;
  onOpenPost: (tokenId: string) => void;
  /**
   * The Market's Mine tab shows this in pieces: 'owned' is what you hold (and
   * offers on it), 'listed' only your open asks. The settlement rail stays on
   * top of both.
   */
  part?: "all" | "owned" | "listed";
  /** Rendered at the top of the scroll, above the rail. */
  header?: React.ReactNode;
  /** Rendered at the end of the scroll. */
  footer?: React.ReactNode;
}

const ORDER_BTN_SLOP = { top: 8, bottom: 8 };

/** One line of a listing or a bid: what, how many, at what price, and a button. */
const OrderRow: React.FC<{
  title: string;
  postNumber?: string | null;
  quantity: number;
  price: number;
  actions: { label: string; icon: IconName; onPress: () => void; pending?: boolean; primary?: boolean }[];
}> = ({ title, postNumber, quantity, price, actions }) => {
  const { t } = useTranslation();
  return (
    <View style={styles.order}>
      <View style={styles.orderMain}>
        <Text style={styles.orderTitle} numberOfLines={1}>
          {title}
        </Text>
        {postNumber && <Text style={styles.orderMeta}>{postNumber}</Text>}
        <View style={styles.inline}>
          <Text style={styles.orderMeta}>{t("fractions.fractionCountDot", { count: quantity })} </Text>
          <DhbCoin size={11} />
          <Text style={styles.orderMeta}> {t("fractions.priceEach", { price })}</Text>
        </View>
      </View>
      {actions.map((a) => (
        <Pressable
          key={a.label}
          onPress={a.onPress}
          disabled={a.pending}
          style={[styles.orderBtn, a.primary && styles.orderBtnPrimary]}
          // The button is about 30pt tall; this takes it to a full-size target.
          hitSlop={ORDER_BTN_SLOP}
          accessibilityRole="button"
          accessibilityLabel={a.label}
        >
          {a.pending ? (
            <ActivityIndicator size="small" color={a.primary ? "#09090B" : "#FFFFFF"} />
          ) : (
            <>
              <Icon name={a.icon} size={13} color={a.primary ? "#09090B" : "#D4D4D8"} />
              <Text style={[styles.orderBtnText, a.primary && styles.orderBtnTextPrimary]}>{a.label}</Text>
            </>
          )}
        </Pressable>
      ))}
    </View>
  );
};

/**
 * An offer aimed at you is dead once you hold none of that post (you sold or
 * sent them all): close it on the market and drop it from the list. Only a
 * real zero read from the chain counts; an unknown balance leaves it open.
 */
function useCloseDeadOffers(
  wallet: string | null | undefined,
  received: FractionOffer[] | undefined,
  reject: ReturnType<typeof useOfferResponse>["reject"],
): Set<string> {
  const [closed, setClosed] = useState<Set<string>>(() => new Set());
  const checked = useRef(new Set<string>());
  const rejectRef = useRef(reject);
  rejectRef.current = reject;
  useEffect(() => {
    if (!wallet || !received?.length) return;
    let live = true;
    for (const o of received) {
      if (checked.current.has(o.id)) continue;
      checked.current.add(o.id);
      void readFractionBalance(wallet, o.token_id, o.chain_id || undefined).then((balance) => {
        if (!live || balance !== 0) return;
        setClosed((prev) => new Set(prev).add(o.id));
        rejectRef.current.mutate({ offerId: o.id, tokenId: o.token_id, quiet: true });
      });
    }
    return () => { live = false; };
  }, [wallet, received]);
  return closed;
}

const PortfolioTab: React.FC<Props> = ({ onSignIn, onSell, onSend, onOpenPost, part = "all", header, footer }) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<any>();
  const wallet = useFractionWallet();
  const portfolio = useFractionPortfolio(wallet, { refreshOnMount: part === "owned", includeWallet: part === "owned" });
  const listings = useMyListings(wallet);
  const offers = useMyOffers(wallet);
  const openTrades = useOpenTrades(wallet);
  const cancelListing = useCancelListing();
  const cancelOffer = useCancelOffer();
  const { accept, reject } = useOfferResponse();
  const closeDeadOffers = useCloseDeadOffers(wallet, offers.data?.received, reject);

  // Fractions of a deleted post stay on-chain, but the post is gone, so the
  // portfolio leaves them out. The ones you hold all of wait under their own
  // chip, where they can be deleted too.
  const allPositions = useMemo(() => portfolio.data || [], [portfolio.data]);
  const positions = useMemo(() => livePositions(allPositions), [allPositions]);
  const deletedPosts = useMemo(() => wholeDeletedPositions(allPositions), [allPositions]);
  const owned = useOwnedFractions(wallet, positions, deletedPosts);

  if (!wallet) {
    return (
      <PageEmpty
        icon="fractions"
        title={t("fractions.signInToSee")}
        action={<KitButton label={t("screens.signIn")} onPress={onSignIn} />}
      />
    );
  }

  const receivedOffers = (offers.data?.received ?? []).filter(
    (o) => !closeDeadOffers.has(o.id) && !hasDeletedPosition(allPositions, o),
  );
  const totalHeld = positions.reduce((sum, p) => sum + p.balance, 0);
  const showOwned = part !== "listed";
  const showListed = part !== "owned";
  const refreshing = portfolio.isRefetching;
  const refresh = () => {
    portfolio.refetch();
    listings.refetch();
    offers.refetch();
    openTrades.refetch();
  };

  return (
    <View style={styles.fill}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 96 }]}
        showsVerticalScrollIndicator={false}
        refreshControl={<DeHubRefreshControl refreshing={refreshing} onRefresh={refresh} tintColor="#fff" />}
      >
        {header}
        {/* Owned: open trades go under the wallet and earnings rows, next to
            the offers you've made, so those two rows always lead. */}
        {part !== "owned" ? (
          <View style={styles.rail}>
            <SettlementRail />
          </View>
        ) : null}

        {/* Every share of post earnings paid for the fractions held here. */}
        {showOwned ? (
        <View style={styles.rail}>
          <Pressable
            onPress={() => navigation.navigate(ScreenNames.FractionEarnings)}
            style={({ pressed }) => [styles.earnings, pressed && styles.earningsPressed]}
            accessibilityRole="button"
          >
            <ThemeIcon icon="fractions" size={28} />
            <View style={styles.earningsMain}>
              <Text style={styles.orderTitle} numberOfLines={1}>{t("fractionEarnings.title", { defaultValue: "Fraction earnings" })}</Text>
              <Text style={styles.orderMeta} numberOfLines={1}>{t("fractionEarnings.portfolioHint", { defaultValue: "Every share of post earnings paid to you" })}</Text>
            </View>
            <Icon name="ChevronRight" size={16} color="#808089" />
          </Pressable>
        </View>
        ) : null}

        {showOwned ? (
        <PageSection
          title={t("fractions.yourFractions")}
          action={
            totalHeld > 0 ? (
              <Text style={styles.headingAside}>
                {totalHeld.toLocaleString()} {t("fractions.acrossPosts", { count: positions.length })}
              </Text>
            ) : undefined
          }
        >
          {portfolio.isLoading ? (
            <View style={styles.loader}>
              <DeHubLoader size={48} />
            </View>
          ) : portfolio.isError && allPositions.length === 0 ? (
            // A failed lookup is not "you hold nothing". Gated on an empty list so
            // a failed background refetch keeps the cached holdings on screen.
            <View style={styles.emptyBox}>
              <Icon name="WifiOff" size={30} color="#3F3F46" />
              <Text style={styles.emptyText}>{t("fractions.loadFailed")}</Text>
              <Pressable
                onPress={() => portfolio.refetch()}
                disabled={portfolio.isFetching}
                style={[styles.retry, portfolio.isFetching && styles.retryBusy]}
                accessibilityRole="button"
              >
                <Text style={styles.retryText}>{t("common.retry")}</Text>
              </Pressable>
            </View>
          ) : positions.length + deletedPosts.length === 0 ? (
            <View style={styles.emptyBox}>
              <Icon name="Image" size={30} color="#3F3F46" />
              <Text style={styles.emptyText}>{t("fractions.noneHeldYet")}</Text>
              <Text style={styles.emptyHint}>{t("fractions.noneHeldHint")}</Text>
            </View>
          ) : (
            <OwnedFractions owned={owned} onOpen={onOpenPost} onSell={onSell} onSend={onSend} />
          )}
        </PageSection>
        ) : null}

        {showListed && !!listings.data?.length && (
          <PageSection title={t("fractions.listedForSale")}>
            <View style={styles.section}>
            {listings.data.map((l) => (
              <OrderRow
                key={l.id}
                title={l.post_title?.trim() || t("fractions.postNumber", { id: l.token_id })}
                postNumber={fractionPostNumber(l.post_title, l.token_id)}
                quantity={l.quantity - l.filled_quantity}
                price={l.price_per_fraction}
                actions={[
                  {
                    label: t("fractions.cancel"),
                    icon: "X",
                    pending: cancelListing.isPending && cancelListing.variables?.listingId === l.id,
                    onPress: () =>
                      cancelListing
                        .mutateAsync({ listingId: l.id, tokenId: l.token_id })
                        .then(() => toastSuccess(t("fractions.listingCancelled")))
                        .catch((err) => toastError(err, t("fractions.cancelFailed"))),
                  },
                ]}
              />
            ))}
            </View>
          </PageSection>
        )}

        {part === "owned" ? (
          <View style={styles.rail}>
            <SettlementRail />
          </View>
        ) : null}

        {showOwned && !!offers.data?.made.length && (
          <PageSection title={t("fractions.offersYouMade")}>
            <View style={styles.section}>
            {offers.data.made.map((o) => (
              <OrderRow
                key={o.id}
                title={t("fractions.postNumber", { id: o.token_id })}
                quantity={o.quantity}
                price={o.price_per_fraction}
                actions={[
                  {
                    label: t("fractions.withdraw"),
                    icon: "X",
                    pending: cancelOffer.isPending && cancelOffer.variables?.offerId === o.id,
                    onPress: () =>
                      cancelOffer
                        .mutateAsync({ offerId: o.id, tokenId: o.token_id })
                        .then(() => toastSuccess(t("fractions.offerWithdrawn")))
                        .catch((err) => toastError(err, t("fractions.withdrawFailed"))),
                  },
                ]}
              />
            ))}
            </View>
          </PageSection>
        )}

        {showOwned && !!receivedOffers.length && (
          <PageSection title={t("fractions.offersForYourFractions")}>
            <View style={styles.section}>
            {receivedOffers.map((o) => (
              <OrderRow
                key={o.id}
                title={t("fractions.postNumber", { id: o.token_id })}
                quantity={o.quantity}
                price={o.price_per_fraction}
                actions={[
                  {
                    label: t("fractions.reject"),
                    icon: "X",
                    pending: reject.isPending && reject.variables?.offerId === o.id,
                    onPress: () => reject.mutate({ offerId: o.id, tokenId: o.token_id }),
                  },
                  {
                    label: t("fractions.acceptOffer"),
                    icon: "Send",
                    primary: true,
                    pending: accept.isPending && accept.variables?.id === o.id,
                    onPress: () => accept.mutate(o),
                  },
                ]}
              />
            ))}
            </View>
          </PageSection>
        )}
        {footer}
      </ScrollView>
      {showOwned ? <OwnedFractionsBar owned={owned} listings={listings.data ?? []} bottom={insets.bottom + 16} /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: {},
  rail: { paddingHorizontal: 16 },
  section: { gap: 8 },
  sectionHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 },
  heading: { color: "#A1A1AA", fontSize: 13, fontWeight: "600" },
  headingAside: { color: "#52525B", fontSize: 11.5 },
  loader: { alignItems: "center", paddingVertical: 32 },
  emptyBox: {
    alignItems: "center",
    gap: 6,
    paddingVertical: 28,
    paddingHorizontal: 20,
  },
  center: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, paddingHorizontal: 32, paddingBottom: 80 },
  emptyText: { color: "#A1A1AA", fontSize: 13, textAlign: "center" },
  emptyHint: { color: "#808089", fontSize: 12, textAlign: "center" },
  signIn: { paddingHorizontal: 18, paddingVertical: 9, borderRadius: 12, backgroundColor: "#F4F4F5" },
  signInText: { color: "#09090B", fontSize: 13, fontWeight: "700" },
  retry: { marginTop: 6, paddingHorizontal: 16, paddingVertical: 8, borderRadius: 10, backgroundColor: "rgba(255,255,255,0.08)" },
  retryBusy: { opacity: 0.5 },
  retryText: { color: "#F4F4F5", fontSize: 13, fontWeight: "600" },

  earnings: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
  },
  earningsPressed: { opacity: 0.85 },
  earningsMain: { flex: 1, minWidth: 0, gap: 2 },
  order: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
  },
  orderMain: { flex: 1, minWidth: 0, gap: 3 },
  orderTitle: { color: "#FFFFFF", fontSize: 13.5, fontWeight: "600" },
  inline: { flexDirection: "row", alignItems: "center", flexWrap: "wrap" },
  orderMeta: { color: "#A1A1AA", fontSize: 11.5 },
  orderBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: "rgba(255,255,255,0.08)",
    flexShrink: 0,
  },
  orderBtnPrimary: { backgroundColor: "#F4F4F5" },
  orderBtnText: { color: "#D4D4D8", fontSize: 12, fontWeight: "600", flexShrink: 0 },
  orderBtnTextPrimary: { color: "#09090B" },
});

export default PortfolioTab;
