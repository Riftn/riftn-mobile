import React, { useEffect, useRef } from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "./Icon";
import { KitButton, PageEmpty } from "../page/PageKit";
import { onBackOnline } from "../../libs/network-online";

interface LoadErrorStateProps {
  /** Already-translated line explaining what failed to load. "Couldn't load" unless given. */
  message?: string;
  onRetry: () => unknown;
  /** The page's own picture (a theme icon), on a page that shows nothing else. */
  art?: string;
  /** For a drawer, or one list among others on a page: the line and Retry, no picture. */
  compact?: boolean;
  /** Side padding of the list it sits in (see PageEmpty). */
  gutter?: number;
}

/**
 * Error state for a list whose fetch failed. Without it a failed load renders
 * the list's empty state, which tells the user they have nothing when the
 * truth is we could not ask. It asks again by itself once the phone is back
 * online.
 */
export default function LoadErrorState({ message, onRetry, art, compact, gutter }: LoadErrorStateProps) {
  const { t } = useTranslation();
  const again = useRef(onRetry);
  again.current = onRetry;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Queries that failed are asked again by App itself, which takes this off
    // the screen first: the wait keeps that from becoming two requests.
    const off = onBackOnline(() => {
      timer = setTimeout(() => void again.current(), 400);
    });
    return () => {
      clearTimeout(timer);
      off();
    };
  }, []);
  const line = message ?? t("common.failedToLoad");
  const retry = <KitButton variant="quiet" label={t("common.retry")} onPress={() => void onRetry()} />;
  if (compact) {
    return (
      <View style={{ alignItems: "center", gap: 10, paddingVertical: 20 }}>
        <Text className="text-theme-neutrals-400 text-sm text-center">{line}</Text>
        {retry}
      </View>
    );
  }
  return (
    <PageEmpty
      icon={art ?? <View style={{ marginBottom: 16 }}><Icon name="WifiOff" size={40} color="#A1A1AA" /></View>}
      title={line}
      action={retry}
      gutter={gutter}
    />
  );
}
