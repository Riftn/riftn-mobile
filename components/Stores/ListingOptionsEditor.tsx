/**
 * Options editor for a product: one row per option (e.g. "M / Red") with its
 * own price and stock. Empty price = the product's price, empty stock =
 * unlimited. Same rules as web's ListingOptionsEditor.
 */
import React from "react";
import { View, Text, TextInput, Pressable, StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { sanitizeAmountInput } from "../../libs/amount-input";
import { MAX_LISTING_VARIANTS, newVariantId, type VariantDraft } from "../../libs/store-variants";

export default function ListingOptionsEditor({
  value,
  onChange,
}: {
  value: VariantDraft[];
  onChange: (next: VariantDraft[]) => void;
}) {
  const { t } = useTranslation();
  const update = (id: string, patch: Partial<VariantDraft>) =>
    onChange(value.map((v) => (v.id === id ? { ...v, ...patch } : v)));

  return (
    <View>
      <Text style={styles.label}>{t("stores.optionsLabel", "Options (size, colour…)")}</Text>
      <Text style={styles.hint}>
        {t("stores.optionsHint", "Each option can have its own price and stock. Leave price empty to use the main price.")}
      </Text>
      {value.map((v) => (
        <View key={v.id} style={styles.row}>
          <TextInput
            value={v.label}
            maxLength={60}
            onChangeText={(label) => update(v.id, { label })}
            placeholder={t("stores.optionNamePlaceholder", "e.g. M / Red")}
            placeholderTextColor="#8B8D90"
            accessibilityLabel={t("stores.optionName", "Option name")}
            style={[styles.input, { flex: 2 }]}
          />
          <TextInput
            value={v.price}
            onChangeText={(p) => update(v.id, { price: sanitizeAmountInput(p) })}
            placeholder={t("stores.optionPricePlaceholder", "Price")}
            placeholderTextColor="#8B8D90"
            keyboardType="decimal-pad"
            accessibilityLabel={t("stores.optionPrice", "Option price")}
            style={[styles.input, { flex: 1 }]}
          />
          <TextInput
            value={v.stock}
            onChangeText={(s) => update(v.id, { stock: s.replace(/[^0-9]/g, "") })}
            placeholder={t("stores.optionStockPlaceholder", "Stock")}
            placeholderTextColor="#8B8D90"
            keyboardType="number-pad"
            accessibilityLabel={t("stores.optionStock", "Option stock")}
            style={[styles.input, { flex: 1 }]}
          />
          <Pressable
            onPress={() => onChange(value.filter((x) => x.id !== v.id))}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t("stores.removeOption", "Remove option")}
            style={styles.remove}
          >
            <Icon name="X" size={16} color="#A1A1AA" />
          </Pressable>
        </View>
      ))}
      {value.length < MAX_LISTING_VARIANTS && (
        <Pressable
          onPress={() => onChange([...value, { id: newVariantId(), label: "", price: "", stock: "" }])}
          accessibilityRole="button"
          style={styles.add}
        >
          <Icon name="Plus" size={16} color="#FFFFFF" />
          <Text style={styles.addText}>{t("stores.addOption", "Add option")}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  label: { color: "#A1A1AA", fontSize: 12, fontWeight: "600", marginTop: 12, marginBottom: 2 },
  hint: { color: "#8B8D90", fontSize: 12, lineHeight: 16, marginBottom: 6 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 8 },
  input: {
    minWidth: 0,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 10,
    color: "#FFFFFF",
    fontSize: 14,
  },
  remove: { width: 36, height: 40, alignItems: "center", justifyContent: "center" },
  add: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    marginTop: 8,
    height: 36,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(255,255,255,0.22)",
  },
  addText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
});
