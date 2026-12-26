/**
 * Filter chips on the Market page, NFTs and Fractions alike: one row to sort,
 * one row of chains where any number can be on. Same look as the page kit's
 * tabs. Twin of riftn-web components/app/market/MarketChips.tsx.
 */
import React from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useKitColors, useTileGlass } from "../page/PageKit";
import { CHAIN_DOT, CHAIN_ORDER } from "../../libs/market/chain-dot";
import { formatCount } from "../../libs/format-count";
import { CHAIN_LABEL } from "../../services/nft-market.service";

const SLOP = { top: 6, bottom: 6 };

/** Filled when picked, a quiet key when not. */
export function MarketChip({ on, label, dot, count: total, onPress, testID }: {
  on: boolean;
  label: string;
  /** A small colour dot in front of the label. */
  dot?: string;
  count?: number;
  onPress: () => void;
  testID?: string;
}) {
  const c = useKitColors();
  // Straight on a painted scene the light wash alone lost the word.
  const { pane, frost } = useTileGlass(8);
  const ink = on ? c.activeInk : c.chipInk;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={SLOP}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      testID={testID}
      style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
    >
      <View style={[styles.chip, { backgroundColor: on ? c.activeBg : c.chipBg, borderColor: on ? "transparent" : c.hairline }, !on && pane]}>
        {on ? null : frost}
        {dot ? <View style={[styles.dot, { backgroundColor: dot }]} /> : null}
        <Text numberOfLines={1} style={[styles.label, { color: ink }]}>{label}</Text>
        {total ? <Text style={[styles.label, styles.total, { color: ink }]}>{formatCount(total)}</Text> : null}
      </View>
    </Pressable>
  );
}

/** Chips on one line that scrolls sideways. `inset`: the page gutter it runs across. */
export function ChipRow({ children, label, inset = 16 }: { children: React.ReactNode; label?: string; inset?: number }) {
  return (
    <ScrollView
      horizontal
      nestedScrollEnabled
      keyboardShouldPersistTaps="handled"
      showsHorizontalScrollIndicator={false}
      accessibilityLabel={label}
      // flexGrow: 0, or a sideways row grows down the screen.
      style={{ flexGrow: 0, marginHorizontal: -inset }}
      contentContainerStyle={{ gap: 8, paddingHorizontal: inset, alignItems: "center" }}
    >
      {children}
    </ScrollView>
  );
}

/** Pick any number of chains. Nothing picked means every chain. */
export function ChainChips({ value, onChange }: { value: number[]; onChange: (next: number[]) => void }) {
  const { t } = useTranslation();
  return (
    <ChipRow label={t("collected.chains", { defaultValue: "Chains" })}>
      {CHAIN_ORDER.map((c) => (
        <MarketChip
          key={c}
          label={CHAIN_LABEL[c]}
          dot={CHAIN_DOT[c]}
          on={value.includes(c)}
          onPress={() => onChange(value.includes(c) ? value.filter((x) => x !== c) : CHAIN_ORDER.filter((x) => x === c || value.includes(x)))}
          testID={`market-chain-${c}`}
        />
      ))}
    </ChipRow>
  );
}

const styles = StyleSheet.create({
  chip: { height: 32, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, borderRadius: 8, borderWidth: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  label: { fontSize: 13, lineHeight: 17, fontWeight: "600", flexShrink: 0 },
  total: { opacity: 0.7, fontVariant: ["tabular-nums"] },
});
