/**
 * Your trades on your own Cards tab: offers to you (Accept swaps both cards in
 * one transaction, or Decline), offers you sent (Cancel), and the last few
 * finished ones. Twin of riftn-web CardTradesList.
 */
import React, { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { Image } from "expo-image";
import Icon from "../ui/Icon";
import { toastError, toastSuccess } from "../../libs/toast";
import { formatCount } from "../../libs/format-count";
import { fractionImageFor } from "../../libs/fractionThumb";
import { useCardSigner, useCardTrades, useRefreshCards } from "../../hooks/useCards";
import { acceptCardTrade, cancelCardTrade, cardsApi, type CardTrade, type TradeCard } from "../../services/cards.service";
import { personName } from "./TradingCard";
import { tradeErrorMessage } from "./CardTradeSheet";

const MiniCard: React.FC<{ card: TradeCard }> = ({ card }) => {
  const cover = fractionImageFor({ tokenId: card.tokenId, imageUrl: card.imageUrl, imageUrls: card.imageUrls }, 120) || card.imageUrl;
  return (
    <View style={styles.mini} className="dark-surface">
      {cover ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" /> : (
        <Text style={styles.miniText} numberOfLines={3}>{card.title || `#${card.tokenId}`}</Text>
      )}
    </View>
  );
};

const Button: React.FC<{ label: string; onPress: () => void; busy?: boolean; disabled?: boolean; primary?: boolean }> = ({ label, onPress, busy, disabled, primary }) => (
  <Pressable
    onPress={onPress}
    disabled={disabled || busy}
    accessibilityRole="button"
    accessibilityLabel={label}
    style={[styles.btn, primary ? styles.btnPrimary : styles.btnSecondary, (disabled || busy) && styles.btnDisabled]}
  >
    {busy ? <ActivityIndicator size="small" color={primary ? "#09090B" : "#FFFFFF"} /> : (
      <Text style={[styles.btnText, primary && styles.btnTextPrimary]}>{label}</Text>
    )}
  </Pressable>
);

const TradeRow: React.FC<{ trade: CardTrade; canAct: boolean }> = ({ trade, canAct }) => {
  const { t } = useTranslation();
  const signer = useCardSigner();
  const refresh = useRefreshCards();
  const [busy, setBusy] = useState<null | "accept" | "decline" | "cancel">(null);
  const incoming = trade.direction === "in";
  const other = incoming ? trade.from : trade.to;
  // Always drawn from my side: what I give, then what I get.
  const mineCard = incoming ? trade.get : trade.give;
  const theirCard = incoming ? trade.give : trade.get;

  const run = async (kind: "accept" | "decline" | "cancel") => {
    if (kind !== "decline" && !signer) {
      toastError(t("fractions.signInFirst"));
      return;
    }
    setBusy(kind);
    try {
      if (kind === "accept") {
        await acceptCardTrade(signer!, trade);
        toastSuccess(t("cards.tradeDone", { defaultValue: "Cards swapped" }));
      } else if (kind === "decline") {
        await cardsApi.decline(trade.orderHash);
      } else {
        await cancelCardTrade(signer!, trade);
      }
      refresh();
    } catch (e) {
      toastError(tradeErrorMessage(e, t));
    } finally {
      setBusy(null);
    }
  };

  const status =
    trade.status === "done"
      ? t("cards.statusDone", { defaultValue: "Swapped" })
      : trade.status === "declined"
        ? t("cards.statusDeclined", { defaultValue: "Declined" })
        : trade.status === "cancelled"
          ? t("cards.statusCancelled", { defaultValue: "Cancelled" })
          : trade.status === "expired"
            ? t("cards.statusExpired", { defaultValue: "Expired" })
            : incoming
              ? t("cards.statusWantsTrade", { defaultValue: "Wants to trade" })
              : t("cards.statusWaiting", { defaultValue: "Waiting for them" });

  return (
    <View style={styles.row} testID="card-trade-row">
      <View style={styles.rowTop}>
        <MiniCard card={mineCard} />
        <Icon name="ArrowLeftRight" size={16} color="rgba(255,255,255,0.5)" />
        <MiniCard card={theirCard} />
        <View style={styles.rowText}>
          <Text style={styles.name} numberOfLines={1}>{personName(other)}</Text>
          <Text style={styles.sub} numberOfLines={1}>{status}</Text>
          <Text style={styles.sub} numberOfLines={1}>
            {t("cards.giveGet", {
              give: mineCard.title?.trim() || t("fractions.postNumber", { id: mineCard.tokenId }),
              get: theirCard.title?.trim() || t("fractions.postNumber", { id: theirCard.tokenId }),
              defaultValue: "{{give}} for {{get}}",
            })}
          </Text>
        </View>
      </View>
      {trade.status === "open" && (
        <View style={styles.actions}>
          {incoming ? (
            <>
              {canAct && (
                <Button primary label={t("cards.accept", { defaultValue: "Accept" })} busy={busy === "accept"} disabled={!!busy} onPress={() => run("accept")} />
              )}
              <Button label={t("cards.decline", { defaultValue: "Decline" })} busy={busy === "decline"} disabled={!!busy} onPress={() => run("decline")} />
            </>
          ) : (
            <Button label={t("cards.cancelTrade", { defaultValue: "Cancel offer" })} busy={busy === "cancel"} disabled={!!busy} onPress={() => run("cancel")} />
          )}
        </View>
      )}
    </View>
  );
};

/** `canAct` is false where the store rules keep wallet moves off (iOS). */
const CardTradesList: React.FC<{ preview?: CardTrade[]; canAct?: boolean }> = ({ preview, canAct = true }) => {
  const { t } = useTranslation();
  const { data } = useCardTrades(!preview);
  const items = preview ?? data?.items ?? [];
  if (!items.length) return null;
  const open = items.filter((x) => x.status === "open");
  const past = items.filter((x) => x.status !== "open").slice(0, 5);
  return (
    <View style={styles.section} testID="card-trades">
      <Text style={styles.heading}>
        {t("cards.tradesTitle", { defaultValue: "Trades" })}
        {open.length > 0 ? <Text style={styles.headingCount}>{`  ${formatCount(open.length)}`}</Text> : null}
      </Text>
      {[...open, ...past].map((trade, i) => (
        <View key={trade.orderHash} style={i > 0 && styles.divider}>
          <TradeRow trade={trade} canAct={canAct} />
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  section: { marginBottom: 16 },
  heading: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  headingCount: { color: "#A1A1AA", fontWeight: "600" },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.12)" },
  row: { paddingVertical: 12, gap: 12 },
  rowTop: { flexDirection: "row", alignItems: "center", gap: 10 },
  mini: { width: 44, aspectRatio: 5 / 7, borderRadius: 8, overflow: "hidden", backgroundColor: "rgba(39,39,42,1)", padding: 4 },
  miniText: { color: "rgba(255,255,255,0.85)", fontSize: 8, fontWeight: "700" },
  rowText: { flex: 1, minWidth: 0, gap: 1 },
  name: { color: "#FFFFFF", fontSize: 14, fontWeight: "700" },
  sub: { color: "#A1A1AA", fontSize: 12 },
  actions: { flexDirection: "row", gap: 8 },
  btn: { flex: 1, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  btnPrimary: { backgroundColor: "#FFFFFF" },
  btnSecondary: { backgroundColor: "rgba(255,255,255,0.10)", borderWidth: 1, borderColor: "rgba(255,255,255,0.14)" },
  btnDisabled: { opacity: 0.55 },
  btnText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  btnTextPrimary: { color: "#09090B" },
});

export default CardTradesList;
