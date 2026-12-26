/**
 * Buy part or all of a listing.
 *
 * The amount is quoted server-side on every quantity change and the payment is
 * verified server-side before a trade row exists — nothing computed here is
 * signed. The settlement note is not decoration: the fractions do not arrive
 * in the same transaction as the payment, and the buyer has to know that
 * before they pay, not after.
 */
import { fractionPostNumber } from "../../libs/fractionPostNumber";
import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { cdnImage } from "../../libs/cdnImage";
import { useTranslation } from "react-i18next";
import { DhbCoin } from "../common/DhbCoin";
import SellerTrustBadge from "./SellerTrustBadge";
import { FractionSheet, Note, Panel, PanelRow, PrimaryButton, QuantityPicker, sheetStyles } from "./SheetParts";
import { fmt } from "./fractionFormat";
import { useFractionPurchaseGuard } from "../../hooks/useFractionPurchaseGuard";
import { useFractionPurchase } from "../../hooks/useFractionCheckout";
import {
  TOTAL_FRACTIONS,
  useFractionWallet,
  useSellerStats,
  type FractionListing,
} from "../../hooks/useFractionMarket";
import { useTokenPrices } from "../../hooks/useStores";
import { PersonName } from "../../components/common/PersonName";
import { errorLine } from "../../libs/friendly-error";

interface Props {
  listing: FractionListing | null;
  onClose: () => void;
  onSignIn: () => void;
  onMakeOffer: (listing: FractionListing) => void;
  /** Opens the post being sold, so buyers can watch, look or listen first. */
  onOpenPost?: (listing: FractionListing) => void;
}

