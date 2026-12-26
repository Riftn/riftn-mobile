import { useHomePostFilter } from "../../hooks/useHomePostFilter";
import { useUprightWindow } from "../../hooks/useUprightWindow";
import { useFeedScrollLifecycle } from "../../hooks/useFeedScrollLifecycle";
import React, {
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  View,
  type ViewToken,
} from "react-native";
import { useBackPress } from "../../hooks/useBackPress";
import { useSwipeBackAction } from "../../hooks/useSwipeBack";
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedStyle,
  useScrollOffset,
  useSharedValue,
  withSpring,
  withTiming,
  type SharedValue,
} from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Icon from "../ui/Icon";
import FeedCard from "./FeedCard";
import { feedPhotoWidth } from "../../libs/feed-photo-width";
import FeedCardSkeleton from "../Feed/FeedCardSkeleton";
import { useMatureCovered } from "./MatureTileCover";
import { knownImageAspect } from "../../hooks/useImageAspect";
import { photoOnHand, PhotoShownContext } from "../../libs/photos-on-hand";
import { galleryStripSizes } from "../../libs/feed-image-layout";
import { buildFeedImageUrls, getImageUrl } from "../../libs/misc";
import {
  createFeedVisibilityStore,
  useRowVisibility,
  type FeedVisibilityStore,
} from "../../libs/feedVisibility";

// One row's subscription to the store, so a swipe re-renders the card that
// left the screen and the card that arrived, and nothing else.
const PhotoPostSeparator = () => <View style={styles.postSeparator} />;

/** The full picture of a post's first photo, as its card asks for it. */
const firstPhoto = (item: UnifiedFeedItem) => item.imageUrls?.length
  ? buildFeedImageUrls([item.imageUrls[0]])[0]
  : getImageUrl(item.imageUrl || item.thumbnailUrl || "");

/** Longest the tapped photo stands in for its card. */
const HAND_OVER_MS = 1200;

/**
 * What slides up while the real card is being built: the photo that was just
 * tapped, at the size it will have in its post. The sheet used to rise empty.
 */
const OpeningPost = memo(function OpeningPost({ item }: { item: UnifiedFeedItem }) {
  const { width, height } = useUprightWindow();
  const { isMinimal } = useAppTheme();
  const covered = useMatureCovered(item.contentRating);
  const photo = useMemo(() => {
    const original = firstPhoto(item);
    // A tall photo stops at 55% of the screen, as it does in its post.
    const tallest = (width - 40) / (height * 0.55);
    const urls = item.imageUrls && item.imageUrls.length > 1 ? buildFeedImageUrls(item.imageUrls, feedPhotoWidth(width)) : [];
    // The strip's column: the card's own inside a card, the screen on Minimal,
    // less the strip's thin frame.
    const sizes = urls.length ? galleryStripSizes(width - (isMinimal ? 2 : 44), urls.map(knownImageAspect), height * 0.55) : undefined;
    return {
      uri: covered ? undefined : photoOnHand(original),
      ratio: Math.max(knownImageAspect(original) ?? 4 / 3, tallest),
      strip: sizes && {
        height: sizes.height,
        // The next photo is asked for here already, so it is on its way while
        // the card is being built.
        photos: urls.slice(0, 2).map((url, i) => ({ uri: covered ? undefined : photoOnHand(url) ?? (i ? url : undefined), width: sizes.widths[i] })),
      },
    };
  }, [item, covered, width, height, isMinimal]);
  return <FeedCardSkeleton count={1} photo={photo} />;
});

const VisibleImageCard = memo(function VisibleImageCard({
  item,
  rowKey,
  store,
  fullscreen,
}: {
  item: UnifiedFeedItem;
  rowKey: string;
  store: FeedVisibilityStore;
  fullscreen: boolean;
}) {
  const { isVisible } = useRowVisibility(store, rowKey);
  return <FeedCard item={item} isVisible={isVisible} enablePreview immersive={fullscreen} />;
});
import { useAppTheme } from "../../context/ThemeContext";
import { useAskAhead } from "../../hooks/useAskAhead";
import { PAGE_LEAD } from "../../libs/pageLead";
import { minimalPage } from "../../theme/minimal";
import { getUnifiedFeed } from "../../services/feed.unified.service";
import type { UnifiedFeedItem } from "../../services/feed.unified.service";

