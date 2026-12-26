import React from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import Icon, { type IconName } from "./Icon";
import { KitButton, PageEmpty } from "../page/PageKit";

interface LoadErrorStateProps {
  /** Already-translated line explaining what failed to load. */
  message: string;
  onRetry: () => void;
  icon?: IconName;
}

/**
 * Error state for a list whose fetch failed. Without it a failed load renders
 * the list's empty state, which tells the user they have nothing when the
 * truth is we could not ask.
 */
export default function LoadErrorState({ message, onRetry, icon = "WifiOff" }: LoadErrorStateProps) {
  const { t } = useTranslation();
  return (
    <PageEmpty
      icon={<View style={{ marginBottom: 16 }}><Icon name={icon} size={40} color="#A1A1AA" /></View>}
      title={message}
      action={<KitButton variant="quiet" label={t("common.retry")} onPress={onRetry} />}
    />
  );
}
