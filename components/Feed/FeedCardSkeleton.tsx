import React from "react";
import { View, StyleSheet } from "react-native";
import { useAppTheme } from "../../context/ThemeContext";
import { MINIMAL_HAIRLINE, MINIMAL_INSET } from "../../theme/minimal";
import { FEED_BENTO_RADIUS } from "../../libs/feed-image-layout";
import SkeletonBlock from "./SkeletonBlock";
import SmartImage from "../common/SmartImage";
import { useRouteBusy } from '../../context/RouteBusyContext';
import { avatarRadius } from "../../libs/avatar-shape";
import { FrostCard } from "../theme/CardFrost";

/** A post with several photos: the ones on screen when it opens, side by side. */
export type PhotoStrip = { height: number; photos: { uri?: string; width: number }[] };

interface FeedCardSkeletonProps {
  count?: number;
  cinematic?: boolean;
  topChromeInset?: number;
  edgeInset?: number;
  /** The feed of written posts: no picture in any of its rows. */
  words?: boolean;
  /** The picture that was tapped to open this post: it is drawn, not promised. */
  photo?: { uri?: string; ratio: number; strip?: PhotoStrip };
  /** Further down a page that is already open: it doesn't hold the page back. */
  below?: boolean;
}

const FeedCardSkeleton: React.FC<FeedCardSkeletonProps> = ({ count = 3, cinematic = false, topChromeInset = 0, edgeInset = 0, words = false, photo, below = false }) => {
  // A page's main placeholder: its route keeps the opening shell over it. A
  // photo that is opening is not a page that is loading.
  useRouteBusy(!photo && !below);
  const { theme, isLight, isMinimal, skin } = useAppTheme();
  const edge = cinematic && (theme === "immersive" || isLight) && !skin;
  const inset = edge || isMinimal ? MINIMAL_INSET : 12;
  const shape = isMinimal || skin?.square ? 0 : FEED_BENTO_RADIUS;
  return (
    <View pointerEvents="none" accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {Array.from({ length: count }, (_, idx) => {
        const variant = words ? 2 : idx % 3;
        const media = variant !== 2;
        const firstMedia = edge && idx === 0 && topChromeInset > 0;
        const header = (
          <View style={{ height: 32, flexDirection: "row", alignItems: "flex-start", gap: 8, marginBottom: 12 }}>
            <SkeletonBlock style={{ width: 32, height: 32, borderRadius: shape ? avatarRadius(32) : 0 }} />
            <View style={{ flex: 1, gap: 6 }}>
              <SkeletonBlock style={{ width: "65%", maxWidth: 128, height: 14 }} />
              <SkeletonBlock style={{ width: "45%", maxWidth: 80, height: 12 }} />
            </View>
            <SkeletonBlock style={{ width: 20, height: 20 }} />
          </View>
        );
        // The space under it belongs to the box around it: on the picture itself
        // a margin is taken off its shape, and it came out narrower than the photo.
        const frame = { borderRadius: edge || isMinimal ? 0 : shape };
        const drawn = !media ? null : photo?.strip ? (
          <View style={[frame, { height: photo.strip.height + 2, borderWidth: 1, borderColor: "rgba(255,255,255,0.16)", backgroundColor: "rgba(255,255,255,0.03)", overflow: "hidden", flexDirection: "row", gap: 8 }]}>
            {photo.strip.photos.map(({ uri, width }, i) => (
              <View key={i} style={{ width, height: "100%", flexShrink: 0, borderRadius: frame.borderRadius, overflow: "hidden", backgroundColor: "rgba(128,128,128,0.08)" }}>
                {!!uri && <SmartImage source={uri} contentFit="cover" style={StyleSheet.absoluteFill} />}
              </View>
            ))}
          </View>
        ) : photo ? (
          <View style={[frame, { aspectRatio: photo.ratio, overflow: "hidden", backgroundColor: "rgba(128,128,128,0.08)" }]}>
            {!!photo.uri && <SmartImage source={photo.uri} contentFit="cover" style={StyleSheet.absoluteFill} />}
          </View>
        ) : (
          <SkeletonBlock style={[frame, { aspectRatio: variant === 0 ? firstMedia ? 9 / 16 : 16 / 9 : 4 / 3 }]} />
        );
        const picture = drawn && <View style={{ marginHorizontal: edge || isMinimal ? -inset : 0, marginBottom: 12 }}>{drawn}</View>;
        return (
          <FrostCard key={idx} style={edge || isMinimal ? {
            paddingTop: firstMedia ? 0 : isMinimal ? 22 : 20,
            paddingHorizontal: inset,
            paddingBottom: isMinimal ? 18 : 20,
            marginHorizontal: -edgeInset,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: MINIMAL_HAIRLINE,
          } : [skin?.card ?? {
            borderWidth: 1,
            borderColor: "rgba(255,255,255,0.12)",
            backgroundColor: "transparent",
            borderRadius: FEED_BENTO_RADIUS,
          }, { padding: 12, marginVertical: 6 }]}>
            {firstMedia ? <>{picture}{header}</> : <>{header}{picture}</>}
            <View style={{ gap: 8, marginBottom: 12 }}>
              <SkeletonBlock style={{ width: "85%", height: 14 }} />
              <SkeletonBlock style={{ width: "60%", height: 12 }} />
              {!media && <SkeletonBlock style={{ width: "72%", height: 12 }} />}
              <SkeletonBlock style={{ width: 96, height: 10 }} />
            </View>
            {/* The card's own row: four icons with a number, then save and info. */}
            <View style={{ height: 25, flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              {[36, 36, 36, 36, 20, 20].map((width, i) => (
                <SkeletonBlock key={i} style={{ width, height: 20, borderRadius: shape ? 6 : 0 }} />
              ))}
            </View>
          </FrostCard>
        );
      })}
    </View>
  );
};

export default FeedCardSkeleton;
