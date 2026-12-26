import { MenuViewport } from "../components/Chat/MenuViewport";
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  Pressable,
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  StatusBar,
  StyleSheet,
  ActivityIndicator,
  LayoutChangeEvent,
  Platform,
} from "react-native";
import { useBackPress } from "../hooks/useBackPress";
import SmartImage from "../components/common/SmartImage";
import PhotoAsDrawn from "../components/common/PhotoAsDrawn";
import SoundtrackBadge from "../components/Post/SoundtrackBadge";
import { useSafeAreaFrame, useSafeAreaInsets } from "react-native-safe-area-context";
import { useRoute, useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { saveToLibrary } from "../libs/assistantMedia";
import { MediaControlIcon, MediaControlText } from "../components/common/MediaControlGlyph";
import { cdnImageSource } from "../libs/cdnImage";
import { rememberGalleryIndex } from "../libs/media-presentation";
import { usePhotoViewerPost } from "../libs/photoViewerPost";
import PhotoViewerPostOverlay from "../components/common/PhotoViewerPostOverlay";
import { CommentBottomSheet } from "../components/Comments";
import useKeyboard from "../hooks/useKeyboard";
import { DarkRoomProvider } from "../context/ThemeContext";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  runOnJS,
  interpolate,
  Extrapolation,
} from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { topGestureGap } from "../libs/system-edges";

/**
 * A drag down this far closes it. 150 asked for most of a thumb's travel: a
 * normal swipe on an iPhone stopped short, sprang back and the photo stayed
 * (Requests: photo viewer swipe to exit).
 */
const DISMISS_THRESHOLD = 90;
/** A quick flick closes it before the drag gets that far. */
const DISMISS_FLICK = 500;
/** Swipe back: a sideways drag a fifth of the way across closes it. */
const BACK_SWIPE_SHARE = 0.2;
/** A pinch that ends below this zoom snaps back to the whole photo. */
const ZOOM_SNAP_BACK = 1.2;

const normalizeImageUri = (item: any): string => {
  if (!item) return "";
  if (typeof item === "string") return item;
  if (item.uri) return String(item.uri);
  return "";
};

/**
 * Zoomable image — double-tap to zoom, pinch-to-zoom, pan when zoomed, and a
 * single tap (once a double tap is ruled out) hands off to `onTap`.
 *
 * `width`/`height` are the viewer's measured box, not the window: on Android
 * the window can be taller than what the viewer actually gets (a Modal stops
 * above the navigation bar), and a page sized to the window hangs off the
 * bottom with the lower part of the picture cut off.
 *
 * `uri` is the picture as it was uploaded and `preview` the sized copy the
 * feed already has decoded. The preview is shown underneath until the original
 * has loaded, so the viewer opens on something instantly rather than on a
 * black screen while several megabytes arrive — and what you pinch into is the
 * original, not a card-width re-encode of it. A cover has no sized copy, so the
 * same file goes underneath at screen size: decoding every pixel of it for the
 * zoom left about a second of black.
 */
