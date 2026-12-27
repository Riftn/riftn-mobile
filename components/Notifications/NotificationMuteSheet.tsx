import React, { useState } from "react";
import { Text, View } from "react-native";
import Animated, { FadeIn } from "react-native-reanimated";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import PrimaryButton from "../ui/PrimaryButton";
import { MOTION } from "../../theme/motion";
import { useUser } from "../../context/AuthContext";
import { toastError, toastInfo } from "../../libs/toast";
import {
  mutedAccountsKey,
  notificationMuteKey,
  setNotificationMutedAccount,
  setNotificationTypeEnabled,
} from "../../libs/notificationMute";
import type { KeepTarget, NotificationKeepActions } from "../../hooks/useNotificationKeeps";
import { KeepOptions, ReminderTimes } from "./NotificationKeepOptions";

/**
 * The sheet a held notification or its ⋯ opens: put it aside for later or set a reminder,
 * mute this kind of notification, mute notifications from this person, or (on
 * a reply) the reply thread. Mutes are undone from Settings > Notifications.
 */
export function canOpenNotificationMute(type: string | undefined, actorAddress?: string | null, me?: string | null) {
  return !!notificationMuteKey(type) || isOtherAccount(actorAddress, me);
}

function isOtherAccount(actorAddress?: string | null, me?: string | null) {
  return !!actorAddress && /^0x[0-9a-f]{40}$/i.test(actorAddress) && actorAddress.toLowerCase() !== me?.toLowerCase();
}

export default function NotificationMuteSheet({
  visible,
  type,
  actorAddress,
  actorName,
  onThread,
  keepTarget,
  keepActions,
  initialView = "options",
  onSelect,
  onClose,
}: {
  visible: boolean;
  type?: string;
  actorAddress?: string | null;
  actorName?: string | null;
  onThread?: () => void;
  keepTarget?: KeepTarget;
  /** Missing while the server cannot keep notifications: those choices are left out. */
  keepActions?: NotificationKeepActions;
  /** Remind me on a row opens the sheet on its times. */
  initialView?: "options" | "times";
  /** Start picking several, with this one picked. */
  onSelect?: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const user = useUser();
  const me = user?.walletAddress || user?.address;
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [view, setView] = useState(initialView);
  const [wheel, setWheel] = useState(false);
  const key = notificationMuteKey(type);
  const canMuteActor = isOtherAccount(actorAddress, me);
  const typeLabel = key ? t(`notifications.muteType.${key}`) : "";
  const name = actorName ? `@${actorName.replace(/^@/, "")}` : t("notifications.muteThisAccount", "this account");

  const muteType = async (enabled: boolean) => {
    if (!key) return;
    setBusy(true);
    const ok = await setNotificationTypeEnabled(key, enabled);
    setBusy(false);
    if (!ok) { toastError(null, t("notifications.muteFailed", "Couldn’t save that. Try again.")); return; }
    if (!enabled) {
      onClose();
      toastInfo(t("notifications.mutedTypeToast", { type: typeLabel, defaultValue: "Muted {{type}} notifications" }), {
        actionLabel: t("common.undo", "Undo"),
        onActionPress: () => void muteType(true),
      });
    }
  };

  const muteActor = async (muted: boolean) => {
    if (!actorAddress) return;
    setBusy(true);
    try {
      await setNotificationMutedAccount(actorAddress, muted);
      void queryClient.invalidateQueries({ queryKey: mutedAccountsKey(me) });
      if (muted) {
        onClose();
        toastInfo(t("notifications.mutedActorToast", { name, defaultValue: "Muted notifications from {{name}}" }), {
          actionLabel: t("common.undo", "Undo"),
          onActionPress: () => void muteActor(false),
        });
      }
    } catch (error) {
      toastError(error, t("notifications.muteFailed", "Couldn’t save that. Try again."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <GlassModal visible={visible} onClose={onClose} dismissible={!busy} presentation="bottom" dragFromContent={!wheel} opaque>
      <View className="gap-2 p-5" accessibilityViewIsModal>
        {view === "times" && keepTarget && keepActions ? (
          <Animated.View key="times" entering={FadeIn.duration(MOTION.quick)} style={{ gap: 8 }}>
            <Text className="mb-1 text-base font-semibold" style={{ color: "#F4F4F5" }} accessibilityRole="header">
              {t("notifications.remindMe", "Remind me")}
            </Text>
            <ReminderTimes target={keepTarget} actions={keepActions} onWheel={() => setWheel(true)} onClose={onClose} />
          </Animated.View>
        ) : (
          <View className="gap-2">
            <Text className="mb-1 text-base font-semibold" style={{ color: "#F4F4F5" }} accessibilityRole="header">
              {t("notifications.moreOptions", "Notification options")}
            </Text>
            {keepTarget && keepActions && (
              <KeepOptions target={keepTarget} actions={keepActions} onRemind={() => setView("times")} onClose={onClose} />
            )}
            {key && (
              <PrimaryButton
                neutral
                icon="BellOff"
                title={t("notifications.muteTypeAction", { type: typeLabel, defaultValue: "Mute {{type}} notifications" })}
                onPress={() => void muteType(false)}
                disabled={busy}
              />
            )}
            {canMuteActor && (
              <PrimaryButton
                neutral
                icon="User"
                title={t("notifications.muteActorAction", { name, defaultValue: "Mute notifications from {{name}}" })}
                onPress={() => void muteActor(true)}
                disabled={busy}
              />
            )}
            {onThread && (
              <PrimaryButton
                neutral
                icon="Bell"
                title={t("notifications.threadSettings", "Thread notifications")}
                onPress={() => { onClose(); onThread(); }}
                disabled={busy}
              />
            )}
            {onSelect && (
              <PrimaryButton
                neutral
                icon="LayoutList"
                title={t("notifications.select", "Select")}
                onPress={() => { onClose(); onSelect(); }}
                disabled={busy}
              />
            )}
          </View>
        )}
        <PrimaryButton neutral title={t("common.cancel", "Cancel")} onPress={onClose} disabled={busy} />
      </View>
    </GlassModal>
  );
}
