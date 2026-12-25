import React from "react";
import { Platform, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import SkeletonBlock from "../Feed/SkeletonBlock";
import PostFeedNav from "./PostFeedNav";
import { useAppTheme } from "../../context/ThemeContext";
import { avatarRadius } from "../../libs/avatar-shape";

/** Phones get the "Stage" post page; from this width up the plain one. */
export const POST_STAGE_MAX_WIDTH = 640;

/** The logo bar stays over the post on phones. Immersive has none to keep. */
export function usePostPageLogo(): boolean {
  const { skin, theme } = useAppTheme();
  const { width } = useWindowDimensions();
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

/** The post can be any shape. Only its creator is always in the same place. */
export function PostCreatorPlaceholder() {
  return (
    <View testID="post-creator-placeholder" className="flex-row items-center" style={{ paddingHorizontal: 21, paddingTop: 23 }}>
      <SkeletonBlock className="w-8 h-8" style={{ borderRadius: avatarRadius(32) }} />
      <View style={{ marginLeft: 8, gap: 6 }}>
        <SkeletonBlock className="w-28 h-3 rounded" />
        <SkeletonBlock className="w-20 h-2.5 rounded" />
      </View>
    </View>
  );
}

/**
 * A post page before its post is here: the bars the page keeps, already the
 * real ones, and the creator's row. A link to a post waits on this too, so the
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
