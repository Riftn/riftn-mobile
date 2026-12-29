import React, { useCallback, useEffect, useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import PrimaryButton from "../ui/PrimaryButton";
import CustomSwitch from "../ui/CustomSwitch";
import SwitchLine from "../ui/SwitchLine";
import Icon, { type IconName } from "../ui/Icon";
import { notificationAccentFill } from "./notificationAccent";
import { useAppTheme } from "../../context/ThemeContext";
import { useAuthActions, useUser } from "../../context/AuthContext";
import {
  type NotificationPreferenceKey,
  type NotificationPreferences,
  getDefaultNotificationPreferences,
  mergePreferences,
  updateNotificationPreferences,
} from "../../services/push/push.service";
import { toastError } from "../../libs";
import { READ_BUTTON_PLACES, setReadButtonPlace, useReadButtonPlace } from "../../libs/readButton";
import { useCreatorTipPrefs } from "../../libs/creator-tip-prefs";

interface QuickSettingsSheetProps {
  visible: boolean;
  onClose: () => void;
  onDismiss: () => void;
  hasUnread: boolean;
  canClear: boolean;
  /** Left out while signed out. */
  onCatchUp?: () => void;
  onMarkAllRead: () => void;
  onClearAll: () => void;
  onOpenAllSettings: () => void;
}

const FG = "#F4F4F5";
const MUTED = "#8B8D90";
const HAIRLINE = "#27272A";

/** The six switches web's notifications page carries, in web's order. */
const ROWS: { key: NotificationPreferenceKey; icon: IconName; title: string }[] = [
  { key: "likes", icon: "Heart", title: "notifications.likes" },
  { key: "comments", icon: "MessageSquareText", title: "notifications.comments" },
  { key: "newFollowers", icon: "UserPlus", title: "notifications.follows" },
  { key: "tips", icon: "Gem", title: "notifications.tips" },
  { key: "subscriptions", icon: "Star", title: "notifications.subscriptions" },
  { key: "livestreamStart", icon: "Zap", title: "notifications.livestreams" },
];

function readPrefs(user: unknown): NotificationPreferences {
  const raw = (user as { notificationPreferences?: unknown } | null)?.notificationPreferences;
  if (!raw) return getDefaultNotificationPreferences();
  try {
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    return mergePreferences(getDefaultNotificationPreferences(), parsed);
  } catch {
    return getDefaultNotificationPreferences();
  }
}

/**
 * The notifications page's settings sheet, matching web's: catch me up, mark
 * all read, clear all, and the per-type switches, which save to the same account
 * preferences as Settings > Notifications. The full screen is one tap away.
 */
const QuickSettingsSheet: React.FC<QuickSettingsSheetProps> = ({
  visible,
  onClose,
  onDismiss,
  hasUnread,
  canClear,
  onCatchUp,
  onMarkAllRead,
  onClearAll,
  onOpenAllSettings,
}) => {
  const { t } = useTranslation();
  // Colours are written for the dark theme: the sheet is a Modal, outside the
  // themed root's class variables, and System Light's tone pass inverts these.
  const { skin, accent } = useAppTheme();
  const accentFill = skin ? notificationAccentFill(accent) : FG;
  const accentInk = '#09090B';
  const user = useUser();
  const account = user as { walletAddress?: string | null; address?: string | null } | null;
  const tips = useCreatorTipPrefs(account?.walletAddress || account?.address);
  const { patchUser } = useAuthActions();
  const readButton = useReadButtonPlace();
  const readButtonLabels = { off: t("autoTranslate.off"), left: t("notifications.readButtonLeft"), right: t("notifications.readButtonRight"), move: t("notifications.readButtonMove") };
  const [prefs, setPrefs] = useState<NotificationPreferences>(() => readPrefs(user));

  // Re-read the account's saved values each time the sheet opens.
  useEffect(() => {
    if (visible) setPrefs(readPrefs(user));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const toggle = useCallback((key: NotificationPreferenceKey, value: boolean) => {
    setPrefs((prev) => {
      const next = { ...prev, inApp: { ...prev.inApp, [key]: value } };
      updateNotificationPreferences(next)
        .then((ok) => {
          if (ok) patchUser?.({ notificationPreferences: next } as any).catch(() => {});
          else toastError(null, t("toasts.failed_to_save_settings"));
        })
        .catch((e) => toastError(e, t("toasts.failed_to_save_settings")));
      return next;
    });
  }, [patchUser, t]);

  return (
    <GlassModal surface="theme" visible={visible} onClose={onClose} onDismiss={onDismiss} presentation="bottom" opaque scrollable dragFromContent maxHeight="85%">
      {/* A handle, no close button: drag down anywhere on it (once its list is
          at the top) or tap outside to close. */}
      <View style={{ alignItems: "center", paddingTop: 10 }}>
        <View style={{ width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.4)" }} />
      </View>
      <View style={{ paddingHorizontal: 20, paddingTop: 10, paddingBottom: 12 }}>
        <Text style={{ fontSize: 18, fontWeight: "700", color: FG, marginBottom: 12 }}>
          {t("notifications.settings")}
        </Text>

        {onCatchUp ? (
          <TouchableOpacity
            onPress={onCatchUp}
            accessibilityRole="button"
            style={{ flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44, marginBottom: 10 }}
          >
            <Icon name="Sparkles" size={19} color={FG} />
            <Text style={{ flex: 1, fontSize: 14.5, color: FG }}>
              {t("notifications.catchUp.title", { defaultValue: "Catch me up" })}
            </Text>
            <View style={{ opacity: 0.5 }}><Icon name="ChevronRight" size={18} color={FG} /></View>
          </TouchableOpacity>
        ) : null}

        <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8, marginBottom: 14 }}>
          <TouchableOpacity
            onPress={() => { onMarkAllRead(); onClose(); }}
            disabled={!hasUnread}
            accessibilityRole="button"
            style={{ flexDirection: "row", alignItems: "center", gap: 6, height: 32, paddingHorizontal: 14, borderRadius: 8, backgroundColor: accentFill, opacity: hasUnread ? 1 : 0.45 }}
          >
            <Icon name="CheckCheck" size={15} color={accentInk} />
            <Text style={{ fontSize: 13, fontWeight: "600", color: accentInk }}>
              {t("notifications.markAllRead")}
            </Text>
          </TouchableOpacity>
          <PrimaryButton
            title={t("notifications.clearAll")}
            icon="Trash2"
            neutral
            disabled={!canClear}
            onPress={onClearAll}
            hitSlop={2}
          />
        </View>

        <Text style={{ fontSize: 12, fontWeight: "600", marginBottom: 8, color: MUTED }}>
          {t("notifications.readButton")}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 16 }}>
          {READ_BUTTON_PLACES.map((place) => (
            <TouchableOpacity
              key={place}
              onPress={() => setReadButtonPlace(place)}
              accessibilityRole="radio"
              accessibilityState={{ checked: readButton === place }}
              hitSlop={{ top: 5, bottom: 5 }}
              style={{ height: 34, justifyContent: "center", paddingHorizontal: 12, borderRadius: 9, backgroundColor: readButton === place ? accentFill : "rgba(255,255,255,0.08)" }}
            >
              <Text style={{ fontSize: 13, fontWeight: "600", color: readButton === place ? accentInk : FG }}>{readButtonLabels[place]}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={{ fontSize: 12, fontWeight: "600", marginBottom: 4, color: MUTED }}>
          {t("notifications.notificationTypes")}
        </Text>
        {ROWS.map((row) => (
          <SwitchLine key={row.key} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 }}>
            <Icon name={row.icon} size={19} color={FG} />
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 14.5, color: FG }}>{t(row.title)}</Text>
            </View>
            <CustomSwitch accessibilityLabel={t(row.title)} value={prefs.inApp[row.key] !== false} onValueChange={(v) => toggle(row.key, v)} />
          </SwitchLine>
        ))}
        <SwitchLine style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 }}>
          <Icon name="Lightbulb" size={19} color={FG} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 14.5, color: FG }}>{t("creatorTip.setting", "Creator tips")}</Text>
            <Text style={{ fontSize: 12.5, color: MUTED }}>{t("creatorTip.settingDesc", "One short tip a week from your own numbers")}</Text>
          </View>
          <CustomSwitch accessibilityLabel={t("creatorTip.setting", "Creator tips")} value={!!tips.prefs && tips.prefs.pace !== "off"} onValueChange={(on) => tips.setPace(on ? "week" : "off")} />
        </SwitchLine>

        <TouchableOpacity
          onPress={() => { onClose(); onOpenAllSettings(); }}
          accessibilityRole="button"
          style={{ flexDirection: "row", alignItems: "center", paddingTop: 12, marginTop: 4, borderTopWidth: 1, borderTopColor: HAIRLINE }}
        >
          <Text style={{ flex: 1, fontSize: 14.5, color: FG }}>
            {t("notifications.allSettings", "All notification settings")}
          </Text>
          <View style={{ opacity: 0.5 }}><Icon name="ChevronRight" size={18} color={FG} /></View>
        </TouchableOpacity>
      </View>
    </GlassModal>
  );
};

export default QuickSettingsSheet;