const BuyFractionSheet: React.FC<Props> = ({ listing, onClose, onSignIn, onMakeOffer, onOpenPost }) => {
  const { t } = useTranslation();
  const wallet = useFractionWallet();
  const [quantity, setQuantity] = useState(1);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const { getQuote, buy, claim } = useFractionPurchase();
  const { data: sellerStats } = useSellerStats(listing?.seller_address);
  const { data: prices } = useTokenPrices();
  const dhbUsd = prices?.DHB ?? 0;

  const { available, checking, quote, setQuote, canSubmit, submit } =
    useFractionPurchaseGuard(listing, wallet, quantity);
  const busy = checking || buy.isPending || claim.isPending;
  const isMine = !!wallet && wallet === listing?.seller_address.toLowerCase();
  // A price-0 listing is a giveaway: Claim, and the owner approves it.
  const free = Number(listing?.price_per_fraction) === 0;

  useEffect(() => {
    if (!listing) return;
    setQuantity(Math.max(1, listing.quantity - listing.filled_quantity));
    setQuoteError(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listing?.id]);

  // Re-quote once the quantity settles. Quoting needs a Riftn token, so a
  // signed-out buyer sees the asking price off the listing and Buy opens
  // sign-in instead.
  useEffect(() => {
    if (!listing || !wallet || isMine || quantity < 1 || quantity > available) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      getQuote
        .mutateAsync({ listingId: listing.id, quantity })
        .then((q) => {
          if (!cancelled) {
            setQuote(q);
            setQuoteError(null);
          }
        })
        .catch((err: Error) => {
          if (!cancelled) {
            setQuote(null);
            setQuoteError(errorLine(err));
          }
        });
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // getQuote is a fresh mutation object each render; keying on the inputs is
    // what stops this re-firing forever.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listing?.id, listing?.price_per_fraction, quantity, available, wallet, isMine]);

  useEffect(() => {
    if (available > 0 && quantity > available) setQuantity(available);
  }, [available, quantity, setQuantity]);

  if (!listing) return null;

  const sharePct = (quantity / TOTAL_FRACTIONS) * 100;
  const total = quote?.dhbAmount ?? quantity * listing.price_per_fraction;

  const handleBuy = async () => {
    if (busy || isMine || !available) return;
    if (!wallet) return onSignIn();
    const done = await submit(q => free
      ? claim.mutateAsync({ listingId: listing.id, quantity })
      : buy.mutateAsync(q)).catch(() => false);
    if (done) onClose();
  };

  const label = busy
    ? free ? t("fractions.claiming") : t("fractions.paying")
    : isMine
      ? t("fractions.ownListing")
      : !wallet
        ? free ? t("fractions.signInToClaim") : t("fractions.signInToBuy")
        : free
          ? t("fractions.claimNFree", { count: quantity })
          : t("fractions.buyForTotal", { quantity, total: fmt(total) });

  const postNumber = fractionPostNumber(listing.post_title, listing.token_id);
  return (
    <FractionSheet
      visible={!!listing}
      onClose={onClose}
      busy={busy}
      title={listing.post_title?.trim() || t("fractions.postNumber", { id: listing.token_id })}
    >
      {!onOpenPost && postNumber && <Text style={styles.postNumber}>{postNumber}</Text>}
      {onOpenPost && (
        <Pressable
          accessibilityRole="button"
          onPress={() => onOpenPost(listing)}
          style={({ pressed }) => [styles.postRow, pressed && { opacity: 0.8 }]}
        >
          <View style={styles.postInner}>
            {listing.post_image_url ? (
              <Image source={{ uri: cdnImage(listing.post_image_url, { width: 56 }) }} style={styles.postThumb} contentFit="cover" />
            ) : (
              <View style={styles.postThumb} />
            )}
            <View style={styles.postLabel}>
              {postNumber && (
                <>
                  <Text style={styles.postTitle} numberOfLines={1}>{listing.post_title?.trim()}</Text>
                  <Text style={styles.postNumber}>{postNumber}</Text>
                </>
              )}
            </View>
            <View style={styles.viewPill}>
              <Text style={styles.viewPillText}>{t("converter.viewPost")}</Text>
            </View>
          </View>
        </Pressable>
      )}

      <QuantityPicker
        label={t("fractions.howMany")}
        hint={t("fractions.availableCount", { count: available })}
        value={quantity}
        max={available}
        onChange={(n) => {
          setQuote(null);
          setQuantity(n);
        }}
        disabled={isMine || busy || !available}
      />

      <Panel>
        <PanelRow label={t("fractions.seller")}>
          <Text style={sheetStyles.value}><PersonName address={listing.seller_address} /></Text>
          <SellerTrustBadge stats={sellerStats} compact />
        </PanelRow>
        <PanelRow label={t("fractions.pricePerFraction")}>
          {free ? (
            <Text style={sheetStyles.value}>{t("fractions.freeBadge")}</Text>
          ) : (
            <>
              <Text style={sheetStyles.value}>{fmt(listing.price_per_fraction, 4)}</Text>
              <DhbCoin size={13} />
            </>
          )}
        </PanelRow>
        <PanelRow label={t("fractions.shareOfPost")}>
          <Text style={sheetStyles.value}>{sharePct.toFixed(1)}%</Text>
        </PanelRow>
        <PanelRow label={t("fractions.total")} strong>
          {free ? (
            <Text style={sheetStyles.valueStrong}>{t("fractions.freeBadge")}</Text>
          ) : (
            <>
              <DhbCoin size={15} />
              <Text style={sheetStyles.valueStrong}>{fmt(total)}</Text>
            </>
          )}
        </PanelRow>
        {dhbUsd > 0 && !free && <Text style={sheetStyles.sub}>≈ ${fmt(total * dhbUsd)}</Text>}
      </Panel>

      <Note
        text={free
          ? t("fractions.claimNote")
          : quote?.payWithTokens
            ? t("fractions.tokensSettlementNote")
            : t("fractions.settlementNote", { hours: quote?.settleWindowHours ?? 24 })}
      />
      {quote?.paymentsFrozen && <Note warn text={t("fractions.paymentsFrozen")} />}
      {!!quote && quote.sellerBalance !== null && quote.sellerBalance < quantity && (
        <Note warn text={t("fractions.sellerOnlyHolds", { count: quote.sellerBalance })} />
      )}
      {!!quoteError && <Note warn text={quoteError} />}

      <PrimaryButton
        label={label}
        icon={free ? "Gift" : "ShoppingCart"}
        onPress={handleBuy}
        loading={busy}
        disabled={isMine || busy || !available || (!!wallet && !canSubmit)}
      />
      {!isMine && !free && (
        <PrimaryButton
          secondary
          icon="HandCoins"
          label={t("fractions.makeAnOfferAction")}
          disabled={busy || !available}
          onPress={() => (wallet ? onMakeOffer(listing) : onSignIn())}
        />
      )}
    </FractionSheet>
  );
};

const styles = StyleSheet.create({
  postRow: { borderRadius: 16 },
  postInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    backgroundColor: "rgba(255,255,255,0.05)",
  },
  postThumb: { width: 56, height: 56, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.10)" },
  postLabel: { flex: 1, minWidth: 0 },
  postTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  postNumber: { color: "#A1A1AA", fontSize: 12 },
  viewPill: { borderRadius: 12, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: "rgba(255,255,255,0.12)" },
  viewPillText: { color: "#FFFFFF", fontSize: 12, fontWeight: "700" },
});

export default BuyFractionSheet;
