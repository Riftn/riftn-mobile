import React, { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "../../context/ThemeContext";
import { setAppPref, useAppPrefs } from "../../hooks/useAppPrefs";
import { CHAT_COLOUR_MODES, chatColourMode, type ChatColourMode } from "../../libs/chat-people-colours";
import { CF_ME, GradientFill, useColourful } from "./ColourfulChat";

export function useChatColourMode(): ChatColourMode {
  return chatColourMode(useAppPrefs().chatPeopleColours, useColourful());
}

export function useChatColourModeLabels(): Record<ChatColourMode, string> {
  const { t } = useTranslation();
  return { off: t("chatBubble.modeOff"), names: t("chatBubble.modeNames"), bubbles: t("chatBubble.modeBubbles") };
}

/** Off / Names / Bubbles: how people's colours show in Public Chat, as on web. */
export default function ChatColourModeSwitch({ label }: { label: string }) {
  const mode = useChatColourMode();
  const labels = useChatColourModeLabels();
  const { colors, isLight } = useAppTheme();
  const colourful = useColourful();
  const [width, setWidth] = useState(0);
  const at = CHAT_COLOUR_MODES.indexOf(mode);
  const x = useSharedValue(at);
  useEffect(() => {
    x.value = withTiming(at, { duration: 260 });
  }, [at, x]);
  const seg = Math.max(0, (width - 8) / CHAT_COLOUR_MODES.length);
  const slide = useAnimatedStyle(() => ({ transform: [{ translateX: x.value * seg }] }), [seg]);
  // hsla: the light themes' colour pass leaves these alone.
  const key = isLight ? "hsla(240,8%,7%,1)" : "hsla(0,0%,100%,1)";
  const keyInk = colourful || isLight ? "hsla(0,0%,100%,1)" : "hsla(240,8%,7%,1)";
  return (
    <View
      testID="chat-colour-mode"
      accessibilityRole="radiogroup"
      accessibilityLabel={label}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={{ flexDirection: "row", padding: 4, borderRadius: 12, backgroundColor: "rgba(244,244,245,0.07)" }}
    >
      {width > 0 ? (
        <Animated.View pointerEvents="none" style={[{ position: "absolute", top: 4, bottom: 4, left: 4, width: seg, borderRadius: 8, overflow: "hidden" }, slide]}>
          {colourful ? <GradientFill colors={CF_ME} /> : <View style={{ flex: 1, backgroundColor: key }} />}
        </Animated.View>
      ) : null}
      {CHAT_COLOUR_MODES.map((id) => (
        <Pressable
          key={id}
          testID={`chat-colour-mode-${id}`}
          accessibilityRole="radio"
          accessibilityState={{ checked: mode === id }}
          onPress={() => setAppPref("chatPeopleColours", id)}
          style={{ flex: 1, height: 44, paddingHorizontal: 6, alignItems: "center", justifyContent: "center" }}
        >
          <Text numberOfLines={1} style={{ fontSize: 14, fontWeight: "600", color: mode === id ? keyInk : colors.foreground }}>{labels[id]}</Text>
        </Pressable>
      ))}
    </View>
  );
}