// Animated wrapper so a worklet onScroll runs on the UI thread; cast keeps FlatList generics.
const AnimatedFlatList = Animated.FlatList as unknown as typeof FlatList;

/** The grab-handle strip that caps the sheet and doubles as its drag target. */
const GRAB_ROW_HEIGHT = 30;
const SHEET_RADIUS = 22;

const OPEN_SPRING = {
  damping: 30,
  stiffness: 340,
  mass: 0.9,
  overshootClamping: true,
  restDisplacementThreshold: 0.5,
  restSpeedThreshold: 2,
} as const;

const CLOSE_TIMING = { duration: 220, easing: Easing.bezier(0.4, 0, 1, 1) } as const;
// Only ever runs when the host's chrome changes size mid-session (the filter
// panel opening under the nav bar), so it just needs to not jump.
const INSET_TIMING = { duration: 200, easing: Easing.bezier(0.25, 1, 0.5, 1) } as const;

/** A drag this far down, or thrown this fast, dismisses the sheet. */
const CLOSE_DRAG_DISTANCE = 76;
const CLOSE_DRAG_VELOCITY = 550;

export interface ImageFeedDrawerProps {
  /** Posts already loaded by the surface that opened the drawer. */
  initialItems: UnifiedFeedItem[];
  /** Index into `initialItems` of the tapped post. */
  initialIndex: number;
  /** Feed query params, minus postType — the drawer always asks for images. */
  feedParams?: Record<string, any>;
  publicHome?: boolean;
  pageSize?: number;
  /**
   * Height of the host chrome the sheet rests below. The sheet is a full screen
   * tall and simply sits this far down, so the strip that hangs off the bottom
   * is exactly what it reclaims once the chrome collapses.
   */
  topInset?: number;
  fullscreen?: boolean;
  controlsTopInset?: number;
  /**
   * The host header's live translateY (0 when shown, -topInset when collapsed).
   * The sheet adds it to its own offset, so a collapsed header means a
   * fullscreen sheet without a single frame of disagreement between the two.
   */
  headerTranslateY?: SharedValue<number> | null;
  /**
   * Written by the sheet: 0 while it is away, 1 once it covers the page. The
   * host fades what is behind by it, both ways and under the finger.
   */
  cover?: SharedValue<number>;
  /** Room to leave under the last card (floating tab bar, home indicator). */
  bottomInset?: number;
  /** Worklet scroll handler driving the host's collapsible header. */
  scrollHandler?: any;
  onScrollBegin?: () => void;
  onScrollEnd?: () => void;
  /**
   * The X in the grab handle. Hosts whose own chrome offers a way out — the
   * home nav bar, whose leading slot becomes a back arrow — turn it off rather
   * than show two exits at once. The routed host has no nav bar, so it keeps it.
   */
  showCloseButton?: boolean;
  /** Called once the sheet has finished animating off-screen. */
  onClose: () => void;
}

export interface ImageFeedDrawerHandle {
  /** Slide the sheet out, then fire `onClose`. Same path as the X and back. */
  close: () => void;
}

/**
 * The image feed, as a sheet that hangs off the bottom of the host's nav chrome
 * rather than a screen that covers it.
 *
 * Tapping a tile in the collage used to push a full screen whose only way back
 * was a chevron in a black banner. Here the nav bar stays where it was and
 * stays live, and the sheet is dismissed the way a sheet is: flick it down,
 * tap the X, or press back.
 *
 * The sheet is deliberately laid out once and never re-laid-out: it is always a
 * full screen tall and only ever moves by `transform`. Animating its height (or
 * a spacer inside the list, which is how the feeds behind it handle their own
 * header) would resize the list's content box on every frame of the collapse
 * and shift every row below the fold — the same trap documented in
 * HomeImageGrid.
 */
