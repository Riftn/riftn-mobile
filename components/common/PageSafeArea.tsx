import React, { useContext } from "react";
import { Platform, View, type StyleProp, type ViewStyle } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { FramedPage } from "./WindowEdges";

/**
 * The frame of a full page that draws its own top, like sign-in.
 *
 * On Android the page's frame (WindowEdges, MediaSteadyPage) already leaves room
 * for the status bar and the system buttons. SafeAreaView left it a second time,
 * and a frame after the page was drawn, so the page dropped as it opened. On
 * iPhone the pages before the app itself have that frame too (FramedPage).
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
  const framed = useContext(FramedPage);
  if (Platform.OS !== "android" && (above || !framed)) {
    return <SafeAreaView className={className} style={[FILL, style]}>{children}</SafeAreaView>;
  }
  const room: ViewStyle | null = above
    ? { paddingTop: insets.top, paddingBottom: insets.bottom, paddingLeft: insets.left, paddingRight: insets.right }
    : null;
  return <View className={className} style={[FILL, style, room]}>{children}</View>;
}

const FILL: ViewStyle = { flex: 1 };
