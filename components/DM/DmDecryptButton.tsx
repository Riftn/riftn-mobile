import React from "react";
import { ActivityIndicator, Alert, Pressable, Text } from "react-native";
import { useTranslation } from "react-i18next";
import { isExternalSigner } from "../../libs/provider.registry";
import Icon from "../ui/Icon";

export function DmDecryptButton({ grouped, ink, busy, onDecrypt, onLongPress }: {
  grouped?: boolean;
  ink: string;
  busy: boolean;
  onDecrypt?: () => void;
  onLongPress?: () => void;
}) {
  const { t } = useTranslation();
  const label = grouped ? t("messages.decryptMessages") : t("messages.decryptMessage");
  const disabled = busy || !onDecrypt;
  const request = () => {
    if (busy || !onDecrypt) return;
    // External wallets already present their own signing request.
    if (isExternalSigner()) return onDecrypt();
    Alert.alert(label, t("messages.confirmDecryption"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("common.confirm"), onPress: () => onDecrypt() },
    ]);
  };
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ busy, disabled }}
      disabled={disabled} onPress={request} onLongPress={onLongPress}
      className={`min-h-[44px] flex-row items-center gap-2 px-4 ${grouped ? "rounded-[10px] border border-theme-neutrals-800" : ""}`}>
      {busy ? <ActivityIndicator size="small" color={ink} /> : <Icon name="Lock" size={14} color={ink} />}
      <Text className="text-[14px] font-semibold" style={{ color: ink }}>{label}</Text>
    </Pressable>
  );
}
