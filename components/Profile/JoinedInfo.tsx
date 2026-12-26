/**
 * The joined date on a profile, shown as plain text in the row under the
 * counts, on every profile.
 */
import React from "react";
import { Text } from "react-native";
import { useTranslation } from "react-i18next";

export default function JoinedInfo({ date }: { date?: string | null }) {
  const { t } = useTranslation();
  if (!date) return null;
  return (
    <Text testID="profile-joined" className="text-zinc-400 text-xs" numberOfLines={1}>
      {t("profile.joined")} {date}
    </Text>
  );
}