const ZoomableImage = memo(
  ({
    uri,
    preview,
    width: SCREEN_W,
    height: SCREEN_H,
    onZoomChange,
    onTap,
    onDismiss,
  }: {
    uri: string;
    preview?: string;
    width: number;
    height: number;
    onZoomChange?: (zoomed: boolean) => void;
    onTap?: () => void;
    /** A zoomed photo dragged down past its top edge closes the viewer. */
    onDismiss?: () => void;
  }) => {
    const [loaded, setLoaded] = useState(false);
    const showPreview = !loaded && !!preview;
    const scale = useSharedValue(1);
    const savedScale = useSharedValue(1);
    const offsetX = useSharedValue(0);
    const offsetY = useSharedValue(0);
    const savedOffsetX = useSharedValue(0);
    const savedOffsetY = useSharedValue(0);
    const pinchFocalX = useSharedValue(0);
    const pinchFocalY = useSharedValue(0);

    // ── Double-tap: toggle 1x ↔ 2.5x ──
    const doubleTap = Gesture.Tap()
      .numberOfTaps(2)
      .maxDuration(250)
      .onEnd((e) => {
        if (scale.value > 1.05) {
          // Reset
          scale.value = withTiming(1, { duration: 300 });
          offsetX.value = withTiming(0, { duration: 300 });
          offsetY.value = withTiming(0, { duration: 300 });
          savedScale.value = 1;
          savedOffsetX.value = 0;
          savedOffsetY.value = 0;
          if (onZoomChange) runOnJS(onZoomChange)(false);
        } else {
          const target = 2.5;
          const fx = e.x - SCREEN_W / 2;
          const fy = e.y - SCREEN_H / 2;
          const tx = -fx * (target - 1);
          const ty = -fy * (target - 1);
          const maxX = (SCREEN_W * target - SCREEN_W) / 2;
          const maxY = (SCREEN_H * target - SCREEN_H) / 2;
          const cx = Math.max(-maxX, Math.min(maxX, tx));
          const cy = Math.max(-maxY, Math.min(maxY, ty));
          scale.value = withTiming(target, { duration: 300 });
          offsetX.value = withTiming(cx, { duration: 300 });
          offsetY.value = withTiming(cy, { duration: 300 });
          savedScale.value = target;
          savedOffsetX.value = cx;
          savedOffsetY.value = cy;
          if (onZoomChange) runOnJS(onZoomChange)(true);
        }
      });

    // ── Pinch: zoom 1–4x with focal point ──
    const pinch = Gesture.Pinch()
      .onStart((e) => {
        savedScale.value = scale.value;
        savedOffsetX.value = offsetX.value;
        savedOffsetY.value = offsetY.value;
        pinchFocalX.value = e.focalX - SCREEN_W / 2;
        pinchFocalY.value = e.focalY - SCREEN_H / 2;
      })
      .onUpdate((e) => {
        const newScale = Math.max(1, Math.min(4, savedScale.value * e.scale));
        const ratio = newScale / savedScale.value;
        offsetX.value =
          pinchFocalX.value + (savedOffsetX.value - pinchFocalX.value) * ratio;
        offsetY.value =
          pinchFocalY.value + (savedOffsetY.value - pinchFocalY.value) * ratio;
        scale.value = newScale;
      })
      .onEnd(() => {
        // A slight pinch snaps back to the whole photo. Left at 1.1x it kept
        // the viewer "zoomed": the drag only moved the photo about and a swipe
        // down never closed it (Requests: swipe down to close photo post).
        if (scale.value <= ZOOM_SNAP_BACK) {
          scale.value = withTiming(1, { duration: 200 });
          offsetX.value = withTiming(0, { duration: 200 });
          offsetY.value = withTiming(0, { duration: 200 });
          savedScale.value = 1;
          savedOffsetX.value = 0;
          savedOffsetY.value = 0;
          if (onZoomChange) runOnJS(onZoomChange)(false);
        } else {
          savedScale.value = scale.value;
          savedOffsetX.value = offsetX.value;
          savedOffsetY.value = offsetY.value;
          // Clamp offsets
          const maxX = Math.max(
            0,
            (SCREEN_W * scale.value - SCREEN_W) / 2,
          );
          const maxY = Math.max(
            0,
            (SCREEN_H * scale.value - SCREEN_H) / 2,
          );
          offsetX.value = withSpring(
            Math.max(-maxX, Math.min(maxX, offsetX.value)),
            { damping: 20, stiffness: 200 },
          );
          offsetY.value = withSpring(
            Math.max(-maxY, Math.min(maxY, offsetY.value)),
            { damping: 20, stiffness: 200 },
          );
          if (onZoomChange) runOnJS(onZoomChange)(true);
        }
      });

    // ── Pan: move image when zoomed (manualActivation fails when at 1x) ──
    const pan = Gesture.Pan()
      .minPointers(1)
      .maxPointers(2)
      .manualActivation(true)
      .onTouchesMove((_e, stateManager) => {
        if (scale.value > 1.05) {
          stateManager.activate();
        } else {
          stateManager.fail();
        }
      })
      .onStart(() => {
        savedOffsetX.value = offsetX.value;
        savedOffsetY.value = offsetY.value;
      })
      .onUpdate((e) => {
        offsetX.value = savedOffsetX.value + e.translationX;
        offsetY.value = savedOffsetY.value + e.translationY;
      })
      .onEnd((e) => {
        const maxX = Math.max(
          0,
          (SCREEN_W * scale.value - SCREEN_W) / 2,
        );
        const maxY = Math.max(
          0,
          (SCREEN_H * scale.value - SCREEN_H) / 2,
        );
        // Pulled down past the photo's top edge: close, as at 1x.
        const pastTop = offsetY.value - maxY;
        if (onDismiss && (pastTop > DISMISS_THRESHOLD || (e.velocityY > DISMISS_FLICK && pastTop > 24))) {
          runOnJS(onDismiss)();
          return;
        }
        offsetX.value = withSpring(
          Math.max(-maxX, Math.min(maxX, offsetX.value)),
          { damping: 20, stiffness: 200 },
        );
        offsetY.value = withSpring(
          Math.max(-maxY, Math.min(maxY, offsetY.value)),
          { damping: 20, stiffness: 200 },
        );
      });

    // ── Single tap: show/hide the viewer's buttons. Waits for the double tap
    // to fail, so a zoom never flashes the buttons first.
    const singleTap = Gesture.Tap()
      .numberOfTaps(1)
      .maxDuration(250)
      .onEnd((_e, success) => {
        if (success && onTap) runOnJS(onTap)();
      });

    const composed = Gesture.Simultaneous(pinch, Gesture.Exclusive(doubleTap, singleTap), pan);

    const animStyle = useAnimatedStyle(() => ({
      transform: [
        { translateX: offsetX.value },
        { translateY: offsetY.value },
        { scale: scale.value },
      ],
    }));

    return (
      <View style={{ width: SCREEN_W, height: SCREEN_H, overflow: "hidden" }}>
        <GestureDetector gesture={composed}>
          <Animated.View
            style={[
              {
                width: SCREEN_W,
                height: SCREEN_H,
                justifyContent: "center",
                alignItems: "center",
              },
              animStyle,
            ]}
          >
            {!loaded && <PhotoAsDrawn uri={preview ?? uri} width={SCREEN_W} height={SCREEN_H} />}
            {showPreview && (
              // The file the feed drew, decoded again at screen size.
              <SmartImage
                source={{ uri: preview }}
                style={{ position: "absolute", width: SCREEN_W, height: SCREEN_H }}
                contentFit="contain"
              />
            )}
            <SmartImage
              source={{ uri }}
              // Both are `contain` in the same box, so the swap lands the
              // original exactly where the preview was — no jump, no reflow.
              style={{ width: SCREEN_W, height: SCREEN_H, opacity: showPreview ? 0 : 1 }}
              contentFit="contain"
              // Every source pixel, for pinch-zoom. expo-image still scales an
              // original past Android's 100 MB canvas limit down to fit, where
              // RN Image drew it as-is and crashed with "trying to draw too
              // large bitmap". Disk only, so a few full-size originals do not
              // evict the feed's thumbnails from the memory cache.
              allowDownscaling={false}
              cachePolicy="disk"
              onLoad={() => setLoaded(true)}
            />
          </Animated.View>
        </GestureDetector>
        {!loaded && !showPreview && (
          <View
            style={[
              StyleSheet.absoluteFill,
              { alignItems: "center", justifyContent: "center" },
            ]}
            pointerEvents="none"
          >
            <ActivityIndicator size="small" color="#fff" />
          </View>
        )}
      </View>
    );
  },
);

