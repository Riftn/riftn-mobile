import React from "react";
import { useTranslation } from "react-i18next";
import Animated, { FadeIn, FadeOut, useReducedMotion } from "react-native-reanimated";
import { Text } from "react-native";

type Typer = { displayName?: string | null; username?: string | null };

/** Who is writing in a live's chat, on one line above the box. */
const LiveTypingLine: React.FC<{ typers: Typer[] }> = ({ typers }) => {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  if (!typers.length) return null;
  const names = typers.map((u) => u.displayName || u.username || t("liveChat.someone"));
  const words = names.length === 1
    ? t("liveChat.oneTyping", { name: names[0] })
    : names.length < 4
      ? t("liveChat.fewTyping", { names: names.join(", ") })
      : t("liveChat.manyTyping", { count: names.length });
  return (
    <Animated.View
      entering={reduceMotion ? undefined : FadeIn.duration(160)}
      exiting={reduceMotion ? undefined : FadeOut.duration(120)}
      pointerEvents="none"
      accessibilityLiveRegion="polite"
      style={{ paddingHorizontal: 12, paddingVertical: 2 }}
    >
      <Text
        numberOfLines={1}
        style={{ color: "rgba(255,255,255,0.85)", fontSize: 12, lineHeight: 16, textShadowColor: "rgba(0,0,0,0.7)", textShadowRadius: 2, textShadowOffset: { width: 0, height: 1 } }}
      >
        {words}
      </Text>
    </Animated.View>
  );
};

export default React.memo(LiveTypingLine);
