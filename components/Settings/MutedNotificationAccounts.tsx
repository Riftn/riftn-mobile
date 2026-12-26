import React from "react";
import { Text, View } from "react-native";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import PrimaryButton from "../ui/PrimaryButton";
import PersonAvatar from "../common/PersonAvatar";
import { getAvatarUrl } from "../../libs";
import { toastError } from "../../libs/toast";
import { useUser } from "../../context/AuthContext";
import {
  listNotificationMutedAccounts,
  mutedAccountsKey,
  setNotificationMutedAccount,
  type NotificationMutedAccount,
} from "../../libs/notificationMute";
import { Divider } from "./SettingsPrimitives";
import { personName, personHandle } from "../../libs/person-name";
import LoadErrorState from "../ui/LoadErrorState";

/**
 * Settings > Notifications > Muted accounts: everyone muted with "Mute
 * notifications from @name" on a notification, each with Unmute. Their posts
 * were never hidden, only their notifications.
 */
export default function MutedNotificationAccounts() {
  const { t } = useTranslation();
  const user = useUser();
  const me = user?.walletAddress || user?.address;
  const queryClient = useQueryClient();
  const key = mutedAccountsKey(me);
  const { data, isLoading, isLoadingError, refetch } = useQuery({ queryKey: key, queryFn: listNotificationMutedAccounts, enabled: !!me, staleTime: 60_000 });
  const unmute = useMutation({
    mutationFn: (address: string) => setNotificationMutedAccount(address, false),
    onMutate: async (address) => {
      await queryClient.cancelQueries({ queryKey: key });
      const prev = queryClient.getQueryData<NotificationMutedAccount[]>(key);
      queryClient.setQueryData<NotificationMutedAccount[]>(key, (old) => (old ?? []).filter((a) => a.address !== address));
      return { prev };
    },
    onError: (error, _a, ctx) => {
      if (ctx?.prev) queryClient.setQueryData(key, ctx.prev);
      toastError(error, t("notifications.muteFailed", "Couldn’t save that. Try again."));
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
  if (!me) return null;
  const items = data ?? [];

  return (
    <View className="mt-6">
      <View className="flex-row items-center mb-2 ml-1">
        <Icon name="BellOff" size={13} color="#9ca3af" />
        <Text className="text-theme-neutrals-500 text-xs ml-1.5 font-semibold">
          {t("notifications.mutedAccounts", "Muted accounts")}
        </Text>
      </View>
      <Text className="text-theme-neutrals-500 text-xs mb-2 ml-1">
        {t("notifications.mutedAccountsHint", "Their posts still show. Mute someone from the ⋯ on any notification.")}
      </Text>
      {isLoadingError && <LoadErrorState compact onRetry={refetch} />}
      {!isLoading && !isLoadingError && items.length === 0 && (
        <Text className="text-theme-neutrals-400 text-sm ml-1">{t("notifications.mutedAccountsEmpty", "Nobody muted.")}</Text>
      )}
      <View className="-mx-4">
        {items.map((a, i) => {
          const handle = personHandle(a, personName(a));
          const avatar = getAvatarUrl(a.avatarImageUrl || "");
          return (
            <React.Fragment key={a.address}>
              {i > 0 && <Divider />}
              <View className="px-4 py-2.5 flex-row items-center">
                <PersonAvatar person={a} uri={avatar && avatar !== "default-avatar" ? avatar : undefined} size={32} name={a.displayName || a.username || a.address} />
                <View className="ml-3 flex-1 pr-3">
                  <Text className="text-sm font-medium text-white" numberOfLines={1}>{a.displayName || handle}</Text>
                  {!!a.displayName && <Text className="text-xs text-theme-neutrals-500" numberOfLines={1}>{handle}</Text>}
                </View>
                <PrimaryButton neutral size="sm" title={t("notifications.unmute", "Unmute")} onPress={() => unmute.mutate(a.address)} />
              </View>
            </React.Fragment>
          );
        })}
      </View>
    </View>
  );
}
