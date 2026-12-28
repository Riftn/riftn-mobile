/**
 * Whole-post sale: all 1,000 fractions of a post sold as one lot, paid in
 * tokens, at a fixed price or in an auction of 24h / 3 days / 7 days with an
 * optional Buy now. Mirrors web src/components/app/fractions/WholeSaleDrawer.tsx.
 *
 * Bids are held from the bidder's token balance, the one outbid gets theirs
 * back at once, and the seller is paid only after the winner holds all 1,000
 * fractions (48h to send them, otherwise refund). The server decides every
 * number; this file only shows them.
 */
import { FractionPostNumber } from "./FractionPostNumber";
import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { DhbCoin } from "../common/DhbCoin";
import { PersonName } from "../common/PersonName";
import Icon from "../ui/Icon";
import { FractionSheet, Note, NumberField, Panel, PanelRow, PrimaryButton, sheetStyles } from "./SheetParts";
import { fmt } from "./fractionFormat";
import { cdnImage } from "../../libs/cdnImage";
import { toastError, toastInfo, toastSuccess } from "../../libs/toast";
import { useFractionWallet } from "../../hooks/useFractionMarket";
import { shortLeft, timeLeft, useInvalidateWholeSales, useWholeSale } from "../../hooks/useWholeSales";
import { bidWholeSale, cancelWholeSale, checkWholeSale, createWholeSale, type WholeSale } from "../../services/whole-sales.service";
import type { PostSnapshot } from "../../hooks/useFractionCheckout";
import SendFractionsSheet, { type SendTarget } from "./SendFractionsSheet";

/** Price people see on a tile: top bid, else start price, else Buy now. */
export function wholeSalePrice(sale: WholeSale): string | null {
  return sale.topBid ?? sale.startPrice ?? sale.buyNowPrice;
}

export const fmtTokens = (v: string | number | null | undefined) => fmt(Number(v ?? 0));

function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

// ---------------------------------------------------------------------------
// Buyer + seller sheet
// ---------------------------------------------------------------------------

interface Props {
  sale: WholeSale | null;
  onClose: () => void;
}

