/**
 * Held positions as tiles. `PositionTile` is one cell — the profile's
 * Fractions tab lays those out in its own FlatList, because its parent scrolls
 * it by ref — and `FractionPositionGrid` is the same cells in rows, for the
 * Portfolio tab where the grid sits inside a ScrollView next to other sections.
 */
import React from "react";
import { View, Text, StyleSheet, Pressable } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import FractionTile from "./FractionTile";
import { padGrid } from "./fractionFormat";
import { TOTAL_FRACTIONS } from "../../hooks/useFractionMarket";
import { cardKey } from "../../libs/hidden-cards";
import { toastInfo } from "../../libs/toast";
import type { NftAsk } from "../../libs/my-asks";
import type { PortfolioPosition } from "../../hooks/useFractionPortfolio";

interface TileProps {
  position: PortfolioPosition | null;
  onOpen: (tokenId: string) => void;
  /** Omitted on someone else's profile — you can only sell your own. */
  onSell?: (position: PortfolioPosition) => void;
  /** Omitted on someone else's profile — you can only send your own. */
  onSend?: (position: PortfolioPosition) => void;
  /** The ⋯ beside the title. */
  onMore?: (position: PortfolioPosition) => void;
  /** Hold a tile to start selecting. */
  onHold?: (position: PortfolioPosition) => void;
  /** The tiles picked so far; null or left out = not selecting. */
  picked?: Set<string> | null;
  onToggle?: (position: PortfolioPosition) => void;
  /** Your own list: asking prices by card key. The count then sits under the title, leaving the picture to the price. */
  asks?: Map<string, number | NftAsk>;
  /** How many of each are for sale, by card key: those can't be sent. */
  listed?: Map<string, number>;
}

export const PositionTile: React.FC<TileProps> = ({ position: p, onOpen, onSell, onSend, onMore, onHold, picked, onToggle, asks, listed }) => {
  const { t } = useTranslation();
  if (!p) return <View style={styles.spacer} />;
  const selecting = !!picked;
  const forSale = listed?.get(cardKey(p)) ?? 0;
  const stuck = forSale > 0 && forSale >= p.balance;
  return (
    <FractionTile
      tokenId={p.tokenId}
      title={p.title}
      imageUrl={p.imageUrl}
      postType={p.postType}
      units={asks ? undefined : p.balance}
      ask={asks?.get(cardKey(p))}
      showYours={p.isCreator}
      onPress={() => (selecting ? onToggle?.(p) : onOpen(p.tokenId))}
      onLongPress={onHold && !selecting ? () => onHold(p) : undefined}
      onMore={onMore && !selecting ? () => onMore(p) : undefined}
      selected={selecting ? picked.has(cardKey(p)) : undefined}
      footer={
        onSell || onSend ? (
          <View style={[styles.actions, selecting && styles.off]} pointerEvents={selecting ? "none" : "auto"}>
            {onSell && (
              <Pressable
                onPress={() => onSell(p)}
                style={styles.sell}
                accessibilityRole="button"
                accessibilityLabel={t("fractions.sell")}
              >
                <Icon name="Tag" size={13} color="#FFFFFF" />
                <Text style={styles.sellText} numberOfLines={1}>{t("fractions.sell")}</Text>
              </Pressable>
            )}
            {onSend && (
              <Pressable
                onPress={() => (stuck ? toastInfo(t("fractions.giftListedNote", { count: forSale })) : onSend(p))}
                accessibilityState={{ disabled: stuck }}
                style={[styles.sell, stuck && styles.off]}
                accessibilityRole="button"
                accessibilityLabel={t("fractions.giftSend", "Send")}
                testID="fraction-send"
              >
                <Icon name="Send" size={13} color="#FFFFFF" />
                <Text style={styles.sellText} numberOfLines={1}>{t("fractions.giftSend", "Send")}</Text>
              </Pressable>
            )}
          </View>
        ) : undefined
      }
    >
      <Text style={styles.pct}>
        {asks ? `${p.balance.toLocaleString()} / ${TOTAL_FRACTIONS.toLocaleString()}` : t("fractions.pctOfPost", { pct: p.percentage.toFixed(1) })}
      </Text>
    </FractionTile>
  );
};

interface GridProps extends Omit<TileProps, "position"> {
  positions: PortfolioPosition[];
}

const FractionPositionGrid: React.FC<GridProps> = ({ positions, ...tile }) => {
  const cells = padGrid(positions);
  const rows: (PortfolioPosition | null)[][] = [];
  for (let i = 0; i < cells.length; i += 2) rows.push(cells.slice(i, i + 2));
  return (
    <View style={styles.grid}>
      {rows.map((row, r) => (
        <View key={r} style={styles.row}>
          {row.map((p, c) => (
            <PositionTile key={p ? `${p.chainId}-${p.tokenId}` : `spacer-${c}`} position={p} {...tile} />
          ))}
        </View>
      ))}
    </View>
  );
};

const styles = StyleSheet.create({
  grid: { gap: 12 },
  row: { flexDirection: "row", gap: 12 },
  spacer: { flex: 1 },
  off: { opacity: 0.4 },
  pct: { color: "#A1A1AA", fontSize: 11.5 },
  actions: { flexDirection: "row", gap: 6, marginHorizontal: 10, marginBottom: 10 },
  sell: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 6,
    paddingVertical: 7,
    borderRadius: 9,
    backgroundColor: "rgba(255,255,255,0.10)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.16)",
  },
  sellText: { color: "#FFFFFF", fontSize: 12, fontWeight: "600", flexShrink: 0 },
});

export default FractionPositionGrid;
