/**
 * Sell fractions of several posts in one go: one share of each, one price for
 * all. Every post becomes its own listing, the same as listing it by hand.
 */
import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { DhbCoin } from "../common/DhbCoin";
import { PageTabs } from "../page/PageKit";
import { DEFAULT_FRACTION_CHAIN, type FractionListing } from "../../hooks/useFractionMarket";
import { useCreateListing } from "../../hooks/useFractionCheckout";
import type { PortfolioPosition } from "../../hooks/useFractionPortfolio";
import { formatCount } from "../../libs/format-count";
import { cardKey } from "../../libs/hidden-cards";
import { bulkQuantity } from "../../libs/owned-fractions";
import { toastSuccess } from "../../libs/toast";
import { fmt } from "./fractionFormat";
import { FractionArt } from "./FractionTile";
import { FractionSheet, NumberField, Panel, PanelRow, PrimaryButton, sheetStyles } from "./SheetParts";

const SHARES = { quarter: 0.25, half: 0.5, all: 1 } as const;
type Share = keyof typeof SHARES;

const BulkSellSheet: React.FC<{
  visible: boolean;
  onClose: () => void;
  positions: PortfolioPosition[];
  /** Your open listings, so nothing is offered twice. */
  listings: FractionListing[];
  /** Every post went up. */
  onDone: () => void;
  /** It stopped part way: the keys of the posts that did go up. */
  onPartial: (keys: string[]) => void;
}> = ({ visible, onClose, positions, listings, onDone, onPartial }) => {
  const { t } = useTranslation();
  const createListing = useCreateListing();
  const [share, setShare] = useState<Share>("quarter");
  const [price, setPrice] = useState("");
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);

  const rows = positions.map((position) => {
    const listed = listings
      .filter((l) => String(l.token_id) === position.tokenId && (Number(l.chain_id) || DEFAULT_FRACTION_CHAIN) === position.chainId)
      .reduce((sum, l) => sum + (l.quantity - l.filled_quantity), 0);
    return { position, quantity: bulkQuantity(position.balance, listed, SHARES[share]) };
  });
  const sellable = rows.filter((r) => r.quantity > 0);
  const fractions = sellable.reduce((sum, r) => sum + r.quantity, 0);
  const each = parseFloat(price) || 0;
  const busy = !!progress;

  const submit = async () => {
    const total = sellable.length;
    const up: string[] = [];
    setProgress({ done: 0, total });
    try {
      for (const { position, quantity } of sellable) {
        await createListing.mutateAsync({
          tokenId: position.tokenId,
          chainId: position.chainId,
          quantity,
          pricePerFraction: each,
          post: { title: position.title || undefined, imageUrl: position.imageUrl || undefined, type: position.postType || undefined },
        });
        up.push(cardKey(position));
        setProgress({ done: up.length, total });
      }
      toastSuccess(t("fractions.bulkDone", { n: formatCount(total), defaultValue: "Listed for sale: {{n}}" }));
      onDone();
    } catch {
      // The listing hook already says why. What went up stays up.
      if (up.length) {
        toastSuccess(t("fractions.bulkPartial", { done: up.length, total, defaultValue: "Listed {{done}} of {{total}}. The rest are still selected." }));
        onPartial(up);
      }
    } finally {
      setProgress(null);
    }
  };

  return (
    <FractionSheet visible={visible} onClose={onClose} busy={busy} title={t("fractions.bulkTitle", { defaultValue: "Sell together" })}>
      <Text style={styles.hint}>{t("fractions.bulkHint", { defaultValue: "Each post gets its own listing, all at the same price." })}</Text>
      <Panel>
        {rows.map(({ position: p, quantity }) => (
          <View key={cardKey(p)} style={styles.row}>
            <View style={styles.thumb}>
              <FractionArt compact tokenId={p.tokenId} title={p.title} imageUrl={p.imageUrl} postType={p.postType} />
            </View>
            <Text style={styles.name} numberOfLines={1}>{p.title?.trim() || t("fractions.postNumber", { id: p.tokenId })}</Text>
            <Text style={styles.units}>{quantity ? formatCount(quantity) : t("fractions.bulkListed", { defaultValue: "Already listed" })}</Text>
          </View>
        ))}
      </Panel>
      <View style={styles.share}>
        <Text style={styles.label}>{t("fractions.bulkShare", { defaultValue: "How much of each" })}</Text>
        <PageTabs<Share>
          wrap
          size="sm"
          style={styles.chips}
          value={share}
          onChange={setShare}
          tabs={[
            { id: "quarter", label: "25%" },
            { id: "half", label: "50%" },
            { id: "all", label: t("fractions.all") },
          ]}
        />
      </View>
      <NumberField decimal label={t("fractions.pricePerFraction")} value={price} onChange={setPrice} unit={<DhbCoin size={16} />} />
      <PanelRow label={t("fractions.bulkIfAllSell", { defaultValue: "If they all sell" })} strong>
        <DhbCoin size={15} />
        <Text style={sheetStyles.valueStrong}> {fmt(fractions * each)}</Text>
      </PanelRow>
      <PrimaryButton
        icon="Tag"
        label={progress
          ? t("fractions.bulkProgress", { done: progress.done, total: progress.total, defaultValue: "Listing {{done}} of {{total}}" })
          : t("fractions.bulkList", { defaultValue: "List them all" })}
        loading={busy}
        disabled={!sellable.length || each <= 0}
        onPress={() => void submit()}
      />
    </FractionSheet>
  );
};

const styles = StyleSheet.create({
  hint: { color: "#A1A1AA", fontSize: 13, marginTop: -8 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  thumb: { width: 40, height: 40, borderRadius: 8, overflow: "hidden", backgroundColor: "rgba(255,255,255,0.06)" },
  name: { flex: 1, minWidth: 0, color: "#FFFFFF", fontSize: 14 },
  units: { color: "#D4D4D8", fontSize: 14, flexShrink: 0 },
  share: { gap: 8 },
  chips: { paddingHorizontal: 0, paddingVertical: 0 },
  label: { color: "#D4D4D8", fontSize: 13 },
});

export default BulkSellSheet;
