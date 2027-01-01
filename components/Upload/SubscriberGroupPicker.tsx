import React from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import { fetchSubscriberGroups } from "../../services/subscriber-groups.service";
import { Chip } from "./ListAudiencePicker";

/** Under "Subscribers": which of the creator's subscriber group chats also get the post. */
export default function SubscriberGroupPicker({ me, value, onChange }: { me?: string | null; value: string[]; onChange: (ids: string[]) => void }) {
  const { t } = useTranslation();
  const address = (me ?? "").toLowerCase();
  const { data } = useQuery({
    queryKey: ["subscriber-groups", address],
    queryFn: () => fetchSubscriberGroups(address),
    enabled: /^0x[0-9a-f]{40}$/.test(address),
    staleTime: 60_000,
  });
  const groups = Object.values(data ?? {});
  if (!groups.length) return null;
  return (
    <View className="mt-2 mb-1 flex-row flex-wrap items-center">
      <Text className="text-theme-neutrals-400 text-xs mr-2 mb-1">{t("subscriptions.alsoSendTo")}</Text>
      {groups.map((group) => (
        <Chip
          key={group.id}
          label={group.name}
          on={value.includes(group.id)}
          onPress={() => onChange(value.includes(group.id) ? value.filter((id) => id !== group.id) : [...value, group.id])}
        />
      ))}
    </View>
  );
}
