import React from "react";
import { Image } from "expo-image";
import { useAppTheme } from "../../context/ThemeContext";
import { themeIconUrl, type ThemeIconKey } from "../../theme/icons";

/** The theme's own drawing above an empty message, in place of a dim line icon.
 *  It comes over the network the first time, so it fades in. */
export default function EmptyArt({ icon, size = 56 }: { icon: ThemeIconKey; size?: number }) {
  const { theme } = useAppTheme();
  const uri = themeIconUrl(theme, icon);
  return <Image source={uri ? { uri } : null} style={{ width: size, height: size }} contentFit="contain" cachePolicy="memory-disk" transition={160} />;
}
