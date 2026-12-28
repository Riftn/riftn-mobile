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
import LoadErrorState from "../ui/LoadErrorState";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable, ScrollView, ActivityIndicator } from "react-native";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon, { type IconName } from "../ui/Icon";
import { DhbCoin } from "../common/DhbCoin";
import { DeHubLoader } from "../DeHubLoader";
import { DeHubRefreshControl } from "../Feed/DeHubRefreshControl";
import SettlementRail from "./SettlementRail";
import { KitButton, PageEmpty, PageSection, useSideGap } from "../page/PageKit";
import { OwnedFractions, OwnedFractionsBar, useOwnedFractions } from "./OwnedFractions";
import { useMyNftAsks } from "../../hooks/useMyNftAsks";
import { postAsks } from "../../libs/my-asks";
import { STREAM_COLLECTION_CONTRACT_ADDRESSES } from "../../config/web3.constants";
import { toastError, toastSuccess } from "../../libs/toast";
import { offersToAnswer } from "../../libs/fractionOffersToAnswer";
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
import EmptyArt from "../ui/EmptyArt";

interface Props {
  onSignIn: () => void;
  onSell: (position: PortfolioPosition) => void;
  onSend: (position: PortfolioPosition) => void;
  onOpenPost: (tokenId: string) => void;
  /**
   * Shown in pieces. My collection: 'owned' is what you hold (and offers on
   * it), 'listed' your open asks and offers to answer. Fractions: 'sell' is what you hold, to pick
   * something to sell; 'orders' your asks and every open offer.
   */
  part: "owned" | "sell" | "listed" | "orders";
  /** What 'listed' says with nothing in it. */
  empty?: React.ReactNode;
}

const ORDER_BTN_SLOP = { top: 8, bottom: 8 };

/** One line of a listing or a bid: what, how many, at what price, and a button. */
const OrderRow: React.FC<{
  title: string;
  postNumber?: string | null;
  quantity: number;
  price: number;
  /** Opens the post the offer is on. */
  onOpen?: () => void;
  actions: { label: string; icon: IconName; onPress: () => void; pending?: boolean; primary?: boolean }[];
}> = ({ title, postNumber, quantity, price, onOpen, actions }) => {
  const { t } = useTranslation();
  return (
    <View style={styles.order}>
      <Pressable style={styles.orderMain} onPress={onOpen} disabled={!onOpen} accessibilityRole={onOpen ? "button" : undefined}>
        <Text style={styles.orderTitle} numberOfLines={1}>
          {title}
        </Text>
        {postNumber && <Text style={styles.orderMeta}>{postNumber}</Text>}
        <View style={styles.inline}>
          <Text style={styles.orderMeta}>{t("fractions.fractionCountDot", { count: quantity })} </Text>
          <DhbCoin size={11} />
          <Text style={styles.orderMeta}> {t("fractions.priceEach", { price })}</Text>
        </View>
      </Pressable>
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

const PortfolioTab: React.FC<Props> = ({ onSignIn, onSell, onSend, onOpenPost, part, empty }) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const side = useSideGap();
  const wallet = useFractionWallet();
  const held = part === "owned" || part === "sell";
  const portfolio = useFractionPortfolio(wallet, { refreshOnMount: held, includeWallet: !!wallet });
  const listings = useMyListings(wallet);
  const { asks } = useMyNftAsks(wallet, !!wallet && held);
  const nftPrices = useMemo(() => postAsks(asks, STREAM_COLLECTION_CONTRACT_ADDRESSES), [asks]);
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
  const owned = useOwnedFractions(wallet, positions, deletedPosts, listings.data, nftPrices);

  if (!wallet) {
    return (
      <PageEmpty
        icon="fractions"
        title={t("fractions.signInToSee")}
        action={<KitButton label={t("screens.signIn")} onPress={onSignIn} />}
      />
    );
  }

  const receivedOffers = offersToAnswer(offers.data, allPositions, wallet).filter(
    (o) => !closeDeadOffers.has(o.id) && !hasDeletedPosition(allPositions, o),
  );
  const postTitle = (tokenId: string) =>
    positions.find((p) => String(p.tokenId) === String(tokenId))?.title?.trim() || t("fractions.postNumber", { id: tokenId });
  const totalHeld = positions.reduce((sum, p) => sum + p.balance, 0);
  const showListed = part === "listed" || part === "orders";
  const showOffers = part === "owned" || part === "orders";
  const noOrders = !listings.data?.length && !offers.data?.made.length && !receivedOffers.length;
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
        <View style={{ paddingHorizontal: side }}>
          <SettlementRail />
        </View>

        {/* Offers waiting for your answer come first */}
        {part !== "sell" && !!receivedOffers.length && (
          <PageSection title={t("fractions.offersForYourFractions")}>
            <View style={styles.section}>
            {receivedOffers.map((o) => (
              <OrderRow
                key={o.id}
                title={postTitle(o.token_id)}
                onOpen={() => onOpenPost(o.token_id)}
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

        {held ? (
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
            <PageContentSkeleton section shape="tiles" count={4} style={{ paddingVertical: 12 }} />
          ) : portfolio.isError && allPositions.length === 0 ? (
            // A failed lookup is not "you hold nothing". Gated on an empty list so
            // a failed background refetch keeps the cached holdings on screen.
            <LoadErrorState compact onRetry={portfolio.refetch} />
          ) : positions.length + deletedPosts.length === 0 ? (
            <View style={styles.emptyBox}>
              <EmptyArt icon="fractions" />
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

        {showOffers && !!offers.data?.made.length && (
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

        {part === "listed" && !listings.data?.length && !receivedOffers.length ? empty : null}
        {part === "orders" && noOrders && !listings.isLoading && !offers.isLoading ? (
          <PageEmpty icon="stores" title={t("fractions.noOpenOrders", { defaultValue: "No open listings or offers" })} />
        ) : null}
      </ScrollView>
      {held ? <OwnedFractionsBar owned={owned} listings={listings.data ?? []} bottom={insets.bottom + 16} /> : null}
    </View>
  );
};

const styles = StyleSheet.create({
  fill: { flex: 1 },
  content: {},
  section: { gap: 8 },
  sectionHead: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: 8 },
  heading: { color: "#A1A1AA", fontSize: 13, fontWeight: "600" },
  headingAside: { color: "#52525B", fontSize: 11.5 },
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
