/**
 * BuyUsernameSheet
 * ================
 * The handle, what it costs, what you give up, and one button.
 *
 * "What you give up" is the part that is easy to leave out and must not be:
 * buying a handle **replaces** the one you are wearing, and nobody should
 * discover that after paying. The sheet says the old name out loud, next to
 * the new one, above the button.
 *
 * The price is quoted by the server every time this opens — a listing can sit
 * in the grid for days and the seller can reprice it. Nothing here computes an
 * amount, which is the one thing web's Stores drawer had to be rewritten to
 * stop doing.
 */
import { appLocale } from "../../libs/date.util";
import { DhbCoin } from "../common/DhbCoin";
import React, { useEffect, useRef, useState } from "react";
import { View, Text, StyleSheet, Pressable, ActivityIndicator } from "react-native";
import { shareWithRef } from "../../libs/shareRef";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import Icon from "../ui/Icon";
import { ShareLinks } from "../../navigation/linking.config";
import { useBuyUsername } from "../../hooks/useUsernameMarket";
import { useTokenCheckout } from "../../hooks/useTokenCheckout";
import { DIGITAL_PURCHASES_ENABLED } from "../../config/storefront";
import { TokenPayRows } from "../Subscription/TokenPayRows";
import { useTokenTopUp } from "../Wallet/useTokenTopUp";
import { ChainId } from "../../config/constants";
import type { UsernameListing, UsernameQuote } from "../../services/username-market.service";

interface Props {
  listing: UsernameListing | null;
  visible: boolean;
  onClose: () => void;
  isAuthed: boolean;
  onSignIn: () => void;
}

const CHAIN_NAMES: Record<number, string> = {
  [ChainId.BASE_MAINNET]: "Base",
  [ChainId.BSC_MAINNET]: "BNB Chain",
};

