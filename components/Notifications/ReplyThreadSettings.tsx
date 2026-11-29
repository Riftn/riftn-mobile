import React, { useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { apiClient } from "../../libs/api.client";
import { useUser } from "../../context/AuthContext";
import GlassModal from "../ui/GlassModal";
import PrimaryButton from "../ui/PrimaryButton";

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
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["reply-thread-settings", address] });
      close();
    },
    onError: () => setSaveFailed(true),
  });
  function close() {
    setSaveFailed(false);
    onClose();
  }
  const muted = status.data?.muted;
  const error = saveFailed || status.isError;
  return (
    <GlassModal visible={!!target && !!address} onClose={close} dismissible={!update.isPending} presentation="center" backdropScope="panel">
      <View className="gap-3 p-5" accessibilityViewIsModal>
        <Text className="text-base font-semibold text-theme-neutrals-100" accessibilityRole="header">
          {t("notifications.threadSettings", "Thread notifications")}
        </Text>
        <Text className="text-sm text-theme-neutrals-300">
          {t("notifications.threadSettingsDescription", "Mute new reply notifications from this comment thread.")}
        </Text>
        {status.isFetching && <ActivityIndicator />}
        {error && (
          <Text className="text-sm text-theme-neutrals-100" accessibilityRole="alert">
            {t("notifications.threadSettingsError", "Couldn’t update thread notifications. Try again.")}
          </Text>
        )}
        <View className="flex-row flex-wrap justify-end gap-2">
          <PrimaryButton neutral size="sm" title={t("common.cancel", "Cancel")} onPress={close} disabled={update.isPending} />
          {status.isError ? (
            <PrimaryButton size="sm" title={t("common.retry", "Retry")} onPress={() => void status.refetch()} />
          ) : muted !== undefined && (
            <PrimaryButton
              size="sm"
              title={muted ? t("notifications.unmuteThread", "Unmute replies") : t("notifications.muteThread", "Mute replies")}
              onPress={() => update.mutate(!muted)}
              disabled={status.isFetching}
              loading={update.isPending}
            />
          )}
        </View>
      </View>
    </GlassModal>
  );
}
