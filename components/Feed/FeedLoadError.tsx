import React from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { KitButton, PageEmpty } from "../page/PageKit";

/** A feed that could not load and has nothing saved to show: the reason, and one way on. */
export default function FeedLoadError({ message, onRetry, fill = true }: { message: string; onRetry: () => void; fill?: boolean }) {
  const { t } = useTranslation();
  return (
    <View accessibilityLiveRegion="polite" style={{ flex: fill ? 1 : undefined, justifyContent: "center", paddingHorizontal: 12 }}>
      <PageEmpty title={message} action={<KitButton label={t("common.retry")} onPress={onRetry} />} />
    </View>
  );
}
