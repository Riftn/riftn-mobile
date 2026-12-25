import React from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";
import { DhbCoin } from "../common/DhbCoin";

function Row({ label, value }: { label: string; value: number }) {
  return (
    <View style={s.row}>
      <Text style={s.label}>{label}</Text>
      <View style={s.amount}>
        <DhbCoin size={16} />
        <Text style={s.value}>{value.toLocaleString(undefined, { maximumFractionDigits: 3 })}</Text>
      </View>
    </View>
  );
}

/** What a token payment costs (left out where the sheet already shows the price) and what the balance holds, with an optional line on what happens next. */
export function TokenPayRows({ cost, balance, label, note, style }: {
  cost?: number; balance: number | null; label?: string; note?: string; style?: StyleProp<ViewStyle>;
}) {
  const { t } = useTranslation();
  return (
    <View style={[s.box, style]}>
      {cost !== undefined ? <Row label={label ?? t("buyCoins.youPay")} value={cost} /> : null}
      {balance !== null ? <Row label={t("ppv.yourBalance")} value={balance} /> : null}
      {note ? <Text style={s.note}>{note}</Text> : null}
    </View>
  );
}

const s = StyleSheet.create({
  box: { borderRadius: 12, padding: 12, gap: 10, backgroundColor: "rgba(255,255,255,0.06)" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  label: { color: "#A1A1AA", fontSize: 14 },
  amount: { flexDirection: "row", alignItems: "center", gap: 6 },
  note: { color: "#A1A1AA", fontSize: 12, lineHeight: 17 },
  value: { color: "#fff", fontSize: 15, fontWeight: "600" },
});
