import React from "react";
import { Platform, View, type StyleProp, type ViewStyle } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useBottomEdgeFree } from "../../libs/bottomEdgeFree";

/**
 * The frame of a full page that draws its own top, like sign-in.
 *
 * On Android the window's frame (MediaSafeArea in App) already leaves room for
 * the status bar and the system buttons. SafeAreaView left it a second time,
 * and a frame after the page was drawn, so the page dropped as it opened.
 *
 * `above`: drawn over the app, outside that frame, so the room is still this
 * view's to leave.
 */
export default function PageSafeArea({ above = false, className, style, children }: {
  above?: boolean;
  className?: string;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  // Opened from Home, the window gives the bottom strip back mid-entrance.
  // Until it has, the page holds that strip itself and nothing moves.
  const bottomFree = useBottomEdgeFree();
  if (Platform.OS !== "android") {
    return <SafeAreaView className={className} style={[FILL, style]}>{children}</SafeAreaView>;
  }
  const room: ViewStyle = above
    ? { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }
    : { paddingBottom: bottomFree ? insets.bottom : 0 };
  return <View className={className} style={[FILL, style, room]}>{children}</View>;
}

const FILL: ViewStyle = { flex: 1 };
