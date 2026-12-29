import { usePerfProbe } from "../../libs/perfTrace";
import { useUprightWindow } from "../../hooks/useUprightWindow";
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { galleryIndex, rememberGalleryIndex, subscribeGallery } from '../../libs/media-presentation';
import { measureImageAspect, warmFeedImage } from '../common/SmartImage';
import { useDataSaver } from '../../hooks/useDataSaver';
import { InteractionManager, ScrollView, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import { knownImageAspect, rememberImageAspect } from '../../hooks/useImageAspect';
import { FEED_BENTO_RADIUS, fitFeedImageWithin } from '../../libs/feed-image-layout';
import { useAppTheme } from '../../context/ThemeContext';
import { useFeedBleed } from './feedBleed';
import { GestureDetector, type NativeGesture } from 'react-native-gesture-handler';
import ContainedFeedImage from './ContainedFeedImage';
import { galleryDrawnSlides } from '../../libs/gallery-window';
import PostTapSurface from './PostTapSurface';
import type { TapBurstReaction } from '../../libs/tap-reaction-layer';

type Frame = { x: number; width: number };

/**
 * Every photo's shape, measured up front. A photo that is not drawn yet used
 * to hold the 4:3 guess, and the strip took the height of that guess: a post
 * of wide screenshots showed a 300px empty band under its first photo.
 */
const EAGER_SHAPE_PROBES = 6;

function useGalleryAspects(images: string[]) {
  const [measured, setMeasured] = useState<Record<string, number>>({});
  useEffect(() => {
    let live = true;
    const probe = (uri: string) => {
      if (!live || knownImageAspect(uri)) return;
      // An unmeasurable photo sizes itself when it loads.
      void measureImageAspect(uri).then(ratio => {
        if (!ratio) return;
        rememberImageAspect(uri, ratio);
        if (live) setMeasured(previous => ({ ...previous, [uri]: ratio }));
      });
    };
    // The first few shapes now; a long carousel's rest once scrolling settles,
    // so they never compete with the photos on screen.
    images.slice(0, EAGER_SHAPE_PROBES).forEach(probe);
    const rest = images.slice(EAGER_SHAPE_PROBES);
    const later = rest.length ? InteractionManager.runAfterInteractions(() => rest.forEach(probe)) : undefined;
    return () => { live = false; later?.cancel(); };
  }, [images]);
  return images.map(uri => measured[uri] ?? knownImageAspect(uri));
}

/** Keep slide geometry mounted while drawing only the horizontal viewport. */
function FeedImageGallery({ images, width, fallbackWidth, active, prioritizeMedia, onLayout, onImagePress, onReaction, postPage = false, postId, descriptions, scrollGesture }: {
  /**
   * Inside Home's swipe pager: the native gesture that lets paging through the
   * photos win over the page turn. It must sit on the ScrollView itself; on
   * the frame around it the pager took every sideways swipe.
   */
  scrollGesture?: NativeGesture | null;
  postId?: string;
  /** Alt text per image, by position. */
  descriptions?: string[];
  images: string[];
  width: number;
  fallbackWidth: number;
  active: boolean;
  prioritizeMedia: boolean;
  onLayout: (event: LayoutChangeEvent) => void;
  onImagePress: (index: number) => void;
  onReaction: (reaction: TapBurstReaction) => void;
  /** Post page: square corners and the taller 80%-of-screen cap. */
  postPage?: boolean;
}) {
  usePerfProbe("CardGallery");
  const frames = useRef(new Map<number, Frame>());
  const galleryKey = postId ?? images.join('|');
  const scrollRef = useRef<ScrollView>(null);
  const selected = useRef(galleryIndex(galleryKey));
  const viewport = useRef({ x: 0, width: fallbackWidth });
  const [visible, setVisible] = useState<number[]>([0, 1]);
  const { liteMode } = useDataSaver();
  const { height: screenHeight } = useUprightWindow();
  const { isMinimal } = useAppTheme();
  const bleed = useFeedBleed();
  const edgeToEdge = isMinimal || !!bleed;
  const aspects = useGalleryAspects(images);
  // The strip is as tall as its tallest photo, in a thin frame. Shorter
  // photos are cropped to fill it, so no post shows blank space inside. Photos not measured yet borrow the tallest
  // known shape, so they never stretch the strip on a guess.
  // Immersive: a film strip. Every photo is as tall as the first asks for and
  // the next one always shows beside it (web immersive-post.css).
  const { theme, skin } = useAppTheme();
  const screen = width || fallbackWidth;
  const stripHeight = theme === 'immersive' && !skin && images.length > 1
    ? Math.round(Math.min(screenHeight * 0.78, Math.max(screen * 0.56, Math.min(screen * 1.18, (screen * 0.82) / (aspects[0] || 0.8)))))
    : undefined;
  const framed = !stripHeight && !postPage && images.length > 1;
  const tallestAspect = useMemo(() => {
    const known = aspects.filter((ratio): ratio is number => !!ratio && Number.isFinite(ratio));
    return known.length ? Math.min(...known) : undefined;
  }, [aspects]);
  const frameHeight = framed && tallestAspect
    ? fitFeedImageWithin(width || fallbackWidth, tallestAspect, screenHeight * 0.55).height
    : undefined;
  // The photo on each side of the view is drawn ahead, and a photo already
  // drawn stays drawn until it is well out of reach (see galleryDrawnSlides).
  // Swiping back used to remount the photo just passed and re-upload its bitmap.
  const drawnRef = useRef<number[]>([]);
  const drawn = useMemo(() => {
    drawnRef.current = liteMode ? visible : galleryDrawnSlides(drawnRef.current, visible, images.length);
    return drawnRef.current;
  }, [visible, images.length, liteMode]);
  useEffect(() => {
    if (!active || liteMode) return;
    drawn.forEach(index => { if (!visible.includes(index)) warmFeedImage(images[index]); });
  }, [active, liteMode, images, visible, drawn]);
  const restore = useCallback(() => {
    const index = Math.min(galleryIndex(galleryKey), images.length - 1);
    const frame = frames.current.get(index);
    if (!frame) return;
    selected.current = index;
    viewport.current.x = frame.x;
    scrollRef.current?.scrollTo?.({ x: frame.x, animated: false });
  }, [galleryKey, images.length]);
  useEffect(() => subscribeGallery(galleryKey, () => {
    if (galleryIndex(galleryKey) !== selected.current) restore();
  }), [galleryKey, restore]);
  useEffect(() => { if (active) restore(); }, [active, restore]);
  const updateVisible = useCallback(() => {
    const { x, width: viewportWidth } = viewport.current;
    const next = [...frames.current].filter(([, frame]) =>
      frame.x + frame.width > x - 32 && frame.x < x + viewportWidth + 32,
    ).map(([index]) => index).sort((a, b) => a - b);
    if (!next.length) return;
    setVisible(previous => previous.length === next.length && previous.every((value, index) => value === next[index]) ? previous : next);
  }, []);
  const handleLayout = useCallback((event: LayoutChangeEvent) => {
    // A hidden pager page reports 0x0; keep the last real viewport.
    if (event.nativeEvent.layout.width === 0) return;
    viewport.current.width = event.nativeEvent.layout.width;
    onLayout(event);
    updateVisible();
  }, [onLayout, updateVisible]);
  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    viewport.current.x = event.nativeEvent.contentOffset.x;
    const center = viewport.current.x + viewport.current.width / 2;
    const nearest = [...frames.current].reduce<[number, number]>((best, [index, frame]) => {
      const distance = Math.abs(frame.x + frame.width / 2 - center);
      return distance < best[1] ? [index, distance] : best;
    }, [0, Infinity])[0];
    selected.current = nearest;
    rememberGalleryIndex(galleryKey, nearest);
    updateVisible();
  }, [updateVisible, galleryKey]);
  const scroller = (
    <ScrollView
      testID="feed-image-gallery"
      ref={scrollRef}
      horizontal
      nestedScrollEnabled
      directionalLockEnabled
      alwaysBounceVertical={false}
      showsHorizontalScrollIndicator={false}
      onLayout={handleLayout}
      onScroll={handleScroll}
      scrollEventThrottle={16}
      decelerationRate="normal"
    >
      {images.map((uri, index) => (
        <View
          key={uri}
          testID={`feed-gallery-slide-${index}`}
          onLayout={event => {
            const { x, width } = event.nativeEvent.layout;
            if (width === 0) return;
            frames.current.set(index, { x, width });
            if (index === galleryIndex(galleryKey)) restore();
            updateVisible();
          }}
          style={{ marginRight: index === images.length - 1 ? 0 : stripHeight ? 6 : 8, height: stripHeight ?? frameHeight, justifyContent: 'center' }}
        >
          <PostTapSurface onPress={() => onImagePress(index)} onReaction={onReaction}>
            <ContainedFeedImage
              active={active && visible.includes(index)}
              drawBitmap={drawn.includes(index)}
              uri={uri}
              description={descriptions?.[index]}
              width={width}
              compact
              postPage={postPage}
              fallbackWidth={fallbackWidth}
              priority={prioritizeMedia && index === 0 ? 'high' : 'normal'}
              aspect={aspects[index] ?? (framed ? tallestAspect : undefined)}
              fillHeight={frameHeight}
              frame={stripHeight ? { height: stripHeight, width: Math.round(Math.max(screen * 0.46, Math.min(screen * 0.86, stripHeight * (aspects[index] || 0.8)))) } : undefined}
            />
          </PostTapSurface>
        </View>
      ))}
    </ScrollView>
  );
  const strip = scrollGesture ? <GestureDetector gesture={scrollGesture}>{scroller}</GestureDetector> : scroller;
  if (!framed) return strip;
  return (
    <View
      testID="feed-image-gallery-frame"
      style={{
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.16)',
        borderRadius: edgeToEdge ? 0 : FEED_BENTO_RADIUS,
        backgroundColor: 'rgba(255,255,255,0.03)',
        overflow: 'hidden',
      }}
    >
      {strip}
    </View>
  );
}

export default memo(FeedImageGallery);
