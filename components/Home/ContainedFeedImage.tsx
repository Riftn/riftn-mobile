import { usePerfProbe } from "../../libs/perfTrace";
import { useUprightWindow } from "../../hooks/useUprightWindow";
import React, { memo, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Image } from "expo-image";
import { ActivityIndicator, Platform, Pressable, Text, View, type LayoutChangeEvent } from "react-native";
import { useTranslation } from 'react-i18next';
import { FEED_BENTO_RADIUS, fitFeedImageWithin } from "../../libs/feed-image-layout";
import { rememberImageAspect, useImageAspect } from "../../hooks/useImageAspect";
import { useFeedFrameAspect } from "../../hooks/useFeedFrameAspect";
import SmartImage from "../common/SmartImage";
import { useAppTheme } from "../../context/ThemeContext";
import { useSettledAutoplay } from "../../hooks/useSettledAutoplay";
import { useFeedBleed } from "./feedBleed";
import AltTextBadge from "./AltTextBadge";
import { photoOnHand, PhotoShownContext, rememberPhoto, rememberPhotoSize } from "../../libs/photos-on-hand";

interface ContainedFeedImageProps {
  uri: string;
  /** Fixed carousel page width. Omit for a single image that fills its parent. */
  width?: number;
  /** Hug the rendered bitmap width instead of reserving the full feed column. */
  compact?: boolean;
  fallbackWidth: number;
  priority?: "low" | "normal" | "high";
  active?: boolean;
  drawBitmap?: boolean;
  /** Post page: square corners, centred, and as tall as the post page video
   *  may be: 80% of the screen, or a full-width 9:16 frame if that is taller. */
  /** The creator's alt text: the screen reader label, and an ALT badge for everybody else. */
  description?: string;
  postPage?: boolean;
  /** The shape a gallery already measured, used until this image loads its own. */
  aspect?: number;
  /** A film strip's frame: filled exactly, square corners. */
  frame?: { width: number; height: number };
  /** A framed gallery's height: a shorter photo is cropped to fill it, full width. */
  fillHeight?: number;
}

/**
 * Tallest a photo gets: 55% of the screen, the same cap as videos
 * (FeedVideoPlayer, INLINE_MAX_SCREEN) and phone web feeds. A taller photo
 * keeps its shape and hugs the left.
 */
const postPageMaxHeightFor = (screenHeight: number) => screenHeight * 0.55;