const ImageFeedDrawer = forwardRef<ImageFeedDrawerHandle, ImageFeedDrawerProps>(({
  initialItems,
  initialIndex,
  feedParams,
  publicHome = false,
  pageSize = 20,
  topInset = 0,
  fullscreen = false,
  controlsTopInset = 0,
  headerTranslateY = null,
  cover,
  bottomInset = 0,
  scrollHandler,
  onScrollBegin,
  onScrollEnd,
  showCloseButton = true,
  onClose,
}, ref) => {
  const scrollLifecycle = useFeedScrollLifecycle(onScrollBegin, onScrollEnd);
  const { t } = useTranslation();
  const { colors, skin, isMinimal, isLight } = useAppTheme();
  const sheetBackground = skin
    ? fullscreen ? skin.page : "transparent"
    : isMinimal ? minimalPage(isLight) : colors.neutrals[900];
  const { height: SCREEN_HEIGHT } = useUprightWindow();
  const [items, setItems] = useState<UnifiedFeedItem[]>(initialItems);
  // Which card is in view lives in a store, not React state: as `useState` it
  // re-rendered this whole sheet — gesture, animation and list — on every
  // viewability tick of a swipe, and the `renderItem` built from it changed
  // identity each time, so VirtualizedList re-rendered every mounted card to
  // tell one it was on screen. Each row now subscribes to its own key (the
  // same arrangement as the home feed, see libs/feedVisibility).
  // The tapped post is rotated to the front (see orderedItems), so the card in
  // view on open is index 0 — not initialIndex.
  const visibilityStore = useMemo(() => createFeedVisibilityStore(), []);
  const [noMore, setNoMore] = useState(false);

  // Whatever the grid had already paged in is page 1..n; carry on from there
  // rather than re-requesting pages the caller handed us. Counted in pages of
  // `pageSize`, also when two of them came at once.
  const pageRef = useRef(Math.max(1, Math.ceil(initialItems.length / pageSize)));
  const exhaustedRef = useRef(false);
  const inFlightRef = useRef(false);

  const listRef = useAnimatedRef<any>();
  // Read straight off the scroll view on the UI thread, so the drag-to-dismiss
  // gesture can tell "at the top" without taking over onScroll — that belongs
  // to the host's header handler.
  const scrollY = useScrollOffset(listRef);

  // ── Sheet position ────────────────────────────────────────────────────────
  // One value for the whole vertical story: SCREEN_HEIGHT while closed, 0 while
  // open and resting, and whatever the finger says mid-drag. The host chrome's
  // own offset is added on top of it, never folded into it.
  const sheetY = useSharedValue(SCREEN_HEIGHT);
  const dragStart = useSharedValue(0);
  const topInsetSV = useSharedValue(topInset);
  const headerSV = headerTranslateY ?? null;
  const closingRef = useRef(false);

  // The list is held back for one frame so the slide can begin in the commit
  // that mounts the sheet. FeedCard is a heavy mount — a carousel, an action
  // bar and a dozen lazy sheets each — and rendering even one of them in the
  // same commit pushed `withSpring` a frame or more past the tap, which is the
  // pause that read as "nothing happened yet". The sheet is still off the
  // bottom of the screen in that frame. On a slow phone the cards take longer,
  // so the sheet rises with the tapped photo in it (OpeningPost) meanwhile.
  const [contentReady, setContentReady] = useState(false);
  // The card's own copy of the photo is drawn a few frames after the card, so
  // the opening post stays on top until it is there: the photo that was just
  // tapped used to go blank between the two.
  const [handedOver, setHandedOver] = useState(() => {
    const tapped = initialItems[initialIndex];
    return fullscreen || !tapped || !photoOnHand(firstPhoto(tapped));
  });
  const handOver = useCallback(() => setHandedOver(true), []);
  useEffect(() => {
    if (handedOver || !contentReady) return;
    // A covered or broken photo never reports itself.
    const timer = setTimeout(handOver, HAND_OVER_MS);
    return () => clearTimeout(timer);
  }, [handedOver, contentReady, handOver]);
  useLayoutEffect(() => {
    sheetY.value = withSpring(0, OPEN_SPRING);
    const raf = requestAnimationFrame(() => setContentReady(true));
    return () => cancelAnimationFrame(raf);
  }, [sheetY]);

  useAnimatedReaction(
    () => interpolate(sheetY.value, [SCREEN_HEIGHT * 0.3, SCREEN_HEIGHT * 0.9], [1, 0], Extrapolation.CLAMP),
    (covered) => { if (cover) cover.value = covered; },
    [cover, SCREEN_HEIGHT],
  );

  useEffect(() => {
    topInsetSV.value = withTiming(topInset, INSET_TIMING);
  }, [topInset, topInsetSV]);

  // Once closing starts it always finishes. If anything cut the slide short
  // (a drag settling, a second back), the sheet used to sit off screen with
  // the feed under it still hidden and every later back ignored, so the app
  // showed an empty black feed until it was restarted.
  const closing = useSharedValue(false);
  const close = useCallback(() => {
    if (closingRef.current) return;
    closingRef.current = true;
    closing.value = true;
    sheetY.value = withTiming(SCREEN_HEIGHT, CLOSE_TIMING, () => {
      "worklet";
      runOnJS(onClose)();
    });
  }, [sheetY, onClose, SCREEN_HEIGHT, closing]);

  // The host's nav bar drives the same animated dismissal the X and the flick
  // use, rather than unmounting the sheet from under itself.
  useImperativeHandle(ref, () => ({ close }), [close]);

  // Back closes the sheet instead of unwinding the whole screen behind it.
  useBackPress(close);
  useSwipeBackAction(close, fullscreen);

  const sheetStyle = useAnimatedStyle(() => {
    const headerOffset = headerSV ? headerSV.value : 0;
    const resting = Math.max(0, topInsetSV.value + headerOffset);
    return { transform: [{ translateY: resting + sheetY.value }] };
  });

  // The handle belongs to the "drawer" state. Once the chrome has collapsed and
  // the sheet is fullscreen there is nothing left to sit below, so it fades out
  // — scrolling up a little brings both back together.
  const grabStyle = useAnimatedStyle(() => {
    const inset = topInsetSV.value;
    if (inset <= 0 || !headerSV) return { opacity: 1 };
    const collapsed = Math.min(1, Math.max(0, -headerSV.value / inset));
    return { opacity: 1 - collapsed };
  });

  // Mirrors grabStyle's opacity so an invisible handle can't eat the top 30px
  // of a fullscreen sheet.
  const [handleActive, setHandleActive] = useState(true);
  useAnimatedReaction(
    () => {
      const inset = topInsetSV.value;
      if (inset <= 0 || !headerSV) return true;
      return -headerSV.value / inset < 0.5;
    },
    (active, prev) => {
      if (prev !== null && active !== prev) runOnJS(setHandleActive)(active);
    },
  );

  // ── Dismiss gestures ──────────────────────────────────────────────────────
  // A swipe that started in a scrolled list belongs to that list to the end.
  // Lock the direction before a sideways carousel swipe can pull the feed.
  const makePan = useCallback((fromList: boolean) =>
    Gesture.Pan()
      .maxPointers(1)
      .activeOffsetY(4)
      .failOffsetY(-5)
      .failOffsetX([-9, 9])
      .onTouchesDown((_, state) => {
        if (closing.value || (fromList && scrollY.value > 1)) state.fail();
      })
      .onStart(() => {
        dragStart.value = sheetY.value;
      })
      .onUpdate((e) => {
        if (!closing.value) sheetY.value = Math.max(0, dragStart.value + e.translationY);
      })
      .onEnd((e, success) => {
        if (closing.value) return;
        if (success && e.velocityY > -500 && (e.translationY >= CLOSE_DRAG_DISTANCE ||
            (e.translationY >= 18 && e.velocityY >= CLOSE_DRAG_VELOCITY))) {
          runOnJS(close)();
        } else {
          sheetY.value = withSpring(0, OPEN_SPRING);
        }
      }), [closing, scrollY, dragStart, sheetY, close]);
  const grabPan = useMemo(() => makePan(false), [makePan]);
  const contentPan = useMemo(() => makePan(true), [makePan]);

  // ── Feed ──────────────────────────────────────────────────────────────────
  const loadMore = useCallback(async () => {
    if (exhaustedRef.current || inFlightRef.current) return;
    inFlightRef.current = true;
    try {
      // On a profile two pages at once, where they start on a double page.
      // Elsewhere the order can depend on the page size.
      const held = pageRef.current;
      const pages = feedParams?.minter && held % 2 === 0 ? 2 : 1;
      const res = await getUnifiedFeed({
        ...(feedParams || {}),
        postType: "feed-images",
        page: held / pages + 1,
        limit: pageSize * pages,
      });
      const incoming = res.result || [];

      if (incoming.length === 0 || !res.pagination?.hasMore) {
        exhaustedRef.current = true;
        setNoMore(true);
      }
      pageRef.current = held + pages;

      setItems((prev) => {
        const seen = new Set(prev.map((i) => i.tokenId ?? i.id));
        const unique = incoming.filter((i) => !seen.has(i.tokenId ?? i.id));
        return unique.length ? [...prev, ...unique] : prev;
      });
    } catch {
      // Silent: the footer simply stops advancing.
    } finally {
      inFlightRef.current = false;
    }
  }, [feedParams, pageSize]);

  // Opening the feed *at* the tapped post, the way web's ImagesFeed does it:
  // rather than scrolling to an index — unreliable once rows are variable
  // height, since getItemLayout can no longer be supplied — the tapped post is
  // rotated to the front and the rest follow. Anything before it is still
  // reachable by closing the drawer, same as web.
  const publicPost = useHomePostFilter();
  const orderedItems = useMemo(() => {
    if (!items.length) return items;
    const start = Math.max(0, Math.min(initialIndex, items.length - 1));
    const ordered = start === 0 ? items : [...items.slice(start), ...items.slice(0, start)];
    return publicHome ? ordered.filter(publicPost) : ordered;
  }, [items, initialIndex, publicHome, publicPost]);

  const keyExtractor = useCallback(
    (item: UnifiedFeedItem, index: number) => String(item.tokenId ?? item.id ?? index),
    [],
  );

  // The card at the front is on screen the moment the sheet opens, before the
  // list has reported anything; the store starts empty, so seed it.
  useLayoutEffect(() => {
    const first = orderedItems[0];
    if (!first) return;
    const key = keyExtractor(first, 0);
    visibilityStore.update(new Set([key]), key);
  }, [orderedItems, keyExtractor, visibilityStore]);

  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: ViewToken[] }) => {
    const top = viewableItems.find((v) => v.isViewable && v.index != null);
    if (!top) return;
    const key = keyExtractor(top.item as UnifiedFeedItem, top.index as number);
    visibilityStore.update(new Set([key]), key);
  }).current;

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 60 }).current;

  const drawn = useAskAhead(orderedItems.length, loadMore);
  const renderItem = useCallback(
    ({ item, index }: { item: UnifiedFeedItem; index: number }) => {
      drawn(index);
      return <VisibleImageCard item={item} rowKey={keyExtractor(item, index)} store={visibilityStore} fullscreen={fullscreen} />;
    },
    [keyExtractor, visibilityStore, fullscreen, drawn],
  );

  const contentContainerStyle = useMemo(
    () => ({
      paddingTop: fullscreen ? 0 : GRAB_ROW_HEIGHT + 6,
      paddingHorizontal: fullscreen ? 0 : 8,
      // topInset is added because the bottom of the sheet hangs that far below
      // the screen until the chrome collapses.
      paddingBottom: bottomInset + topInset + 24,
    }),
    [bottomInset, topInset, fullscreen],
  );

  const renderFooter = useCallback(() => {
    if (!noMore) return null;
    return (
      <View style={styles.footer}>
        <Text style={[styles.footerText, { color: colors.neutrals[500] }]}>{t("feed.allCaughtUp")}</Text>
      </View>
    );
  }, [noMore, t, colors]);

  return (
    <View style={styles.clip} pointerEvents="box-none">
      <Animated.View testID="image-feed-surface" style={[styles.sheet, { backgroundColor: sheetBackground }, fullscreen && { borderTopLeftRadius: 0, borderTopRightRadius: 0 }, sheetStyle]}>
        <GestureDetector gesture={contentPan}>
          <View style={styles.fill}>
            {contentReady && (
              <PhotoShownContext.Provider value={handOver}>
              <View collapsable={false} style={[styles.fill, !handedOver && styles.waiting]}>
              <AnimatedFlatList
                ref={listRef}
                data={orderedItems}
                keyExtractor={keyExtractor}
                renderItem={renderItem}
                ItemSeparatorComponent={fullscreen ? PhotoPostSeparator : undefined}
                showsVerticalScrollIndicator={false}
                contentContainerStyle={contentContainerStyle}
                bounces={false}
                overScrollMode="never"
                onScroll={scrollHandler}
                scrollEventThrottle={16}
                onScrollBeginDrag={scrollLifecycle.begin}
                onScrollEndDrag={scrollLifecycle.endDrag}
                onMomentumScrollBegin={scrollLifecycle.momentumBegin}
                onMomentumScrollEnd={scrollLifecycle.momentumEnd}
                onViewableItemsChanged={onViewableItemsChanged}
                viewabilityConfig={viewabilityConfig}
                onEndReached={loadMore}
                onEndReachedThreshold={PAGE_LEAD}
                ListFooterComponent={renderFooter}
                // Deliberately not removeClippedSubviews, unlike the feeds: on
                // Android it clips against the parent's *untransformed* bounds,
                // and this list's parent is translated by the full height of
                // the nav chrome, which blanks the rows nearest the fold.
                // windowSize already bounds what stays mounted.
                // Omitting the prop is NOT off: RN defaults it to true on Android.
                removeClippedSubviews={false}
                windowSize={5}
                maxToRenderPerBatch={3}
                // One, not three: the tapped post is rotated to the front, so
                // it is the only card on screen when the sheet lands. The next
                // two used to mount in the same commit as the open and cost it
                // its first frames.
                initialNumToRender={1}
              />
              </View>
              </PhotoShownContext.Provider>
            )}
            {!fullscreen && !(contentReady && handedOver) && !!orderedItems[0] && (
              <View pointerEvents="none" style={[styles.opening, contentContainerStyle]}><OpeningPost item={orderedItems[0]} /></View>
            )}
          </View>
        </GestureDetector>

        <GestureDetector gesture={grabPan}>
          <Animated.View
            style={[styles.grabRow, { backgroundColor: sheetBackground }, fullscreen && { top: controlsTopInset, backgroundColor: "transparent", borderTopLeftRadius: 0, borderTopRightRadius: 0 }, grabStyle]}
            pointerEvents={handleActive ? "auto" : "none"}
          >
            <View style={[styles.grabBar, { backgroundColor: colors.neutrals[600] }]} />
            {showCloseButton && (
              <Pressable
                onPress={close}
                hitSlop={14}
                accessibilityRole="button"
                accessibilityLabel={t("feed.closeImages")}
                style={styles.closeBtn}
              >
                <Icon name="X" size={18} color={colors.neutrals[400]} />
              </Pressable>
            )}
          </Animated.View>
        </GestureDetector>
      </Animated.View>
    </View>
  );
});

