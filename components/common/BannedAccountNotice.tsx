/**
 * BannedAccountNotice: what a banned account is told. A ban leaves the sign-in
 * and the wallet open and closes everything else, and the API refuses the rest
 * with `403 ACCOUNT_BANNED`.
 *
 * `variant="panel"` sits at the top of the wallet: what is still open, the
 * reason, how to appeal and how to delete the account. `variant="line"` is the
 * one-line form for an input that is still on screen when a ban lands.
 */
import React, { memo } from "react";
import { View, Text, Linking } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { useBannedAccount } from "../../hooks/useBannedAccount";
import { ScreenNames } from "../../navigation/ScreenNames";
import { KitButton, PageSection } from "../page/PageKit";

const DELETE_ACCOUNT_URL = "https://riftn.com/delete-account";

interface BannedAccountNoticeProps {
  variant?: "panel" | "line";
  /** The team has frozen this account's tokens. */
  held?: boolean;
  className?: string;
}

const BannedAccountNoticeComponent: React.FC<BannedAccountNoticeProps> = ({
  variant = "panel",
  held,
  className = "",
}) => {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const { isBanned, bannedReason } = useBannedAccount();

  if (!isBanned) return null;

  if (variant === "line") {
    return (
      <View
        className={`flex-row items-center rounded-lg border border-amber-500/25 bg-amber-500/10 px-3 py-2 ${className}`}
      >
        <Ionicons name="ban-outline" size={14} color="#FCD34D" />
        <Text className="flex-1 ml-1.5 text-[12px] text-amber-200">
          {t("banned.line")}
        </Text>
      </View>
    );
  }

  const line = { color: "rgba(255,255,255,0.8)", fontSize: 14, lineHeight: 20 } as const;
  return (
    <PageSection title={t("banned.title")}>
      <View accessibilityRole="alert" style={{ gap: 8 }}>
        <Text style={line}>{t("banned.walletOnly")}</Text>
        {bannedReason ? <Text style={line}>{t("banned.reason", { reason: bannedReason })}</Text> : null}
        {held ? <Text style={[line, { color: "#FFFFFF", fontWeight: "600" }]}>{t("banned.held")}</Text> : null}
      </View>
      <View style={{ marginTop: 14, gap: 8 }}>
        <KitButton label={t("banned.appeal")} onPress={() => navigation.navigate(ScreenNames.Moderation as never)} />
        <KitButton variant="quiet" label={t("banned.deleteAccount")} onPress={() => { void Linking.openURL(DELETE_ACCOUNT_URL); }} />
      </View>
    </PageSection>
  );
};

export const BannedAccountNotice = memo(BannedAccountNoticeComponent);
export default BannedAccountNotice;
