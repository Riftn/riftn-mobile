import React from "react";
import { Text, View, type StyleProp, type ViewStyle } from "react-native";
import { useTranslation } from "react-i18next";
import { SvgXml } from "react-native-svg";
import { AuthButton, authText } from "./AuthControls";
import { telegramIcon } from "./SocialLoginIcons";

interface Props {
  /** Send the same code to the email linked to this number. */
  onEmail?: () => void;
  onTelegram?: () => void;
  busy?: string;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** Other ways in for someone whose text never came. */
export default function PhoneBackups({ onEmail, onTelegram, busy, disabled, style }: Props) {
  const { t } = useTranslation();
  if (!onEmail && !onTelegram) return null;
  return (
    <View style={[{ gap: 12 }, style]}>
      <Text style={[authText.body, { textAlign: "center" }]}>{t("loginModal.noText")}</Text>
      {onEmail ? (
        <AuthButton
          icon="mail"
          label={t("loginModal.codeByEmail")}
          onPress={onEmail}
          loading={busy === "phone-email"}
          disabled={disabled}
        />
      ) : null}
      {onTelegram ? (
        <AuthButton
          renderIcon={(color, size) => (
            <SvgXml xml={telegramIcon("currentColor")} color={color} width={size} height={size} />
          )}
          label={t("loginModal.continueTelegram")}
          onPress={onTelegram}
          loading={busy === "telegram"}
          disabled={disabled}
        />
      ) : null}
    </View>
  );
}