const BuyUsernameSheet: React.FC<Props> = ({ listing, visible, onClose, isAuthed, onSignIn }) => {
  const { t } = useTranslation();
  const [quote, setQuote] = useState<UsernameQuote | null>(null);
  const tokenPay = useTokenCheckout(quote?.priceDhb ?? 0, visible, "markets");
  const topUp = useTokenTopUp(onClose);
  const { getQuote, buy, stage, activeChainId, canPayHere: chainOk, myAddress } = useBuyUsername(tokenPay.on);
  const canPayHere = tokenPay.on || chainOk;
  const paying = useRef(false);
  paying.current = buy.isPending;
  const [quoteError, setQuoteError] = useState<string | null>(null);

  const isOwn = !!myAddress && myAddress === listing?.seller.address.toLowerCase();
  const listingId = listing?.id;
  // Quoting needs a Riftn token, so a signed-out browser would only get a 401.
  // They see the asking price off the card and Buy opens sign-in; the quote
  // fetches on its own once they are in, because this flips with it.
  const canQuote = visible && !!listingId && isAuthed && !isOwn;

  useEffect(() => {
    if (!canQuote) {
      setQuote(null);
      setQuoteError(null);
      return;
    }
    let cancelled = false;
    setQuote(null);
    setQuoteError(null);
    getQuote
      .mutateAsync(listingId!)
      .then((q) => {
        if (!cancelled) setQuote(q);
      })
      .catch((err: Error) => {
        if (!cancelled) setQuoteError(err.message);
      });
    const interval = setInterval(() => {
      if (paying.current) return;
      getQuote.mutateAsync(listingId!).then(q => {
        if (!cancelled && !paying.current) setQuote(q);
      }).catch((err: Error) => { if (!cancelled) setQuoteError(err.message); });
    }, 30_000);
    return () => { cancelled = true; clearInterval(interval); };
    // getQuote is a fresh mutation object each render; keying on the listing is
    // what stops this re-firing forever.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canQuote, listingId]);

  if (!listing) return null;

  const busy = stage === "quoting" || stage === "paying" || stage === "confirming";
  const priceDhb = quote?.priceDhb ?? listing.priceDhb;
  const priceUsd = quote?.priceUsd ?? listing.priceUsd;

  const handleBuy = async () => {
    if (!isAuthed) return onSignIn();
    if (tokenPay.short) return topUp.open();
    if (!quote) return;
    const fresh = await getQuote.mutateAsync(quote.listingId).catch((err: Error) => { setQuoteError(err.message); return null; });
    if (!fresh) return;
    setQuote(fresh);
    if (fresh.priceDhb !== quote.priceDhb || fresh.priceUsd !== quote.priceUsd) {
      setQuoteError(t('usernames.priceUpdated', 'Price updated. Review the amount and tap Buy again.'));
      return;
    }
    setQuoteError(null);
    const result = await buy.mutateAsync(fresh).catch(() => null);
    if (result && !result.pending) onClose();
  };

  const handleShare = () => {
    const url = ShareLinks.usernameListing(listing.username);
    void shareWithRef({
      message: `${t("usernames.shareMessage", { handle: listing.username })}\n${url}`,
      url,
    });
  };

  const buttonLabel = () => {
    if (stage === "paying") return t("upload.stageConfirming");
    if (stage === "confirming") return t("usernames.confirmingOnChain");
    if (!isAuthed) return t("usernames.signInToBuy");
    if (tokenPay.short) return t("badgeShowcase.buyTokens");
    return t("usernames.buyHandle", { handle: listing.username });
  };

  return (
    <>
    <GlassModal
      visible={visible && !topUp.showing}
      onClose={() => {
        if (!busy) onClose();
      }}
      presentation="bottom" dragFromContent
      dismissible={!busy}
      maxHeight="86%"
    >
      <View style={styles.sheet}>
        <View style={styles.grabber} />

        <SheetScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.body}>
          <Text style={styles.handle}>
            <Text style={styles.at}>@</Text>
            {listing.username}
          </Text>

          {!!listing.description && <Text style={styles.desc}>{listing.description}</Text>}

          {/* Price */}
          <View style={styles.panel}>
            <Text style={styles.panelLabel}>{t("usernames.askingPrice")}</Text>
            <Text style={styles.price}>
              ${priceUsd.toLocaleString(appLocale(), { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </Text>
            <Text style={styles.panelHint}>
              <DhbCoin size={14} /> {priceDhb.toLocaleString(appLocale(), { maximumFractionDigits: 6 })}
              {tokenPay.on ? null : ` · ${t('usernames.tokensPaidToSeller', 'Paid directly to the seller')}`}
            </Text>
          </View>

          {/* Where the name goes, said out loud.
              Buying does not rename you: the name lands in your usernames and
              you keep wearing the one you have until you switch. Only an
              account with no handle at all is moved onto it. */}
          {!!quote && !!quote.currentUsername && (
            <View style={styles.panel}>
              <Text style={styles.panelLabel}>{t("usernames.addedToYourUsernames")}</Text>
              <Text style={styles.swapNew} numberOfLines={1}>
                @{quote.username}
              </Text>
              <Text style={styles.panelHint}>
                {t("usernames.boughtNameGoesToVault", { handle: quote.username, current: quote.currentUsername })}
              </Text>
            </View>
          )}
          {!!quote && !quote.currentUsername && (
            <View style={styles.panel}>
              <Text style={styles.panelLabel}>{t("usernames.yourHandleChanges")}</Text>
              <View style={styles.swapRow}>
                <Text style={styles.swapOld} numberOfLines={1}>
                  @—
                </Text>
                <Icon name="ArrowRight" size={14} color="#52525B" />
                <Text style={styles.swapNew} numberOfLines={1}>
                  @{quote.username}
                </Text>
              </View>
              <Text style={styles.panelHint}>
                {t("usernames.swapHintNoChange")}
              </Text>
            </View>
          )}

          {/* Network. Switching is a full re-auth on this app, so this reports
              the chain the buyer is already on rather than offering a picker. */}
          {tokenPay.on && !!quote && !isOwn && (
            <TokenPayRows
              cost={quote.priceDhb}
              balance={tokenPay.balance}
              style={[styles.panel, styles.payRows]}
              note={t(tokenPay.short ? "appTokens.errorInsufficient" : "tokenHold.username")}
            />
          )}
          {isAuthed && !tokenPay.on && (
            <View style={styles.networkRow}>
              <Icon name={canPayHere ? "Check" : "TriangleAlert"} size={14} color={canPayHere ? "#F4F4F5" : "#D4D4D8"} />
              <Text style={canPayHere ? styles.networkText : styles.networkWarn}>
                {canPayHere
                  ? t("usernames.payingOn", { chain: CHAIN_NAMES[activeChainId] || `chain ${activeChainId}` })
                  : t("usernames.wrongChain")}
              </Text>
            </View>
          )}

          {!!quoteError && <Text style={styles.error}>{quoteError}</Text>}

          {isOwn && <Text style={styles.ownNote}>{t("usernames.ownListing")}</Text>}

          <View style={styles.actions}>
            <Pressable
              onPress={handleBuy}
              disabled={isOwn || busy || (isAuthed && (!quote || !canPayHere))}
              style={[
                styles.buyBtn,
                (isOwn || busy || (isAuthed && (!quote || !canPayHere))) && styles.buyBtnDisabled,
              ]}
            >
              {busy && <ActivityIndicator size="small" color="#09090B" />}
              <Text style={styles.buyText}>{buttonLabel()}</Text>
            </Pressable>
            <Pressable
              onPress={handleShare}
              disabled={busy}
              style={styles.shareBtn}
              accessibilityRole="button"
              accessibilityLabel={t("usernames.shareListing")}
            >
              <Icon name="Share2" size={17} color="#E4E4E7" />
            </Pressable>
          </View>

          {tokenPay.on ? (
            !tokenPay.short && !isOwn && DIGITAL_PURCHASES_ENABLED ? (
              <Pressable accessibilityRole="button" onPress={topUp.open} disabled={busy} style={styles.otherPay}>
                <Text style={styles.otherPayText}>{t("agents.fee.otherCurrencies")}</Text>
              </Pressable>
            ) : null
          ) : (
            <View style={styles.assuranceRow}>
              <Icon name="ShieldCheck" size={13} color="#808089" />
              <Text style={styles.assurance}>{t("usernames.assurance")}</Text>
            </View>
          )}
        </SheetScrollView>
      </View>
    </GlassModal>
    {topUp.sheet}
    </>
  );
};

const styles = StyleSheet.create({
  sheet: { paddingTop: 8 },
  grabber: {
    alignSelf: "center",
    width: 38,
    height: 4,
    borderRadius: 999,
    backgroundColor: "rgba(255,255,255,0.22)",
    marginBottom: 12,
  },
  body: { paddingHorizontal: 18, paddingBottom: 22, gap: 14 },

  handle: { color: "#FFFFFF", fontSize: 24, fontWeight: "700", flexShrink: 0 },
  at: { color: "#808089" },
  desc: { color: "#D4D4D8", fontSize: 13, lineHeight: 19 },

  panel: {
    borderRadius: 14,
    padding: 14,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    gap: 5,
  },
  panelLabel: { color: "#808089", fontSize: 11, fontWeight: "600" },
  panelHint: { color: "#808089", fontSize: 11, lineHeight: 16 },
  price: { color: "#FFFFFF", fontSize: 26, fontWeight: "700", flexShrink: 0 },
  priceUnit: { color: "#808089", fontSize: 14, fontWeight: "500" },

  swapRow: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 2 },
  // Not struck through: the buyer keeps this name, so crossing it out would
  // say the one thing about this screen that is no longer true.
  swapOld: { color: "#A1A1AA", fontSize: 14, flexShrink: 1 },
  swapNew: { color: "#FFFFFF", fontSize: 14, fontWeight: "700", flexShrink: 1 },

  networkRow: { flexDirection: "row", alignItems: "center", gap: 7 },
  networkText: { color: "#A1A1AA", fontSize: 12, flex: 1 },
  networkWarn: { color: "#D4D4D8", fontSize: 12, flex: 1 },

  error: { color: "#F4F4F5", fontSize: 12.5, lineHeight: 18 },
  ownNote: { color: "#A1A1AA", fontSize: 12.5, lineHeight: 18 },

  actions: { flexDirection: "row", alignItems: "center", gap: 10 },
  buyBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 12,
    backgroundColor: "#F4F4F5",
  },
  shareBtn: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  buyBtnDisabled: { opacity: 0.45 },
  // The accent is near-white, so its foreground has to be the near-black —
  // white-on-white is the classic miss on this palette.
  buyText: { color: "#09090B", fontSize: 15, fontWeight: "700", flexShrink: 0 },

  payRows: { gap: 10 },
  otherPay: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  otherPayText: { color: "#D4D4D8", fontSize: 14, fontWeight: "600" },
  assuranceRow: { flexDirection: "row", alignItems: "flex-start", gap: 7 },
  assurance: { flex: 1, color: "#808089", fontSize: 11, lineHeight: 16 },
});

export default BuyUsernameSheet;
