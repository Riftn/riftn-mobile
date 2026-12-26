import React from "react";
import { useUprightWindow } from "../../hooks/useUprightWindow";
import { Platform, View, type ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import SkeletonBlock from "../Feed/SkeletonBlock";
import PostFeedNav from "./PostFeedNav";
import { useAppTheme } from "../../context/ThemeContext";
import { avatarRadius } from "../../libs/avatar-shape";
import { FEED_BENTO_RADIUS } from "../../libs/feed-image-layout";
import { FEED_SIDE, FEED_TOP } from "./feedLayout";
import { FrostCard } from "../theme/CardFrost";

/** Phones get the "Stage" post page; from this width up the plain one. */
export const POST_STAGE_MAX_WIDTH = 640;

/** The logo bar stays over the post on phones. Immersive has none to keep. */
export function usePostPageLogo(): boolean {
  const { skin, theme } = useAppTheme();
  const { width } = useUprightWindow();
  return width < POST_STAGE_MAX_WIDTH && !(theme === "immersive" && !skin);
}

/**
 * How far the post page's bars sit from the top of its own box. The app's safe
 * area already clears the status bar; only on iPhone, opened over the drawer
 * or a Moment, is the page a sheet of its own that has to. Padded everywhere,
 * the bars waited 24 points too low and jumped up when the post arrived.
 */
export function usePostPageTop(params?: object): number {
  const { top } = useSafeAreaInsets();
  const from = params as { overDrawer?: boolean; fromStory?: boolean } | undefined;
  return Platform.OS === "ios" && (from?.overDrawer || from?.fromStory) ? top : 0;
}

/**
 * The post's own card before the post is here: its creator, a few words and
 * the row of buttons. What it holds can be any shape, so no picture or video
 * is promised; the creator is always in the same place. Themes with cards get
 * the card too: a lone creator straight on the scenery read as an empty page.
 */
export function PostCreatorPlaceholder() {
  const { theme, isLight, isMinimal, skin } = useAppTheme();
  const open = isMinimal || ((theme === "immersive" || isLight) && !skin);
  const frame: ViewStyle = open
    ? { paddingHorizontal: 21, paddingTop: 23 }
    : { marginHorizontal: FEED_SIDE, marginTop: FEED_TOP + 6, padding: 12 };
  return (
    <FrostCard
      testID="post-creator-placeholder"
      pointerEvents="none"
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        !open && (skin?.card ?? { borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", borderRadius: FEED_BENTO_RADIUS }),
        frame,
      ]}
    >
      <View className="flex-row items-center">
        <SkeletonBlock className="w-8 h-8" style={{ borderRadius: avatarRadius(32) }} />
        <View style={{ marginLeft: 8, gap: 6 }}>
          <SkeletonBlock className="w-28 h-3 rounded" />
          <SkeletonBlock className="w-20 h-2.5 rounded" />
        </View>
      </View>
      <View style={{ gap: 8, marginTop: 14 }}>
        <SkeletonBlock style={{ width: "88%", height: 14 }} />
        <SkeletonBlock style={{ width: "62%", height: 14 }} />
      </View>
      <View style={{ height: 25, marginTop: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
        {[36, 36, 36, 36, 20, 20].map((width, i) => (
          <SkeletonBlock key={i} style={{ width, height: 20, borderRadius: 6 }} />
        ))}
      </View>
    </FrostCard>
  );
}

/**
 * A post page before its post is here: the bars the page keeps, already the
 * real ones, and the post's card. A link to a post waits on this too, so the
 * page never changes shape between the tap and the post.
 */
export default function PostPageOpening({ onBack, params }: { onBack: () => void; params?: object }) {
  const withLogo = usePostPageLogo();
  const paddingTop = usePostPageTop(params);
  return (
    <View testID="post-page-opening" style={{ flex: 1, paddingTop }}>
      <PostFeedNav onBack={onBack} withLogo={withLogo} />
      <PostCreatorPlaceholder />
    </View>
  );
}