/** Natural-ratio feed image with the same 600-unit height cap as the web app. */
const ContainedFeedImage: React.FC<ContainedFeedImageProps> = ({
  uri,
  width,
  compact = false,
  fallbackWidth,
  priority,
  active = true,
  drawBitmap = true,
  postPage = false,
  description,
  aspect,
  fillHeight,
  frame,
}) => {
  usePerfProbe("CardImage");
  const shown = useContext(PhotoShownContext) ?? undefined;
  const { t } = useTranslation();
  const [result, setResult] = useState<{ uri: string; status: 'loaded' | 'failed'; animated?: boolean }>();
  const [attempt, setAttempt] = useState(0);
  const status = result?.uri === uri ? result.status : 'loading';
  const { height: screenHeight } = useUprightWindow();
  const androidFeed = Platform.OS === "android" && !postPage;
  const canAnimate = !androidFeed || (result?.uri === uri && result.animated === true);
  const animate = useSettledAutoplay(active && canAnimate, uri, 400, androidFeed);
  const source = useMemo(() => ({ uri }), [uri]);
  // The copy of this photo that is already on screen (the tile that was
  // tapped). Drawn under the full one at the same size, it is there in the
  // first frame; as the picture's own placeholder it was decoded once more.
  const copy = useMemo(() => {
    const onHand = photoOnHand(uri);
    return onHand && onHand !== uri ? onHand : undefined;
  }, [uri]);
  const { ratio: ownAspect, measured: ownMeasured, onLoad } = useImageAspect(uri);
  // Measured ahead from a small decode as soon as the row mounts, so the frame
  // takes the photo's real shape before it scrolls in instead of holding the
  // 4:3 guess and snapping once the full bitmap lands. 512px keeps the ratio
  // inside useImageAspect's rounding tolerance, so the later load agrees.
  const [probed, setProbed] = useState<{ uri: string; ratio: number }>();
  const unknown = ownMeasured == null && aspect == null;
  useEffect(() => {
    if (!unknown || typeof Image.loadAsync !== "function") return;
    let live = true;
    Image.loadAsync(uri, { maxWidth: 512, maxHeight: 512 })
      .then(ref => {
        const { width, height } = ref;
        ref.release();
        if (!width || !height) return;
        rememberImageAspect(uri, width / height);
        if (live) setProbed({ uri, ratio: width / height });
      })
      .catch(() => {});
    return () => { live = false; };
  }, [uri, unknown]);
  const measured = ownMeasured ?? aspect ?? (probed?.uri === uri ? probed.ratio : null);
  const measuredAspect = measured ?? ownAspect;
  // Keep the frame under the finger through release. A recycled row can use
  // the cached measurement. Galleries and post viewers size independently.
  const holdFrame = androidFeed && !compact && !fillHeight;
  const aspectRatio = useFeedFrameAspect(`image:${uri}`, measuredAspect, active, !postPage, measured, holdFrame);
  const { isMinimal } = useAppTheme();
  // Minimal and the cinematic system feed both run the image edge to edge.
  const bleed = !!useFeedBleed();
  const edgeToEdge = isMinimal || bleed;
  const [measuredWidth, setMeasuredWidth] = useState(fallbackWidth);
  const availableWidth = width ?? measuredWidth;
  const fitted = useMemo(
    () => fitFeedImageWithin(
          availableWidth,
          aspectRatio,
          postPageMaxHeightFor(screenHeight),
        ),
    [availableWidth, aspectRatio, screenHeight],
  );
  const fills = !frame && !!fillHeight && fitted.height < fillHeight - 1;
  // A very tall photo (a long screenshot) hit the height cap and sat in a thin
  // strip on the left with an empty panel beside it. In the feed it now fills
  // the column at the capped height, cropped to the middle; opening the post
  // still shows the whole picture.
  const tallCrop = !frame && !postPage && !compact && !fills && availableWidth > 0 && fitted.width < availableWidth - 1;
  const dimensions = frame ?? (fills
    ? { width: availableWidth, height: fillHeight }
    : tallCrop
      ? { width: availableWidth, height: fitted.height }
      : fitted);
  // One photo across its column is sized by the layout itself. Sized from a
  // guess of the column, it came in 12pt too wide in lists with wider sides
  // (Explore, search), then shrank, moved every post under it and was decoded
  // a second time.
  const ownColumn = width === undefined && !compact && !postPage && !fills;
  const flows = ownColumn && !tallCrop;

  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    if (width !== undefined) return;
    const nextWidth = event.nativeEvent.layout.width;
    // A pixel or two of difference from the guess is not worth a second
    // layout and an image re-decode; the clip hides the overhang.
    if (nextWidth > 0) setMeasuredWidth((prev) => (Math.abs(prev - nextWidth) < 3 ? prev : nextWidth));
  }, [width]);

  return (
    <View
      onLayout={handleLayout}
      style={{
        width: compact ? dimensions.width : (width ?? "100%"),
        ...(flows ? { aspectRatio } : { height: dimensions.height }),
        // A tall photo can hit its height limit before filling the page width.
        alignItems: postPage ? "center" : "flex-start",
        // A measured image may mount a few points wider than its column
        // before layout reports the truth; never let that hang past the card.
        overflow: width === undefined ? "hidden" : undefined,
      }}
    >
      {/* Android does not consistently clip expo-image's native surface when
          the radius lives on the image itself. The ordinary system-theme feed
          made that visible as square photo corners inside a rounded bento.
          Clip in a plain View using the exact radius the card uses instead. */}
      <View
        onLayout={fills || tallCrop ? undefined : event => rememberPhotoSize(uri, event.nativeEvent.layout.width, event.nativeEvent.layout.height)}
        style={{
          width: ownColumn ? "100%" : dimensions.width,
          height: flows ? "100%" : dimensions.height,
          borderRadius: edgeToEdge || postPage || frame ? 0 : FEED_BENTO_RADIUS,
          overflow: "hidden",
          backgroundColor: 'rgba(128,128,128,0.08)',
        }}
      >
        {drawBitmap && !!copy && status === 'loading' && (
          <SmartImage source={copy} contentFit="cover" recyclingKey={copy} autoplay={false} onDisplay={shown} style={{ position: "absolute", width: "100%", height: "100%" }} />
        )}
        {drawBitmap && <SmartImage
          key={`${uri}:${attempt}`}
          source={source}
          contentFit={frame || fills || tallCrop ? "cover" : "contain"}
          cachePolicy="memory-disk"
          style={{ width: "100%", height: "100%" }}
          recyclingKey={uri}
          transition={androidFeed ? 0 : FEED_PHOTO_FADE}
          priority={priority}
          autoplay={animate}
          onDisplay={shown}
          onLoad={event => {
            onLoad(event);
            rememberPhoto(uri);
            setResult({ uri, status: 'loaded', animated: event.source.isAnimated ?? true });
          }}
          accessible={!!description}
          accessibilityLabel={description || undefined}
          onError={() => setResult({ uri, status: 'failed' })}
        />}
        {drawBitmap && <AltTextBadge text={description} />}
        {drawBitmap && status === 'loading' && !copy && <LateSpinner />}
        {drawBitmap && status === 'failed' && <View style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('common.retry')}
            style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: 20, backgroundColor: 'rgba(0,0,0,0.7)', borderRadius: 10 }}
            onPress={event => { event.stopPropagation(); setResult(undefined); setAttempt(n => n + 1); }}>
            <Text style={{ color: '#fff' }}>{t('common.retry')}</Text>
          </Pressable>
        </View>}
      </View>
    </View>
  );
};

const FEED_PHOTO_FADE = { duration: 180, effect: 'cross-dissolve' as const, timing: 'ease-out' as const };

/**
 * The sized grey box already says "a photo goes here". A spinner on top of
 * every photo while it loads was a second loading state flickering through the
 * feed; it now only appears if the photo is genuinely slow.
 */
const LateSpinner = memo(function LateSpinner() {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setShow(true), 1200);
    return () => clearTimeout(timer);
  }, []);
  if (!show) return null;
  return <View pointerEvents="none" style={{ position: 'absolute', inset: 0, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator color="#888" /></View>;
});

export default memo(ContainedFeedImage);
