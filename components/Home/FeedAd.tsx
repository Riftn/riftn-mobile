import React from "react";
import type { StyleProp, ViewStyle } from "react-native";
import { useAppPrefs } from "../../hooks/useAppPrefs";
import { useAppTheme } from "../../context/ThemeContext";
import type { ServedAd } from "../../hooks/useAds";
import { MINIMAL_HAIRLINE, MINIMAL_INSET } from "../../theme/minimal";
import SponsoredAdCard from "../Advertising/SponsoredAdCard";
import { FEED_BENTO_RADIUS } from "../../libs/feed-image-layout";

/** The side padding of the feed's list, which edge to edge posts cancel. */
const LIST_GUTTER = 8;

/** A sponsored post in the home feed, framed like the posts above and below it. */
export default function FeedAd({ ad }: { ad: ServedAd }) {
  const { theme, skin, isMinimal, isLight } = useAppTheme();
  const { feedSeparator } = useAppPrefs();
  const line = isLight ? "hsla(240,8%,5%,0.11)" : "rgba(255,255,255,0.12)";
  let frame: StyleProp<ViewStyle>;
  if (isMinimal) frame = { marginHorizontal: -LIST_GUTTER, paddingHorizontal: MINIMAL_INSET, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: MINIMAL_HAIRLINE };
  else if (theme === "immersive" && !skin) frame = { marginHorizontal: -LIST_GUTTER, paddingHorizontal: 14, paddingVertical: 20, borderBottomWidth: 1, borderBottomColor: line };
  else if (feedSeparator === "line") frame = { paddingVertical: 18, borderBottomWidth: 1, borderBottomColor: line };
  else if (skin) frame = [skin.card, { padding: 12, marginVertical: 6 }];
  else frame = { padding: 12, marginVertical: 6, borderWidth: 1, borderColor: line, borderRadius: FEED_BENTO_RADIUS };
  return <SponsoredAdCard ad={ad} frame={frame} />;
}