/**
 * The viewer itself, for surfaces that cannot push a screen. A profile on
 * Android sits above the navigator, which it hides, so ImageViewer pushed from
 * there opens out of sight; those surfaces render this in a Modal instead.
 */
export const ImageViewer = ({ params, onClose }: { params: any; onClose: () => void }) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const win = useSafeAreaFrame();
  // Pages are sized to the box the viewer really got, measured, so a viewer
  // shorter than the window (a Modal above the nav bar) never crops the
  // bottom of the picture. The window is only the first guess, and it is the
  // whole of it: useWindowDimensions leaves out the strip behind the buttons.
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const SCREEN_W = box?.width ?? win.width;
  const SCREEN_H = box?.height ?? win.height;
  const onRootLayout = useCallback((e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setBox((prev) => (prev && prev.width === width && prev.height === height ? prev : { width, height }));
    }
  }, []);

  const {
    imageUrl,
    images: rawImages,
    index: paramIndex,
    initialIndex: paramInitialIndex,
    allowDownload,
    soundtrack,
    galleryKey,
    postKey,
  } = params || {};

  // Opened from a post: its author, caption and action bar sit over the photo.
  const post = usePhotoViewerPost(postKey);

  const startIndex = paramInitialIndex ?? paramIndex ?? 0;

  /**
   * What the caller handed over: sized CDN URLs, because every feed surface
   * builds its image URLs once at the width its own card renders at. They are
   * already decoded on the device, which is what makes them worth keeping as
   * the thing to show first.
   */
  const previews: string[] = React.useMemo(() => {
    const src = rawImages?.length ? rawImages : imageUrl ? [imageUrl] : [];
    return src.map(normalizeImageUri).filter(Boolean);
  }, [rawImages, imageUrl]);

  /**
   * And what this screen actually shows: the originals behind them. Fullscreen
   * is the one surface that zooms, so it is the one that has to stop inheriting
   * the feed's resize — anything not on our CDN comes back unchanged.
   */
  const images: string[] = React.useMemo(
    () => previews.map((uri) => cdnImageSource(uri)),
    [previews],
  );

  const safeStartIndex = Math.max(0, Math.min(startIndex, images.length - 1));
  const [currentIndex, setCurrentIndex] = useState(safeStartIndex);
  const indexRef = useRef(safeStartIndex);

  const mainListRef = useRef<FlatList<any>>(null);

  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const opacity = useSharedValue(1);
  // Which way the drag that is closing the viewer goes: 1 down, 2 sideways.
  const dragAxis = useSharedValue(0);
  const isDismissing = useSharedValue(false);
  const [isZoomed, setIsZoomed] = useState(false);
  const isZoomedRef = useRef(false);
  const [isSaving, setIsSaving] = useState(false);
  // One tap hides the buttons for a clean look at the picture; zooming in
  // hides them by itself, and they come back at 1x.
  const [chromeHidden, setChromeHidden] = useState(false);
  const chromeOpacity = useSharedValue(1);
  useEffect(() => {
    chromeOpacity.value = withTiming(chromeHidden ? 0 : 1, { duration: 180 });
  }, [chromeHidden, chromeOpacity]);
  const chromeStyle = useAnimatedStyle(() => ({ opacity: chromeOpacity.value * opacity.value }));
  // A tap on the photo while comments are open closes them (like Shorts).
  const commentsOpenRef = useRef(false);
  const closeCommentsRef = useRef<() => void>(() => undefined);
  const toggleChrome = useCallback(() => {
    if (commentsOpenRef.current) closeCommentsRef.current();
    else setChromeHidden((h) => !h);
  }, []);

  /**
   * Comments open inside the viewer (Requests fa5a9786): the sheet slides up
   * and the photo moves into the space above it, like Shorts, instead of the
   * viewer closing and the card's sheet opening after it.
   */
  const [showComments, setShowComments] = useState(false);
  const { height: keyboardHeight } = useKeyboard();
  const commentsKeyboard = showComments && Platform.OS === "ios" ? keyboardHeight : 0;
  const commentsHeight = Math.round(Math.max(0, SCREEN_H - commentsKeyboard) * 0.68);
  const commentsSlide = useSharedValue(SCREEN_H);
  // The author, caption and buttons step aside while comments are open.
  const openComments = useCallback(() => { setShowComments(true); setChromeHidden(true); }, []);
  const closeComments = useCallback(() => { setShowComments(false); setChromeHidden(false); }, []);
  commentsOpenRef.current = showComments;
  closeCommentsRef.current = closeComments;
  const photoAreaStyle = useAnimatedStyle(() => {
    const shown = Math.min(commentsHeight, Math.max(0, commentsHeight - commentsSlide.value));
    if (shown <= 0) return { transform: [{ translateY: 0 }, { scale: 1 }] };
    const room = Math.max(1, SCREEN_H - commentsKeyboard - shown - insets.top);
    const scale = Math.min(1, room / SCREEN_H);
    // Scaled about the centre: lift it so its top sits under the status bar.
    const lift = insets.top - (SCREEN_H * (1 - scale)) / 2;
    return { transform: [{ translateY: lift }, { scale }] };
  }, [commentsHeight, commentsKeyboard, SCREEN_H, insets.top]);

  const handleDownload = useCallback(async () => {
    const uri = images[indexRef.current];
    if (!allowDownload || !uri || isSaving) return;

    setIsSaving(true);
    try {
      const isVideo = /^data:video\//i.test(uri) || /\.(mp4|mov|webm|avi)$/i.test(uri.split(/[?#]/)[0]);
      await saveToLibrary(uri, isVideo ? "video" : "image");
    } finally {
      setIsSaving(false);
    }
  }, [allowDownload, images, isSaving]);

  const closeViewer = onClose;

  useBackPress(closeViewer);

  // Drag down closes the viewer, and so does a swipe back (left to right, as
  // on every other page) on a single photo, where sideways turns no page. A
  // single photo has no pager at all (scrollEnabled below): its scroll view
  // took the drag on iPhone, so only the X closed it (Requests: Public Chat
  // photos).
  // A drag from the status bar strip is the phone's swipe down for
  // Notification Centre, not a close.
  const edgeTop = insets.top + topGestureGap(insets.top);
  // The photo follows the finger. Which way the drag closes is read from the
  // whole drag, not its first 15 points: a swipe right with a little downward
  // drift used to start as a drag down, kept the photo still sideways and
  // never closed it.
  const sidewaysCloses = images.length <= 1;
  // Closing is asked for on the JS side straight from the gesture, never from
  // the end of the fade: on the iPhone simulator that callback did not always
  // arrive, which left an invisible viewer over the page.
  const closeAfterFade = useCallback(() => {
    setTimeout(closeViewer, 190);
  }, [closeViewer]);
  // One chain, so every callback below is a worklet on the UI thread.
  const panGesture = Gesture.Pan()
    .activeOffsetY(15)
    // A single photo has no pager: a drag right closes it. With several, a
    // sideways drag turns the page instead.
    .activeOffsetX(sidewaysCloses ? [-10_000, 15] : [-10_000, 10_000])
    .failOffsetX(sidewaysCloses ? [-10_000, 10_000] : [-10, 10])
    .enabled(!isZoomed)
    .onTouchesDown((e, manager) => {
      'worklet';
      const touch = e.allTouches[0];
      if (touch && touch.absoluteY < edgeTop) manager.fail();
    })
    .onStart(() => {
      'worklet';
      dragAxis.value = 0;
    })
    .onUpdate((e) => {
      'worklet';
      if (isDismissing.value) return;
      const dx = sidewaysCloses ? Math.max(0, e.translationX) : 0;
      const dy = Math.max(0, e.translationY);
      translateX.value = dx;
      translateY.value = dy;
      opacity.value = Math.min(
        interpolate(dx, [0, SCREEN_W], [1, 0.3], Extrapolation.CLAMP),
        interpolate(dy, [0, DISMISS_THRESHOLD * 2], [1, 0.3], Extrapolation.CLAMP),
      );
    })
    .onEnd((e) => {
      'worklet';
      if (isDismissing.value) return;
      const right = sidewaysCloses
        && (e.translationX > SCREEN_W * BACK_SWIPE_SHARE || (e.velocityX > DISMISS_FLICK && e.translationX > 0));
      const down = e.translationY > DISMISS_THRESHOLD || (e.velocityY > DISMISS_FLICK && e.translationY > 0);
      if (!right && !down) return;
      // Leave the way the finger was going most.
      const sideways = right && (!down || Math.abs(e.translationX) > Math.abs(e.translationY));
      dragAxis.value = sideways ? 2 : 1;
      isDismissing.value = true;
      if (sideways) translateX.value = withTiming(SCREEN_W, { duration: 180 });
      else translateY.value = withTiming(SCREEN_H, { duration: 180 });
      opacity.value = withTiming(0, { duration: 180 });
      runOnJS(closeAfterFade)();
    })
    .onFinalize(() => {
      'worklet';
      if (isDismissing.value || (translateY.value === 0 && translateX.value === 0)) return;
      translateX.value = withSpring(0, { damping: 20, stiffness: 200 });
      translateY.value = withSpring(0, { damping: 20, stiffness: 200 });
      opacity.value = withSpring(1, { overshootClamping: true });
    });

  const animatedContainer = useAnimatedStyle(() => ({
    opacity: 0.5 + opacity.value * 0.5,
    transform: [{ translateX: translateX.value }, { translateY: translateY.value }],
  }));

  const animatedBg = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  const getItemLayout = useCallback(
    (_: any, index: number) => ({
      length: SCREEN_W,
      offset: SCREEN_W * index,
      index,
    }),
    [SCREEN_W],
  );

  const onScrollEnd = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      const x = e.nativeEvent.contentOffset.x;
      const idx = Math.round(x / SCREEN_W);
      const clamped = Math.max(0, Math.min(idx, images.length - 1));
      indexRef.current = clamped;
      setCurrentIndex(clamped);
      if (galleryKey) rememberGalleryIndex(galleryKey, clamped);
      if (isZoomedRef.current) setChromeHidden(false);
      isZoomedRef.current = false;
      setIsZoomed(false);
    },
    [images.length, SCREEN_W, galleryKey],
  );

  // A split-screen or fold resize changes the page width; re-align to the
  // current page so the pager does not rest between two images.
  const pageWidthRef = useRef(SCREEN_W);
  useEffect(() => {
    if (pageWidthRef.current === SCREEN_W) return;
    pageWidthRef.current = SCREEN_W;
    mainListRef.current?.scrollToOffset({ offset: SCREEN_W * indexRef.current, animated: false });
  }, [SCREEN_W]);

  const scrollToImage = useCallback(
    (idx: number) => {
      const clamped = Math.max(0, Math.min(idx, images.length - 1));
      mainListRef.current?.scrollToIndex({ index: clamped, animated: true });
      indexRef.current = clamped;
      setCurrentIndex(clamped);
      if (galleryKey) rememberGalleryIndex(galleryKey, clamped);
    },
    [images.length, galleryKey],
  );

  const handleZoomChange = useCallback((zoomed: boolean) => {
    if (zoomed !== isZoomedRef.current) setChromeHidden(zoomed);
    isZoomedRef.current = zoomed;
    setIsZoomed(zoomed);
  }, []);

  const renderItem = useCallback(
    ({ item, index }: { item: string; index: number }) => (
      <ZoomableImage
        uri={item}
        preview={previews[index]}
        width={SCREEN_W}
        height={SCREEN_H}
        onZoomChange={handleZoomChange}
        onTap={toggleChrome}
        onDismiss={closeViewer}
      />
    ),
    [handleZoomChange, toggleChrome, closeViewer, previews, SCREEN_W, SCREEN_H],
  );

  const keyExtractor = useCallback((_: string, i: number) => `img-${i}`, []);

  const dots = images.length > 1 ? (
    <View style={styles.dotsRow} pointerEvents="box-none">
      {images.map((_, idx) => (
        <Pressable
          key={idx}
          onPress={() => scrollToImage(idx)}
          hitSlop={{ top: 18, bottom: 18, left: 4, right: 4 }}
          accessibilityRole="button"
          accessibilityLabel={t("player.goToImage", { index: idx + 1 })}
        >
          <View
            style={[
              styles.dot,
              idx === currentIndex ? styles.dotActive : styles.dotInactive,
            ]}
          />
        </Pressable>
      ))}
    </View>
  ) : null;

  return (
    // A dark room in every theme: System Light's colour pass would otherwise
    // turn the buttons and the text over the photo light.
    <DarkRoomProvider>
    <View className="dark-surface" style={styles.root} onLayout={onRootLayout}>
      <StatusBar barStyle="light-content" backgroundColor="transparent" />
      <Animated.View
        style={[StyleSheet.absoluteFill, { backgroundColor: "#000" }, animatedBg]}
      />

      <GestureDetector gesture={panGesture}>
        <Animated.View style={[{ flex: 1, overflow: "hidden" }, animatedContainer, photoAreaStyle]}>
          {/* One photo: no scroll view under the finger at all. A horizontal
              list, even with scrolling off, kept the drag right on iPhone. */}
          {images.length <= 1 ? (
            images.length ? renderItem({ item: images[0], index: 0 }) : null
          ) : (
          <FlatList
            ref={mainListRef}
            data={images}
            keyExtractor={keyExtractor}
            horizontal
            pagingEnabled
            scrollEnabled={!isZoomed && images.length > 1}
            showsHorizontalScrollIndicator={false}
            initialScrollIndex={safeStartIndex}
            getItemLayout={getItemLayout}
            renderItem={renderItem}
            onMomentumScrollEnd={onScrollEnd}
            bounces={false}
            windowSize={3}
            maxToRenderPerBatch={3}
            removeClippedSubviews={false}
          />
          )}
        </Animated.View>
      </GestureDetector>

      {/* ── Top bar ─────────────────────────────────────────────────── */}
      <Animated.View
        style={[styles.topBar, { top: insets.top + 16 }, chromeStyle]}
        pointerEvents={chromeHidden ? "none" : "box-none"}
      >
        {/* Counter pill — absolutely centered */}
        {images.length > 1 && (
          <View style={styles.counterWrap} pointerEvents="none">
            <View style={styles.counterPill}>
              <MediaControlText style={styles.counterText}>
                {`${currentIndex + 1} / ${images.length}`}
              </MediaControlText>
            </View>
          </View>
        )}

        {/* Action buttons — right */}
        <View style={styles.topBarActions}>
          {allowDownload && (
            <TouchableOpacity
              onPress={handleDownload}
              activeOpacity={0.7}
              style={styles.glassButton}
              disabled={isSaving}
              hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
              accessibilityRole="button"
              accessibilityLabel={t("player.downloadImage")}
            >
              {isSaving ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <MediaControlIcon name="Download" size={20} />
              )}
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={closeViewer}
            activeOpacity={0.7}
            style={styles.glassButton}
            hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={t("common.close")}
          >
            <MediaControlIcon name="X" size={20} />
          </TouchableOpacity>
        </View>
      </Animated.View>

      {soundtrack?.url && (
        <Animated.View
          style={[{ position: "absolute", top: insets.top + 80, left: 16, right: 16 }, chromeStyle]}
          pointerEvents={chromeHidden ? "none" : "auto"}
        >
          <SoundtrackBadge title={soundtrack.title} creator={soundtrack.creator} url={soundtrack.url} />
        </Animated.View>
      )}
      <MenuViewport>
      {post && (
        <Animated.View
          style={[StyleSheet.absoluteFill, chromeStyle]}
          pointerEvents={chromeHidden ? "none" : "box-none"}
        >
          <PhotoViewerPostOverlay
            post={post}
            bottomInset={insets.bottom}
            closeViewer={closeViewer}
            pagination={dots}
            onOpenComments={openComments}
          />
        </Animated.View>
      )}
      </MenuViewport>
      {post && (
        <CommentBottomSheet
          visible={showComments}
          inlineHeight={commentsHeight}
          bottomOffset={commentsKeyboard}
          slideOffset={commentsSlide}
          onClose={closeComments}
          tokenId={post.tokenId}
          postCreator={{ address: post.address, displayName: post.displayName, username: post.username }}
        />
      )}
      {!post && dots && (
        <Animated.View
          style={[styles.standaloneDots, { bottom: insets.bottom + 24 }, chromeStyle]}
          pointerEvents={chromeHidden ? "none" : "box-none"}
        >
          {dots}
        </Animated.View>
      )}
    </View>
    </DarkRoomProvider>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: "transparent",
  },
  topBar: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    zIndex: 50,
  },
  counterWrap: {
    position: "absolute",
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  topBarActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  counterPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  counterText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "600",
  },
  // Bare glyphs over the photo: no square behind them.
  glassButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  standaloneDots: { position: "absolute", left: 0, right: 0 },
  dotsRow: {
    flexWrap: "wrap",
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 8,
    zIndex: 50,
  },
  dot: {
    height: 8,
    borderRadius: 4,
  },
  dotActive: {
    width: 12,
    backgroundColor: "#fff",
  },
  dotInactive: {
    width: 8,
    backgroundColor: "rgba(255,255,255,0.5)",
  },
});

const ImageViewerScreen = () => {
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  // Once only: a swipe and a tap on X (or a late second call) must never pop
  // the page under the viewer too.
  const closed = useRef(false);
  const close = useCallback(() => {
    if (closed.current || !navigation.canGoBack()) return;
    closed.current = true;
    navigation.goBack();
  }, [navigation]);
  return <ImageViewer params={route?.params} onClose={close} />;
};

export default ImageViewerScreen;
