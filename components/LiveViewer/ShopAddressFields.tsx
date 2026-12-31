import React from "react";
import { useTranslation } from "react-i18next";
import { Text, TextInput, View } from "react-native";
import type { ShopRecipient } from "../../services/app-tokens.service";

export const EMPTY_ADDRESS: ShopRecipient = { name: "", address1: "", address2: "", city: "", state: "", zip: "", country: "" };

/** Everything a parcel needs. State and postcode depend on the country, so the server checks those. */
export function addressReady(a: ShopRecipient): boolean {
  return [a.name, a.address1, a.city, a.country].every((v) => v.trim().length > 0);
}

/** The same address as one line, the way sellers read it on an order. */
export function addressLine(a: ShopRecipient): string {
  return [a.name, a.address1, a.address2, a.city, a.state, a.zip, a.country].map((v) => v.trim()).filter(Boolean).join(", ");
}

type Field = {
  key: keyof ShopRecipient;
  complete: "name" | "address-line1" | "address-line2" | "postal-address-locality" | "postal-address-region" | "postal-code" | "country";
};

const ROWS: Field[][] = [
  [{ key: "name", complete: "name" }],
  [{ key: "address1", complete: "address-line1" }],
  [{ key: "address2", complete: "address-line2" }],
  [{ key: "city", complete: "postal-address-locality" }, { key: "state", complete: "postal-address-region" }],
  [{ key: "zip", complete: "postal-code" }, { key: "country", complete: "country" }],
];

/** Where to post an order, field by field, like the web checkout. */
export default function ShopAddressFields({ value, onChange }: { value: ShopRecipient; onChange: (next: ShopRecipient) => void }) {
  const { t } = useTranslation();
  const label: Record<keyof ShopRecipient, string> = {
    name: t("shopAddress.name"),
    address1: t("shopAddress.address1"),
    address2: t("shopAddress.address2"),
    city: t("shopAddress.city"),
    state: t("shopAddress.state"),
    zip: t("shopAddress.zip"),
    country: t("shopAddress.country"),
  };
  return (
    <View className="mb-3">
      <Text className="text-white text-sm font-semibold mb-2">{t("liveShop.shippingAddress")}</Text>
      {ROWS.map((row) => (
        <View key={row[0].key} className="flex-row" style={{ gap: 8, marginBottom: 8 }}>
          {row.map(({ key, complete }) => (
            <View key={key} className="flex-1">
              <Text className="text-white/80 text-xs mb-1">{label[key]}</Text>
              <TextInput
                value={value[key]}
                onChangeText={(text) => onChange({ ...value, [key]: text })}
                accessibilityLabel={label[key]}
                autoComplete={complete}
                autoCapitalize={key === "zip" ? "characters" : "words"}
                autoCorrect={false}
                maxLength={200}
                className="bg-white/5 border border-white/10 rounded-[12px] px-3 py-2.5 text-white text-sm"
              />
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}
