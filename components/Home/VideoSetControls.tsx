import React, { useCallback, useMemo, useState } from "react";
import { Pressable, View } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { MediaControlIcon } from "../common/MediaControlGlyph";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { useAppTheme } from "../../context/ThemeContext";
import { getNFT } from "../../services/nft.service";
import { postVideoSet } from "../../libs/video-set";
import { usePagerGestureRef } from "../../context/PagerGestureContext";

/**
 * Which video of a carousel post is showing (features: libs/video-set).
 * Index 0 is the post's own video; the others load their slide post on demand.
 */
export function useVideoSetIndex(post: unknown) {
  const ids = postVideoSet(post);
  const total = ids.length + 1;
  const [index, setIndex] = useState(0);
  const slideId = index > 0 ? ids[index - 1] : null;
  const slide = useQuery({
    queryKey: ["video-set-slide", slideId],
    queryFn: async () => (await getNFT(slideId!, { allowAnonymous: true }))?.result as any,
    enabled: slideId != null,
    staleTime: 5 * 60_000,
  });
  const go = useCallback((step: -1 | 1) => setIndex((i) => Math.min(total - 1, Math.max(0, i + step))), [total]);
  return { index, total, setIndex, go, slide: index > 0 ? slide.data : undefined };
}

/**
 * The post with the picked video in it. Only what plays and its picture change;
 * the tokenId, likes and comments stay the post's own. `__playbackTokenId` is
 * what the players read for the file and for signed access.
 */
export function withVideoSlide<T extends Record<string, any>>(post: T, slide: any): T {
  if (!slide?.tokenId) return post;
  return {
    ...post,
    __playbackTokenId: slide.tokenId,
    hlsUrl: slide.hlsUrl,
    imageUrl: slide.imageUrl,
    thumbnailUrl: slide.thumbnailUrl,
    videoDuration: slide.videoDuration,
    videoInfo: slide.videoInfo,
    transcodingStatus: slide.transcodingStatus,
    storyboard: slide.storyboard,
  };
}

/** Swipe the video sideways for the next one. Inside Home the page swipe waits for it. */
export function VideoSetSwipe({ onStep, children }: { onStep: (step: -1 | 1) => void; children: React.ReactNode }) {
  const pager = usePagerGestureRef();
  const pan = useMemo(() => {
    const gesture = Gesture.Pan().runOnJS(true).maxPointers(1).activeOffsetX([-14, 14]).failOffsetY([-12, 12])
      .onEnd(({ translationX, velocityX }) => {
        if (Math.abs(translationX) > 48 || Math.abs(velocityX) > 500) onStep(translationX < 0 ? 1 : -1);
      });
    return pager ? gesture.blocksExternalGesture(pager as any) : gesture;
  }, [pager, onStep]);
  return <GestureDetector gesture={pan}><View collapsable={false}>{children}</View></GestureDetector>;
}

interface Props {
  index: number;
  total: number;
  onPick: (index: number) => void;
  onStep: (step: -1 | 1) => void;
  /** On the picture (full-screen player) or in a row right under the video. */
  overlay: boolean;
  /** Overlay only: how far down the dots sit. */
  top?: number;
}

/** Dots for each video. The full-screen player adds arrows; in the feed the video is swiped. */
export default function VideoSetControls({ index, total, onPick, onStep, overlay, top = 72 }: Props) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const arrow = (step: -1 | 1) => {
    const off = step < 0 ? index === 0 : index === total - 1;
    return (
      <Pressable
        key={step}
        disabled={off}
        onPress={() => onStep(step)}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel={step < 0 ? t("videoSet.previous", { defaultValue: "Previous video" }) : t("videoSet.next", { defaultValue: "Next video" })}
        style={{ opacity: off ? 0.3 : 1, padding: 2 }}
      >
        <MediaControlIcon name={step < 0 ? "ChevronLeft" : "ChevronRight"} size={28} />
      </Pressable>
    );
  };
  const dots = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }} accessibilityRole="tablist">
      {Array.from({ length: total }, (_, i) => {
        const on = i === index;
        const fill = overlay ? (on ? "#fff" : "rgba(255,255,255,0.5)") : colors.foreground;
        return (
          <Pressable
            key={i}
            onPress={() => onPick(i)}
            hitSlop={6}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t("videoSet.nOfTotal", { defaultValue: "Video {{n}} of {{total}}", n: i + 1, total })}
            style={{ height: 6, width: on ? 16 : 6, borderRadius: 3, backgroundColor: fill, opacity: overlay || on ? 1 : 0.35 }}
          />
        );
      })}
    </View>
  );
  if (!overlay) {
    return (
      <View testID="video-set-nav" style={{ flexDirection: "row", alignItems: "center", justifyContent: "center", paddingTop: 10, paddingBottom: 2 }}>
        {dots}
      </View>
    );
  }
  return (
    <>
      <View testID="video-set-nav" pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, top, alignItems: "center", zIndex: 40 }}>
        {/* On the picture: white in every theme, like the other video controls. */}
        <KeepDarkScope>{dots}</KeepDarkScope>
      </View>
      <View pointerEvents="box-none" style={{ position: "absolute", left: 4, top: 0, bottom: 0, justifyContent: "center", zIndex: 40 }}>
        {index > 0 && arrow(-1)}
      </View>
      <View pointerEvents="box-none" style={{ position: "absolute", right: 4, top: 0, bottom: 0, justifyContent: "center", zIndex: 40 }}>
        {index < total - 1 && arrow(1)}
      </View>
    </>
  );
}
