import React, { useState } from "react";
import { Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { apiClient } from "../../libs/api.client";
import { useUser } from "../../context/AuthContext";
import GlassModal from "../ui/GlassModal";
import CustomSwitch from "../ui/CustomSwitch";
import SwitchLine from "../ui/SwitchLine";
import SkeletonBlock from "../Feed/SkeletonBlock";
import PrimaryButton from "../ui/PrimaryButton";

/** The size of the switch that takes its place. */
const SWITCH = { width: 46, height: 28, borderRadius: 14 } as const;

export interface ReplyThreadTarget {
  tokenId: number | string;
  commentId: number | string;
}

export default function ReplyThreadSettings({
  target,
  onClose,
}: {
  target: ReplyThreadTarget | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const user = useUser();
  const address = user?.walletAddress || user?.address;
  const queryClient = useQueryClient();
  const path = target && `/notification/reply-thread/${Number(target.tokenId)}/${Number(target.commentId)}`;
  const queryKey = ["reply-thread-settings", address, path];
  const [saveFailed, setSaveFailed] = useState(false);
  const status = useQuery({
    queryKey,
    enabled: !!path && !!address,
    queryFn: () => apiClient.get<{ muted: boolean }>(path!, { isAuthRequired: true }),
    retry: false,
  });
  const update = useMutation({
    mutationFn: (muted: boolean) => apiClient.patch<{ muted: boolean }>(path!, { muted }, { isAuthRequired: true }),
    onSuccess: (_, muted) => {
      queryClient.setQueryData(queryKey, { muted });
      void queryClient.invalidateQueries({ queryKey: ["reply-thread-settings", address] });
    },
    onError: () => setSaveFailed(true),
  });
  function close() {
    setSaveFailed(false);
    onClose();
  }
  // The switch moves with the tap; the server's answer settles it.
  const muted = update.isPending ? update.variables : status.data?.muted;
  return (
    <GlassModal visible={!!target && !!address} onClose={close} dismissible={!update.isPending} presentation="center" backdropScope="panel">
      <View className="gap-3 p-5" accessibilityViewIsModal>
        <Text className="text-lg font-bold text-theme-neutrals-100" accessibilityRole="header">
          {t("notifications.title")}
        </Text>
        <SwitchLine className="flex-row items-center justify-between gap-4" style={{ minHeight: 32 }}>
          <Text className="flex-1 text-sm text-theme-neutrals-200">{t("notifications.muteThread", "Mute replies")}</Text>
          {status.isLoadingError ? (
            <PrimaryButton neutral size="sm" title={t("common.retry", "Retry")} onPress={() => void status.refetch()} loading={status.isFetching} />
          ) : muted === undefined ? (
            <SkeletonBlock style={SWITCH} />
          ) : (
            <CustomSwitch
              value={muted}
              onValueChange={(next) => { setSaveFailed(false); update.mutate(next); }}
              disabled={update.isPending}
              accessibilityLabel={t("notifications.muteThread", "Mute replies")}
            />
          )}
        </SwitchLine>
        {saveFailed && (
          <Text className="text-sm text-theme-neutrals-300" accessibilityRole="alert">
            {t("notifications.threadSettingsError", "Couldn’t update thread notifications. Try again.")}
          </Text>
        )}
      </View>
    </GlassModal>
  );
}