ImageFeedDrawer.displayName = "ImageFeedDrawer";

export default ImageFeedDrawer;

const styles = StyleSheet.create({
  // Clips the strip of sheet that hangs below the screen while the host chrome
  // is still showing, so nothing bleeds past the bottom edge.
  //
  // zIndex sits one below HomeScreen's headerClip (10) on purpose: the nav bar
  // has to keep painting — and taking taps — above the sheet, since staying
  // navigable is the whole point of stopping short of it.
  clip: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 9,
    overflow: "hidden",
  },
  sheet: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: "100%",
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
    overflow: "hidden",
  },
  fill: { flex: 1 },
  waiting: { opacity: 0 },
  opening: { position: "absolute", top: 0, left: 0, right: 0 },
  postSeparator: { height: 12 },
  grabRow: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    height: GRAB_ROW_HEIGHT,
    alignItems: "center",
    justifyContent: "center",
    borderTopLeftRadius: SHEET_RADIUS,
    borderTopRightRadius: SHEET_RADIUS,
  },
  grabBar: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
  closeBtn: {
    position: "absolute",
    right: 12,
    top: 0,
    bottom: 0,
    width: 32,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  footer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 48,
  },
  footerText: {
    fontSize: 14,
    marginTop: 12,
    fontWeight: "500",
  },
});
