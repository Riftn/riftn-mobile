import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { useWholeSales, shortLeft } from "../../hooks/useWholeSales";
import type { WholeSale } from "../../services/whole-sales.service";
import WholeSaleSheet, { wholeSalePrice, fmtTokens } from "./WholeSaleSheet";

/** The whole post is on sale (or waiting on delivery): one row that opens the sale. */
export default function WholeSaleBanner({ tokenId }: { tokenId: string }) {
  const { t } = useTranslation();
  const { data: sales = [] } = useWholeSales("open", tokenId);
  const [open, setOpen] = useState<WholeSale | null>(null);
  const sale = sales[0];
  if (!sale) return null;
  const auction = sale.mode === "auction";
  const title =
    sale.status === "won"
      ? t("wholeSale.bannerWon", { defaultValue: "Whole post sold, waiting for delivery" })
      : auction
        ? t("wholeSale.bannerAuction", { defaultValue: "Whole post up for auction" })
        : t("wholeSale.bannerFixed", { defaultValue: "Whole post for sale" });
  const sub =
    `${fmtTokens(sale.winPrice ?? wholeSalePrice(sale))} ${t("wholeSale.tokens", { defaultValue: "tokens" })}` +
    (auction && sale.status === "live" ? ` · ${t("wholeSale.endsIn", { time: shortLeft(sale.endsAt), defaultValue: "Ends in {{time}}" })}` : "");
  return (
    <>
      <Pressable onPress={() => setOpen(sale)} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
        <View style={styles.row}>
          <Icon name="Hammer" size={18} color="#FFFFFF" />
          <View style={styles.text}>
            <Text style={styles.title} numberOfLines={1}>{title}</Text>
            <Text style={styles.sub} numberOfLines={1}>{sub}</Text>
          </View>
          <Icon name="ChevronRight" size={16} color="#A1A1AA" />
        </View>
      </Pressable>
      {!!open && <WholeSaleSheet sale={open} onClose={() => setOpen(null)} />}
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    marginBottom: 8,
  },
  text: { flex: 1, minWidth: 0 },
  title: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  sub: { color: "#A1A1AA", fontSize: 12, marginTop: 2 },
});
