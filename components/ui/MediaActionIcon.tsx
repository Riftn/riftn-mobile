import React from "react";
import { View, type ViewStyle } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useAppTheme } from "../../context/ThemeContext";
import Icon, { type IconName } from "./Icon";

// Shared screens retain their original glyphs outside the two media themes.
const artwork = {
  camera: "Camera", pencil: "Pencil", "share-social": "Share",
  "wallet-outline": "Wallet", "copy-outline": "Copy", "globe-outline": "Globe",
  "musical-notes": "Music", play: "Play", pause: "Pause",
  "chevron-forward": "ChevronRight", "chevron-down": "ChevronRight",
  "stats-chart-outline": "BarChart3", "lock-closed": "Lock",
  "lock-closed-outline": "Lock", "chatbubble-ellipses-outline": "MessageCircle",
  "chatbubble-outline": "MessageCircle", "people-outline": "Users",
  calendar: "Calendar", "calendar-outline": "Calendar", "diamond-outline": "Gem",
  "videocam-off-outline": "VideoOff",
} as const satisfies Record<string, IconName>;

type Props = {
  name: keyof typeof artwork;
  size: number;
  color: string;
  style?: Pick<ViewStyle, "marginRight">;
  className?: string;
};

export default function MediaActionIcon({ name, size, color, style, className }: Props) {
  const { theme } = useAppTheme();
  if (theme !== "scroller" && theme !== "immersive") {
    return <Ionicons name={name} size={size} color={color} style={style} className={className} />;
  }
  const glyph = <Icon name={artwork[name]} size={size} color={color} />;
  if (!style && !className && name !== "chevron-down") return glyph;
  return (
    <View className={className} style={[style, name === "chevron-down" && { transform: [{ rotate: "90deg" }] }]}>
      {glyph}
    </View>
  );
}