const WholeSaleSheet: React.FC<Props> = ({ sale: initial, onClose }) => {
  const { t } = useTranslation();
  const me = useFractionWallet();
  const invalidate = useInvalidateWholeSales();
  const { data } = useWholeSale(initial ? initial.id : null, initial);
  const sale = data ?? initial;
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState<"bid" | "buy" | "cancel" | "check" | null>(null);
  const [sending, setSending] = useState<SendTarget | null>(null);
  const live = sale?.status === "live";
  const now = useNow(!!sale && (live || sale.status === "won"));

  useEffect(() => {
    if (sale?.minNextBid) setAmount(String(Number(sale.minNextBid)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sale?.id, sale?.minNextBid]);

  if (!sale) return null;

  const isSeller = !!me && sale.seller.toLowerCase() === me;
  const isTop = !!me && sale.topBidder?.toLowerCase() === me;
  const isWinner = !!me && sale.winner?.toLowerCase() === me;
  const auction = sale.mode === "auction";
  const ended = auction && timeLeft(sale.endsAt, now).done;
  const typed = parseFloat(amount) || 0;
  const minBid = Number(sale.minNextBid ?? 0);

  const run = async (kind: "bid" | "buy") => {
    setBusy(kind);
    try {
      const res = await bidWholeSale(sale.id, kind === "buy" ? { buyNow: true } : { amount: String(typed) });
      invalidate();
      toastSuccess(res.won
        ? t("wholeSale.wonToast", { defaultValue: "It's yours. The seller has 48h to send the 1,000 fractions." })
        : t("wholeSale.bidToast", { amount: fmtTokens(res.amount), defaultValue: "Bid placed: {{amount}} tokens" }));
    } catch (err) {
      toastError(err, t("wholeSale.bidFailed", { defaultValue: "Could not place the bid" }));
    } finally {
      setBusy(null);
    }
  };

  const cancel = async () => {
    setBusy("cancel");
    try {
      await cancelWholeSale(sale.id);
      invalidate();
      toastSuccess(t("wholeSale.cancelled", { defaultValue: "Sale cancelled" }));
      onClose();
    } catch (err) {
      toastError(err, t("wholeSale.cancelFailed", { defaultValue: "Could not cancel" }));
    } finally {
      setBusy(null);
    }
  };

  const check = async () => {
    setBusy("check");
    try {
      const res = await checkWholeSale(sale.id);
      invalidate();
      if (res.status === "paid") toastSuccess(t("wholeSale.paidToast", { defaultValue: "Delivered. The tokens are in your balance." }));
      else toastInfo(t("wholeSale.notYet", { count: res.held ?? 0, defaultValue: "The buyer holds {{count}} of 1,000 so far." }));
    } catch (err) {
      toastError(err, t("wholeSale.checkFailed", { defaultValue: "Could not check yet" }));
    } finally {
      setBusy(null);
    }
  };

  const statusLine =
    sale.status === "paid" ? t("wholeSale.statusPaid", { defaultValue: "Sold" })
    : sale.status === "won" ? t("wholeSale.statusWon", { defaultValue: "Waiting for the seller to send the fractions" })
    : sale.status === "expired" ? t("wholeSale.statusExpired", { defaultValue: "Ended with no bids" })
    : sale.status === "cancelled" ? t("wholeSale.statusCancelled", { defaultValue: "Cancelled" })
    : sale.status === "refunded" ? t("wholeSale.statusRefunded", { defaultValue: "Not delivered, buyer refunded" })
    : auction ? t("wholeSale.endsIn", { time: shortLeft(sale.endsAt, now), defaultValue: "Ends in {{time}}" })
    : t("wholeSale.fixedLine", { defaultValue: "Fixed price" });

  return (
    <>
      <FractionSheet visible={!sending} onClose={onClose} busy={!!busy} title={t("wholeSale.title", { defaultValue: "Whole post" })}>
        <View style={styles.post}>
          {sale.post?.imageUrl ? (
            <Image source={{ uri: cdnImage(sale.post.imageUrl, { width: 200 }) }} style={styles.art} contentFit="cover" />
          ) : (
            <View style={styles.art} />
          )}
          <View style={styles.postText}>
            <Text style={styles.postTitle} numberOfLines={1}>{sale.post?.title?.trim() || `#${sale.tokenId}`}</Text>
            <FractionPostNumber title={sale.post?.title} tokenId={sale.tokenId} />
            <Text style={styles.postSub} numberOfLines={1}>
              {t("wholeSale.allFractions", { defaultValue: "All 1,000 fractions" })} · <PersonName address={sale.seller} />
            </Text>
            <View style={styles.statusRow}>
              {auction && <Icon name="Timer" size={13} color="#A1A1AA" />}
              <Text style={styles.postSub} numberOfLines={1}>{statusLine}</Text>
            </View>
          </View>
        </View>

        <Panel>
          {auction && (
            <PanelRow label={sale.bidCount ? t("wholeSale.topBid", { defaultValue: "Top bid" }) : t("wholeSale.startPrice", { defaultValue: "Starting price" })}>
              <DhbCoin size={15} />
              <Text style={sheetStyles.valueStrong}>{fmtTokens(sale.topBid ?? sale.startPrice)}</Text>
            </PanelRow>
          )}
          {!!sale.buyNowPrice && (
            <PanelRow label={t("wholeSale.buyNow", { defaultValue: "Buy now" })}>
              <DhbCoin size={15} />
              <Text style={auction ? sheetStyles.value : sheetStyles.valueStrong}>{fmtTokens(sale.buyNowPrice)}</Text>
            </PanelRow>
          )}
          {!!sale.winPrice && (
            <PanelRow label={t("wholeSale.winner", { defaultValue: "Winner" })}>
              {!!sale.winner && <Text style={sheetStyles.value}><PersonName address={sale.winner} /></Text>}
              <DhbCoin size={14} />
              <Text style={sheetStyles.value}>{fmtTokens(sale.winPrice)}</Text>
            </PanelRow>
          )}
          {auction && (
            <Text style={sheetStyles.sub}>{t("wholeSale.bidsCount", { count: sale.bidCount, defaultValue: "{{count}} bids" })}</Text>
          )}
        </Panel>

        {sale.bids?.length > 0 && (
          <View>
            {sale.bids.slice(0, 5).map((b, i) => (
              <View key={`${b.bidder}-${b.at}`} style={styles.bid}>
                <Text style={[styles.bidName, i === 0 && styles.bidTop]} numberOfLines={1}>
                  <PersonName address={b.bidder} />{b.buyNow ? ` · ${t("wholeSale.buyNow", { defaultValue: "Buy now" })}` : ""}
                </Text>
                <View style={styles.bidAmt}>
                  <DhbCoin size={13} />
                  <Text style={sheetStyles.value}>{fmtTokens(b.amount)}</Text>
                </View>
              </View>
            ))}
          </View>
        )}

        {live && !isSeller && !ended && (
          <>
            {auction && (
              <NumberField
                label={t("wholeSale.yourBid", { defaultValue: "Your bid" })}
                value={amount}
                onChange={setAmount}
                decimal
                unit={<DhbCoin size={16} />}
                right={
                  <Pressable onPress={() => setAmount(String(minBid))} hitSlop={8} accessibilityRole="button">
                    <Text style={sheetStyles.link}>{t("wholeSale.minBid", { amount: fmtTokens(minBid), defaultValue: "Minimum {{amount}}" })}</Text>
                  </Pressable>
                }
              />
            )}
            {auction && (
              <PrimaryButton
                icon="Hammer"
                label={isTop ? t("wholeSale.youLead", { defaultValue: "You're the top bid" }) : t("wholeSale.placeBid", { defaultValue: "Place bid" })}
                onPress={() => run("bid")}
                loading={busy === "bid"}
                disabled={!!busy || isTop || typed < minBid}
              />
            )}
            {!!sale.buyNowPrice && (
              <PrimaryButton
                icon="ShoppingCart"
                secondary={auction}
                label={t("wholeSale.buyNowFor", { amount: fmtTokens(sale.buyNowPrice), defaultValue: "Buy now · {{amount}}" })}
                onPress={() => run("buy")}
                loading={busy === "buy"}
                disabled={!!busy}
              />
            )}
          </>
        )}

        {isSeller && live && sale.bidCount === 0 && (
          <PrimaryButton secondary label={t("wholeSale.cancelSale", { defaultValue: "Cancel sale" })} onPress={cancel} loading={busy === "cancel"} disabled={!!busy} />
        )}
        {isSeller && sale.status === "won" && !!sale.winner && (
          <>
            <PrimaryButton
              icon="Send"
              label={t("wholeSale.sendToWinner", { defaultValue: "Send the 1,000 fractions to the winner" })}
              onPress={() => setSending({
                tokenId: sale.tokenId,
                chainId: sale.chainId,
                post: { title: sale.post?.title, imageUrl: sale.post?.imageUrl, type: sale.post?.postType },
                presetTo: sale.winner!,
                presetQuantity: 1000,
              })}
            />
            <PrimaryButton secondary label={t("wholeSale.checkDelivery", { defaultValue: "I sent them, check now" })} onPress={check} loading={busy === "check"} disabled={!!busy} />
          </>
        )}
        {isWinner && sale.status === "won" && (
          <Text style={sheetStyles.footnote}>
            {t("wholeSale.winnerNote", { time: shortLeft(sale.deliverBy, now), defaultValue: "You won. The seller has {{time}} to send the fractions, or your tokens come back." })}
          </Text>
        )}

        <Note text={t("wholeSale.howItWorks", { defaultValue: "Bids are held from your token balance. If someone outbids you, your tokens come back at once. The seller is paid only when you hold all 1,000 fractions." })} />
      </FractionSheet>
      <SendFractionsSheet target={sending} onClose={() => { setSending(null); void check(); }} />
    </>
  );
};

// ---------------------------------------------------------------------------
// Seller form (inside the Sell sheet, "Whole post" tab)
// ---------------------------------------------------------------------------

const DAYS: (1 | 3 | 7)[] = [1, 3, 7];

export const WholeSaleForm: React.FC<{
  tokenId: string;
  chainId: number;
  post?: PostSnapshot;
  onDone: () => void;
  layout: (fields: React.ReactNode, action: React.ReactNode) => React.ReactElement;
}> = ({
  tokenId,
  chainId,
  post,
  onDone,
  layout,
}) => {
  const { t } = useTranslation();
  const invalidate = useInvalidateWholeSales();
  const [start, setStart] = useState("");
  const [buyNow, setBuyNow] = useState("");
  const [days, setDays] = useState<1 | 3 | 7>(7);
  const [busy, setBusy] = useState(false);

  const startN = parseFloat(start) || 0;
  const buyN = parseFloat(buyNow) || 0;
  const auction = startN > 0;
  const valid = auction ? buyN === 0 || buyN > startN : buyN > 0;

  const submit = async () => {
    if (!valid) return;
    setBusy(true);
    try {
      await createWholeSale({
        tokenId,
        chainId,
        days,
        startPrice: auction ? String(startN) : undefined,
        buyNowPrice: buyN > 0 ? String(buyN) : undefined,
        post: post ? { title: post.title, imageUrl: post.imageUrl, creatorUsername: post.creatorUsername, postType: post.type } : undefined,
      });
      invalidate();
      toastSuccess(auction ? t("wholeSale.auctionListed", { defaultValue: "Auction is live" }) : t("wholeSale.fixedListed", { defaultValue: "Whole post listed" }));
      onDone();
    } catch (err) {
      toastError(err, t("wholeSale.listFailed", { defaultValue: "Could not list it" }));
    } finally {
      setBusy(false);
    }
  };

  return layout(
    <>
      <NumberField
        label={t("wholeSale.startPriceOptional", { defaultValue: "Starting price (leave empty for a fixed price)" })}
        value={start}
        onChange={setStart}
        decimal
        unit={<DhbCoin size={16} />}
      />
      <NumberField
        label={auction ? t("wholeSale.buyNowOptional", { defaultValue: "Buy now price (optional)" }) : t("wholeSale.fixedPrice", { defaultValue: "Price for the whole post" })}
        value={buyNow}
        onChange={setBuyNow}
        decimal
        unit={<DhbCoin size={16} />}
      />
      {auction && buyN > 0 && buyN <= startN && (
        <Note warn text={t("wholeSale.buyNowAbove", { defaultValue: "Buy now must be higher than the starting price." })} />
      )}
      <Text style={styles.label}>{t("wholeSale.duration", { defaultValue: "How long" })}</Text>
      <View style={styles.modes} accessibilityRole="tablist">
        {DAYS.map((d) => {
          const on = days === d;
          return (
            <Pressable key={d} onPress={() => setDays(d)} accessibilityRole="tab" accessibilityState={{ selected: on }} style={styles.modeTap}>
              <View style={[styles.mode, on && styles.modeOn]}>
                <Text style={[styles.modeText, on && styles.modeTextOn]}>
                  {d === 1 ? t("wholeSale.d1", { defaultValue: "24h" }) : t("wholeSale.days", { count: d, defaultValue: "{{count}} days" })}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </View>
      <Text style={sheetStyles.footnote}>
        {t("wholeSale.sellerNote", { defaultValue: "When someone wins, send them all 1,000 fractions within 48h and the tokens land in your balance. No fees." })}
      </Text>
    </>,
    <PrimaryButton
      icon={auction ? "Hammer" : "ShoppingCart"}
      label={auction ? t("wholeSale.startAuction", { defaultValue: "Start auction" }) : t("wholeSale.listWhole", { defaultValue: "List the whole post" })}
      onPress={submit}
      loading={busy}
      disabled={!valid}
    />,
  );
};

const styles = StyleSheet.create({
  post: { flexDirection: "row", alignItems: "center", gap: 12 },
  art: { width: 64, height: 64, borderRadius: 8, backgroundColor: "rgba(255,255,255,0.05)" },
  postText: { flex: 1, minWidth: 0, gap: 2 },
  postTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  postSub: { color: "#A1A1AA", fontSize: 12, flexShrink: 1 },
  statusRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  bid: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255,255,255,0.08)",
    gap: 8,
  },
  bidName: { color: "#D4D4D8", fontSize: 12, flexShrink: 1 },
  bidTop: { color: "#FFFFFF", fontWeight: "600" },
  bidAmt: { flexDirection: "row", alignItems: "center", gap: 4 },
  label: { color: "#A1A1AA", fontSize: 13, fontWeight: "500" },
  modes: {
    flexWrap: "wrap",
    flexDirection: "row",
    gap: 4,
    padding: 4,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
  },
  modeTap: { flexGrow: 1, flexBasis: 82 },
  mode: { minHeight: 48, paddingVertical: 8, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  modeOn: { backgroundColor: "rgba(255,255,255,0.15)" },
  modeText: { color: "#A1A1AA", fontSize: 13, fontWeight: "600", textAlign: "center", flexShrink: 1 },
  modeTextOn: { color: "#FFFFFF" },
});

export default WholeSaleSheet;
