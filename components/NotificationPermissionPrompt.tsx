import React from "react";
import { View, Text } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import GlassModal from "./ui/GlassModal";
import { KitButton } from "./page/PageKit";
import { theme } from "../theme";
import { useTranslation } from "react-i18next";

interface NotificationPermissionPromptProps {
  visible: boolean;
  /** Dismiss without touching the OS permission API. */
  onDecline: () => void;
  /** User opted in — the caller then raises the real system dialog. */
  onAllow: () => void;
}

/**
 * Branded pre-prompt ("soft ask") shown before the OS notification dialog.
 *
 * The system dialog itself cannot be restyled or repositioned by an app, so
 * this stands in front of it: it explains the value in Riftn's own chrome and
 * only lets the OS prompt appear once the user has said yes. On iOS that also
 * preserves `canAskAgain` — a decline here never burns the one system prompt
 * the platform allows.
 */
const NotificationPermissionPrompt: React.FC<NotificationPermissionPromptProps> = ({
  visible,
  onDecline,
  onAllow,
}) => {
  const { t } = useTranslation();
  return (
    <GlassModal
      visible={visible}
      onClose={onDecline}
      presentation="center"
      blurIntensity={80}
    >
      <View className="rounded-xl p-6 mx-6">
        {/* Icon */}
        <View className="items-center mb-4">
          <Ionicons
            name="notifications-outline"
            size={48}
            color={theme.colors.accent}
          />
        </View>

        {/* Title */}
        <Text className="text-white text-2xl font-bold text-center mb-5">
          {t("notifPrompt.stayInLoop")}
        </Text>

        {/* What they get */}
        <View className="mb-5 gap-3">
          <PromptRow icon="cash-outline" label={t("notifPrompt.rowTips")} />
          <PromptRow icon="chatbubble-outline" label={t("notifPrompt.rowReplies")} />
          <PromptRow icon="radio-outline" label={t("notifPrompt.rowLive")} />
        </View>

        <Text className="text-theme-neutrals-300 text-sm text-center mb-6">
          {t("notifPrompt.chooseInSettings")}
        </Text>

        {/* Buttons */}
        <View className="gap-3">
          <KitButton label={t("notifPrompt.turnOn")} onPress={onAllow} />
          <KitButton variant="quiet" label={t("ppv.notNow")} onPress={onDecline} />
        </View>
      </View>
    </GlassModal>
  );
};

const PromptRow: React.FC<{
  icon: React.ComponentProps<typeof Ionicons>["name"];
  label: string;
}> = ({ icon, label }) => (
  <View className="flex-row items-center gap-3">
    <Ionicons name={icon} size={18} color={theme.colors.accentSecondary} />
    <Text className="text-theme-neutrals-100 text-sm flex-1 leading-5">{label}</Text>
  </View>
);

export default NotificationPermissionPrompt;
