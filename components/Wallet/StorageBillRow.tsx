import React, { useState } from "react";
import { Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { DIGITAL_PURCHASES_ENABLED } from "../../config/storefront";
import { ScreenNames } from "../../navigation/ScreenNames";
import { APP_TOKENS_QUERY_KEY } from "../../hooks/useAppTokens";
import { toastError, toastSuccess } from "../../libs/toast";
import { getStorageBill, payStorageBill, type StorageBill } from "../../services/nft.service";
import { KitButton } from "../page/PageKit";

/**
 * Another year of storage for minted lives and videos. Shows from 30 days
 * before the year ends, and until it is paid.
 */
export default function StorageBillRow({ address, bill: preview }: { address?: string | null; bill?: StorageBill }) {
  const { t, i18n } = useTranslation();
  const navigation = useNavigation<any>();
  const queryClient = useQueryClient();
  const [paying, setPaying] = useState(false);
  const key = ["mint-storage-bill", address?.toLowerCase()];
  const { data } = useQuery({ queryKey: key, queryFn: getStorageBill, enabled: !preview && !!address, staleTime: 60_000, retry: 1 });
  const bill = preview ?? data;
  if (!bill?.tokens || !bill.dueAt) return null;
  const amount = bill.tokens.toLocaleString();

  const renew = async () => {
    if (!bill.enough) {
      toastError(t("mintStorage.short", { defaultValue: "You need {{amount}} tokens to renew.", amount }));
      return;
    }
    setPaying(true);
    try {
      queryClient.setQueryData(key, await payStorageBill(bill.tokens));
      void queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] });
      toastSuccess(t("mintStorage.renewed", { defaultValue: "Storage renewed for 1 year" }));
    } catch (e: any) {
      void queryClient.invalidateQueries({ queryKey: key });
      toastError(e?.message || t("mintStorage.failed", { defaultValue: "Couldn't renew. Try again." }));
    } finally {
      setPaying(false);
    }
  };

  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12, paddingVertical: 12 }}>
      <Text className="text-white text-sm font-medium" style={{ flexGrow: 1, flexShrink: 1, flexBasis: 140 }}>
        {bill.paused
          ? t("mintStorage.paused", { defaultValue: "Posting is paused until you renew your storage" })
          : t("mintStorage.ends", { defaultValue: "Storage ends {{date}}", date: new Date(bill.dueAt).toLocaleDateString(i18n.language.replace("_", "-"), { day: "numeric", month: "short" }) })}
      </Text>
      {bill.premium ? (
        <KitButton label={t("mintStorage.renew", { defaultValue: "Renew for {{amount}} tokens", amount })} disabled={paying} onPress={() => { void renew(); }} />
      ) : DIGITAL_PURCHASES_ENABLED ? (
        <KitButton label={t("mintStorage.getPremium", { defaultValue: "Get Premium to renew" })} onPress={() => navigation.navigate(ScreenNames.Premium)} />
      ) : null}
    </View>
  );
}
