import React, { useState } from "react";
import { Text, View } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import PrimaryButton from "../ui/PrimaryButton";
import { useUser } from "../../context/AuthContext";
import { toastError, toastInfo } from "../../libs/toast";
import {
  mutedAccountsKey,
  notificationMuteKey,
  setNotificationMutedAccount,
  setNotificationTypeEnabled,
} from "../../libs/notificationMute";

/**
 * The ⋯ sheet on a notification: mute this kind of notification, mute
 * notifications from this person, or (on a reply) the reply thread. All of it
 * is undone from Settings > Notifications.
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
  onClose,
}: {
  visible: boolean;
  type?: string;
  actorAddress?: string | null;
  actorName?: string | null;
  onThread?: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const user = useUser();
  const me = user?.walletAddress || user?.address;
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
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
    <GlassModal visible={visible} onClose={onClose} dismissible={!busy} presentation="bottom" dragFromContent>
      <View className="gap-2 p-5" accessibilityViewIsModal>
        <Text className="mb-1 text-base font-semibold text-theme-neutrals-100" accessibilityRole="header">
          {t("notifications.moreOptions", "Notification options")}
        </Text>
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
        <PrimaryButton neutral title={t("common.cancel", "Cancel")} onPress={onClose} disabled={busy} />
      </View>
    </GlassModal>
  );
}
