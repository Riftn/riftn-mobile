/**
 * Offer one of your cards for one of theirs. You see the card you'd get, pick
 * one of yours to give, and send the offer. Nothing moves until they accept;
 * then both cards swap in one transaction and no money changes hands.
 *
 * Cards you have listed for sale are held back, so a trade can never leave a
 * live listing without the fractions behind it. Twin of the web drawer.
 */
import React, { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { FractionSheet, PrimaryButton } from "../Fractions/SheetParts";
import TradingCard from "./TradingCard";
import { toastError, toastSuccess } from "../../libs/toast";
import { useFractionWallet, useMyListings } from "../../hooks/useFractionMarket";
import { useCardBinder, useCardSigner, useRefreshCards } from "../../hooks/useCards";
import { offerCardTrade, type TradingCardData } from "../../services/cards.service";
import { WrongChainError } from "../../services/nft-market.service";
import PageContentSkeleton from "../common/PageContentSkeleton";
import LoadErrorState from "../ui/LoadErrorState";

interface Props {
  /** The card you want (one of theirs). */
  want: TradingCardData | null;
  /** Who holds it. */
  owner: string;
  ownerName?: string;
  onClose: () => void;
}

export function tradeErrorMessage(e: unknown, t: (k: string, o?: Record<string, unknown>) => string): string {
  if (e instanceof WrongChainError) {
    return t("nftMarket.wrongChain", { chain: e.message, defaultValue: "Switch your wallet to {{chain}} to trade this" });
  }
  const msg = (e as Error)?.message || "";
  if (/user rejected|denied|cancel/i.test(msg)) return t("nftMarket.cancelled", { defaultValue: "Cancelled" });
  return msg || t("cards.tradeFailed", { defaultValue: "That did not work, try again" });
}

const CardTradeSheet: React.FC<Props> = ({ want, owner, ownerName, onClose }) => {
  const { t } = useTranslation();
  const me = useFractionWallet();
  const signer = useCardSigner();
  const refresh = useRefreshCards();
  const { data: mine, isLoading, isError, refetch } = useCardBinder(want ? me : null);
  const { data: listings = [] } = useMyListings(want ? me : "");
  const [picked, setPicked] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => setPicked(null), [want?.tokenId, want?.chainId]);

  const tradeable = useMemo(() => {
    if (!want) return [];
    const listed = new Map<string, number>();
    for (const l of listings) {
      if (l.status !== "active") continue;
      listed.set(String(l.token_id), (listed.get(String(l.token_id)) ?? 0) + (l.quantity - l.filled_quantity));
    }
    return (mine?.cards ?? []).filter(
      (c) => c.chainId === want.chainId && c.tokenId !== want.tokenId && c.balance - (listed.get(c.tokenId) ?? 0) >= 1,
    );
  }, [mine, listings, want]);

  const give = tradeable.find((c) => c.tokenId === picked) ?? null;

  const send = async () => {
    if (!want || !give || sending) return;
    if (!signer) {
      toastError(t("fractions.signInFirst"));
      return;
    }
    setSending(true);
    try {
      await offerCardTrade(signer, {
        to: owner,
        chainId: want.chainId,
        give: { tokenId: give.tokenId, amount: 1 },
        get: { tokenId: want.tokenId, amount: 1 },
      });
      toastSuccess(t("cards.offerSent", { defaultValue: "Trade offer sent" }));
      refresh();
      onClose();
    } catch (e) {
      toastError(tradeErrorMessage(e, t));
    } finally {
      setSending(false);
    }
  };

  return (
    <FractionSheet visible={!!want} onClose={onClose} busy={sending} title={t("cards.tradeTitle", { defaultValue: "Trade cards" })}>
      <Text style={styles.hint}>
        {t("cards.tradeHint", { defaultValue: "Pick one of your cards to offer. Both cards swap when they accept. No money changes hands." })}
      </Text>
      {want && (
        <View style={styles.pair}>
          <View style={styles.side}>
            <Text style={styles.label}>{t("cards.youGive", { defaultValue: "You give" })}</Text>
            {give ? (
              <TradingCard {...give} count={1} />
            ) : (
              <View style={styles.placeholder}>
                <Text style={styles.placeholderText}>{t("cards.pickBelow", { defaultValue: "Pick a card below" })}</Text>
              </View>
            )}
          </View>
          <Icon name="ArrowLeftRight" size={20} color="rgba(255,255,255,0.6)" />
          <View style={styles.side}>
            <Text style={styles.label} numberOfLines={1}>{t("cards.youGet", { defaultValue: "You get" })}</Text>
            <TradingCard {...want} count={1} />
          </View>
        </View>
      )}

      <Text style={[styles.label, styles.yours]}>{t("cards.yourCards", { defaultValue: "Your cards" })}</Text>
      {isLoading ? (
        <PageContentSkeleton section count={3} style={{ paddingHorizontal: 0, paddingVertical: 12 }} />
      ) : isError && !mine ? (
        <LoadErrorState compact onRetry={refetch} />
      ) : tradeable.length === 0 ? (
        <Text style={styles.empty}>
          {t("cards.noneToTrade", { defaultValue: "You have no cards to trade yet. Buy a fraction on the market to get your first card." })}
        </Text>
      ) : (
        <View style={styles.grid}>
          {tradeable.map((c) => (
            <Pressable
              key={c.tokenId}
              disabled={sending}
              onPress={() => setPicked(c.tokenId)}
              style={styles.cell}
              accessibilityRole="button"
              accessibilityState={{ selected: picked === c.tokenId }}
            >
              <TradingCard {...c} count={c.balance} selected={picked === c.tokenId} compact />
            </Pressable>
          ))}
        </View>
      )}

      <View style={styles.cta}>
        <PrimaryButton
          icon="ArrowLeftRight"
          loading={sending}
          disabled={!give}
          onPress={send}
          label={
            sending
              ? t("cards.sending", { defaultValue: "Sending…" })
              : ownerName
                ? t("cards.sendOfferTo", { name: ownerName, defaultValue: "Offer trade to {{name}}" })
                : t("cards.sendOffer", { defaultValue: "Offer trade" })
          }
        />
      </View>
    </FractionSheet>
  );
};

const styles = StyleSheet.create({
  hint: { color: "#A1A1AA", fontSize: 13, lineHeight: 18, marginBottom: 12 },
  pair: { flexDirection: "row", alignItems: "center", gap: 10 },
  side: { flex: 1, gap: 6 },
  label: { color: "#A1A1AA", fontSize: 12, fontWeight: "600", paddingHorizontal: 2 },
  placeholder: {
    width: "100%",
    aspectRatio: 5 / 7,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(255,255,255,0.2)",
    alignItems: "center",
    justifyContent: "center",
    padding: 10,
  },
  placeholderText: { color: "#A1A1AA", fontSize: 12, textAlign: "center" },
  yours: { marginTop: 18, marginBottom: 8 },
  empty: { color: "#A1A1AA", fontSize: 13, lineHeight: 18, paddingVertical: 12 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  cell: { width: "31.5%" },
  cta: { marginTop: 18 },
});

export default CardTradeSheet;
