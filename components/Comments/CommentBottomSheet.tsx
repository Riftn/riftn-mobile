import { MenuViewport, useMenuBack } from "../Chat/MenuViewport";
import { useSheetClosed } from '../../hooks/useSheetClosed';
import React, { memo, useCallback, useDeferredValue, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Alert, View, Text, Modal, Pressable, useWindowDimensions, StyleSheet, Keyboard, Platform } from "react-native";
import { useBackPress } from "../../hooks/useBackPress";
import { useTranslation } from "react-i18next";
import Animated, {
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  runOnJS,
  Easing,
  type SharedValue,
} from "react-native-reanimated";
import DraggableSheet from "../ui/DraggableSheet";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import CommentSection, { type CommentStart } from "./CommentSection";
import ComposerSeat from "./ComposerSeat";
import CommentsSheetHead, { type CommentsSheetTab } from "./CommentsSheetHead";
import type { CommentSort } from "../../libs/comment-order";
import { useCommentCount } from "../../libs/comment-count-store";
import { readCommentSort, saveCommentSort } from "../../libs/comment-sort-pref";
import PageContentSkeleton from "../common/PageContentSkeleton";
import RepostTab from "./RepostTab";
import QuoteTab from "./QuoteTab";
import useKeyboard from "../../hooks/useKeyboard";
import { ScreenSpaceWindowContext } from "../../hooks/useComposerKeyboard";
import { useKeyboardRide } from "../../hooks/useKeyboardRide";
import type { PostCreator } from "../../libs/impersonation";
import { useAppTheme } from "../../context/ThemeContext";
import { SheetFrost } from "../theme/CardFrost";
import { ProfileOpenOverride, useUserProfilePresentation, useUserProfileSheet } from "../../context/UserProfileSheetContext";
import {
  MINIMAL_HAIRLINE,
  minimalPage,
} from "../../theme/minimal";
import { SHEET_GLASS_BORDER } from "../../theme/sheetGlass";
import { useOnOpen } from "../../hooks/useOnOpen";
import SheetBackdrop, { useSheetBackdrop } from "../ui/SheetBackdrop";
import { useKeyboardSpace } from "../ui/KeyboardSpace";
import { topGestureGap } from "../../libs/system-edges";

const SHEET_FRACTION = 0.82;
// The split sheet on post pages: half the screen, like Shorts.
const SPLIT_FRACTION = 0.5;

// Use the same list boundary as React Native's Modal. The inline Shorts
// sheet is inside a vertical pager: without resetting its list context RN
// replaces each nested vertical list's ScrollView with a non-scrolling View.
const ListContextResetter = require('@react-native/virtualized-lists').default
  .VirtualizedListContextResetter as React.ComponentType<{ children: React.ReactNode }>;

// No likes tab: who reacted is the author's to see, and it lives behind the ⓘ
// in the reaction tray (ReactionInfoSheet) rather than in this public sheet.

interface CommentBottomSheetProps {
  /** Render within a shorts split view instead of covering the player. */
  inlineHeight?: number;
  /** Inline only: how tall the sheet may get while someone types in it. */
  inlineMost?: number;
  /** Inline only: the phone's own buttons, on a page that runs down behind them. */
  inlineInset?: number;
  /** Inline only: what the page keeps under itself (the app's bottom bar). */
  inlineUnder?: number;
  /** Inline only: the page it is on, whose fit to the keys is remembered. */
  inlinePlace?: string;
  /** The sheet's slide offset (0 = fully open, the sheet height = gone). Pass
   *  one in to move something else in lockstep with the sheet, e.g. the shorts
   *  player resizing as the split opens, closes and follows a drag. */
  slideOffset?: SharedValue<number>;
  visible: boolean;
  onClose: () => void;
  tokenId: number | string;
  highlightCommentId?: number | string;
  /** Opened to answer, edit or write, not only to read: the box comes up on it. */
  start?: CommentStart;
  contentType?: "video" | "feed";
  /** Composer hint for a new comment, passed to the comment list. */
  placeholder?: string;
  /** Creator turned replies off — swaps the composer for a notice. */
  commentsDisabled?: boolean;
  /** Who may reply, when replies are on; said above the composer. */
  replyPolicy?: "public" | "followers" | "following" | "mentioned";
  /** The post is published for children — see CommentSection. */
  forKids?: boolean;
  /** The post creator, for the Creator / Not-the-creator chips on comments. */
  postCreator?: PostCreator | null;
  /** Phone post pages: the bottom half of the screen, the post left in view
   *  above it with no scrim or blur over it (or over the logo and the pill).
   *  A tap up there closes the sheet. */
  split?: boolean;
  /** Split only: window y where the post above ends. The sheet grows up to
   *  meet it (up to the full sheet height), so nothing shows in between. */
  splitTopY?: number;
}

/**
 * The keys under the inline sheet. Shorts is a page, not a Modal, so its
 * sheet has the page's window and can follow the keys frame by frame, the way
 * a chat does. The line it draws is the composer's lower edge: once the keys
 * settle, that is measured and any gap left is eased out.
 */
function InlineKeys({ keys, under, place }: { keys: SharedValue<number>; under: number; place: string }) {
  const { ref, lift } = useKeyboardRide(`comments:${place}:${under}`, under);
  useAnimatedReaction(() => lift.value, (now) => { keys.value = now; });
  useLayoutEffect(() => () => { keys.value = 0; }, [keys]);
  return <View ref={ref} collapsable={false} pointerEvents="none" style={glassStyles.keysEdge} />;
}

/** A busy phone can take seconds to reach the list: its shape stands in then,
 *  so the sheet is never empty. A quick one never shows it. */
const LATE_ROWS_MS = 200;
function LateRows({ box, placeholder }: { box: boolean; placeholder?: string }) {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), LATE_ROWS_MS);
    return () => clearTimeout(timer);
  }, []);
  return (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1, overflow: "hidden" }}>
        {late ? <PageContentSkeleton section count={6} style={{ paddingTop: 12 }} /> : null}
      </View>
      {box ? <ComposerSeat placeholder={placeholder} /> : null}
    </View>
  );
}

/**
 * A name, mention or liker tapped in the sheet opens a profile. On Android the
 * profile is drawn in the app window, under this sheet's native Modal, so the
 * sheet (and the keyboard, when mid-reply) stayed on top of it. Calls
 * onProfileOpen when a profile opens, or changes, after the sheet came up.
 * Mounted only while the sheet is open, so closed sheets on every feed card
 * don't re-render with the profile state.
 */
/** The sheet's slide out (220ms) plus the native Modal's own dismissal. */
const IOS_PROFILE_AFTER_CLOSE_MS = 420;

function ProfileOpenWatcher({ onProfileOpen }: { onProfileOpen: () => void }) {
  const { profileVisible, profileIdentifier } = useUserProfilePresentation();
  const shown = profileVisible ? profileIdentifier : null;
  const atOpen = useRef(shown);
  useEffect(() => {
    if (shown && shown !== atOpen.current) onProfileOpen();
    atOpen.current = shown;
  }, [shown, onProfileOpen]);
  return null;
}

const CommentBottomSheetComponent: React.FC<CommentBottomSheetProps> = ({
  visible,
  onClose,
  tokenId,
  highlightCommentId,
  start,
  contentType = "video",
  commentsDisabled = false,
  replyPolicy,
  forKids = false,
  postCreator,
  inlineHeight,
  inlineMost = 0,
  inlineUnder = 0,
  inlinePlace = "shorts",
  inlineInset = 0,
  slideOffset,
  split = false,
  splitTopY,
  placeholder,
}) => {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  const { isMinimal, isLight, theme, skin } = useAppTheme();
  const inline = inlineHeight !== undefined;
  const { height: screenHeight } = useWindowDimensions();
  const splitHeight = splitTopY !== undefined && splitTopY > 0
    ? Math.min(screenHeight * SHEET_FRACTION, Math.max(screenHeight * SPLIT_FRACTION, screenHeight - splitTopY))
    : screenHeight * SPLIT_FRACTION;
  const SHEET_HEIGHT = inlineHeight ?? (split ? splitHeight : screenHeight * SHEET_FRACTION);
  const ownTranslateY = useSharedValue(SHEET_HEIGHT);
  const translateY = slideOffset ?? ownTranslateY;
  const backdropOpacity = useSharedValue(0);
  const [isFullyClosed, setIsFullyClosed] = useSheetClosed(visible);
  // The comment list mounts one render after the sheet itself. The handle and
  // the title row are what slide into view first, and building the list in the
  // same render held the slide back until the whole list existed. Once in, it
  // stays while the sheet is up or closing, so a reopen mid-close keeps it.
  const bodyNow = useDeferredValue(visible, false);
  const [bodyMounted, setBodyMounted] = useState(false);
  if (bodyNow && visible && !bodyMounted) setBodyMounted(true);
  if (isFullyClosed && bodyMounted) setBodyMounted(false);
  // The inline Shorts sheet has no backdrop: it sits inside the feed.
  // Android gets a plain scrim, not the live blur: the blur re-samples the
  // whole page on every frame the comment list scrolls (same cost PageDrawer
  // dropped). iOS keeps its system material, which is cheap.
  const backdrop = useSheetBackdrop(!inline && !split && Platform.OS !== "android");
  const [activeTab, setActiveTab] = useState<CommentsSheetTab>("comments");
  const count = useCommentCount(tokenId);
  // Opens in the order the reader last picked on this device.
  const [sort, setSort] = useState<CommentSort>(readCommentSort);
  const pickSort = useCallback((next: CommentSort) => {
    saveCommentSort(next);
    setSort(next);
  }, []);
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const toggleSearch = useCallback(() => setSearchOpen((open) => !open), []);
  /** Something unsent in the composer — CommentSection tells us. */
  const [hasUnsent, setHasUnsent] = useState(false);
  // While typing, the sheet grows by the room the keys take, up to the clock, so
  // the comments above the box stay in view. On Android it does that with the
  // keys, off the JS thread: lifted by a render, the box stood under them for a
  // moment and then jumped, and hung in the air when they left.
  const rides = Platform.OS === "android" || inline;
  const sheetKeys = useKeyboardSpace();
  const inlineKeys = useSharedValue(0);
  const keys = inline ? inlineKeys : sheetKeys;
  const { isVisible: kbVisible } = useKeyboard();
  const expandForKeyboard = !inline && !rides && kbVisible;
  const sheetMost = Math.max(SHEET_HEIGHT, inline ? inlineMost : screenHeight - insets.top - topGestureGap(insets.top));
  const grown = useAnimatedStyle(() => ({ height: Math.min(sheetMost, SHEET_HEIGHT + keys.value) }), [sheetMost, SHEET_HEIGHT, keys]);
  const keysRoom = useAnimatedStyle(() => ({ height: keys.value }), [keys]);

  useOnOpen(visible, () => {
    setActiveTab("comments");
    setSearchOpen(false);
    setQuery("");
  });

  useEffect(() => {
    if (visible) {
      setIsFullyClosed(false);
      // A shared offset can start parked further down than this sheet is tall;
      // begin the slide from the sheet's own bottom edge, not off past it.
      if (translateY.value > SHEET_HEIGHT) translateY.value = SHEET_HEIGHT;
      translateY.value = withTiming(0, {
        duration: 300,
        easing: Easing.out(Easing.cubic),
      });
      backdropOpacity.value = withTiming(1, { duration: 250 });
    } else if (translateY.value >= SHEET_HEIGHT - 1) {
      // Its own swipe or close button already slid it off: drop the window now.
      backdropOpacity.value = 0;
      setIsFullyClosed(true);
    } else {
      // Closed from outside (posting, opening a profile): slide it away before the window goes.
      translateY.value = withTiming(SHEET_HEIGHT, {
        duration: 220,
        easing: Easing.in(Easing.cubic),
      }, (finished) => {
        if (finished) runOnJS(setIsFullyClosed)(true);
      });
      backdropOpacity.value = withTiming(0, { duration: 180 });
    }
  }, [visible, translateY, backdropOpacity, SHEET_HEIGHT]);

  const finishClose = useCallback(() => {
    Keyboard.dismiss();
    onClose();
  }, [onClose]);

  const closeSheet = useCallback(() => {
    // The keys leave with the sheet, which is taller while they are up.
    Keyboard.dismiss();
    translateY.value = withTiming(SHEET_HEIGHT, {
      duration: 220,
      easing: Easing.in(Easing.cubic),
    }, (finished) => {
      if (finished) runOnJS(finishClose)();
    });
    backdropOpacity.value = withTiming(0, { duration: 180 });
  }, [translateY, backdropOpacity, finishClose, SHEET_HEIGHT]);

  const askToLeave = useCallback(() => Alert.alert(t("comments.discardTitle"), t("comments.discardBody"), [
    { text: t("comments.closeAnyway"), onPress: closeSheet },
    { text: t("comments.keepWriting"), style: "cancel" },
  ]), [closeSheet, t]);

  /**
   * Nothing closes this sheet out from under someone mid-sentence.
   *
   * The backdrop, the swipe down and the Android back button all come through
   * here, and while there is unsent text they raise a confirmation instead of
   * closing. The text itself is safe either way — it is in the draft store
   * before this runs (libs/comment-draft-cache) — but an unexpected dismiss
   * still reads as "it deleted what I wrote".
   */
  const requestClose = useCallback(() => {
    if (!hasUnsent) {
      closeSheet();
      return;
    }
    // Let the keyboard go first, or the confirmation lands under it.
    Keyboard.dismiss();
    askToLeave();
  }, [hasUnsent, closeSheet, askToLeave]);

  const menuBack = useMenuBack(requestClose);
  useBackPress(menuBack.onRequestClose, !!(inline && visible));

  /** A swipe past the threshold: either it closes, or it springs back and asks. */
  const handleSwipeEnd = useCallback(() => {
    if (!hasUnsent) {
      closeSheet();
      return;
    }
    translateY.value = withTiming(0, { duration: 200, easing: Easing.out(Easing.cubic) });
    Keyboard.dismiss();
    askToLeave();
  }, [hasUnsent, closeSheet, translateY, askToLeave]);

  const onDirtyChange = useCallback((dirty: boolean) => setHasUnsent(dirty), []);

  // No discard prompt here: the tap was the person's own, and an unsent reply
  // is already in the draft store, so it is back when they reopen the sheet.
  const stepAsideForProfile = useCallback(() => {
    Keyboard.dismiss();
    if (!inline) closeSheet();
  }, [inline, closeSheet]);

  // iPhone: a profile opened from in here was drawn under this sheet's native
  // Modal (or presented while it was still on screen), so the tap seemed to do
  // nothing and the screen stopped answering. The sheet slides away first and
  // the profile opens once the Modal is gone. The timer is not tied to this
  // sheet, so it still fires if the card holding the sheet goes away.
  const { showUserProfile } = useUserProfileSheet();
  const openProfileAfterClose = useCallback(
    (id: string, opts?: { initialHeightPct?: number; source?: string }) => {
      Keyboard.dismiss();
      closeSheet();
      setTimeout(() => showUserProfile(id, opts), IOS_PROFILE_AFTER_CLOSE_MS);
    },
    [closeSheet, showUserProfile],
  );

  // Comments own pull-to-refresh, so the full header and tabs handle closing.
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdropOpacity.value,
  }));

  if (!visible && isFullyClosed) return null;

  const content = (
      <GestureHandlerRootView style={{ flex: 1 }}>
        {visible && Platform.OS === "android" && <ProfileOpenWatcher onProfileOpen={stepAsideForProfile} />}
        {/* The page behind is blurred, fading in and out with the sheet. */}
        {!inline && <Animated.View
          style={[StyleSheet.absoluteFill, backdropStyle]}
        >
          {!split && <SheetBackdrop backdrop={backdrop} />}
          <Pressable style={{ flex: 1 }} onPress={requestClose} />
        </Animated.View>}

        <DraggableSheet
          offset={translateY}
          onPullClose={handleSwipeEnd}
          enabled={visible}
          dragArea="header"
          style={[
            glassStyles.sheet,
            expandForKeyboard
              ? { top: insets.top + topGestureGap(insets.top), paddingBottom: insets.bottom }
              : { height: SHEET_HEIGHT, paddingBottom: inline ? inlineInset : insets.bottom },
            rides && grown,
          ]}
        >
          {/* One surface top to bottom: the body is painted the same solid
              colour as the composer bar under it (CommentSection), so the
              list and the "type here" strip read as one drawer. The colour
              pass gives both the same fill in every theme (Light, Minimal and
              the canvas themes); Glass uses its page tone, as the bar does. */}
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, glassStyles.overlay, isMinimal && glassStyles.minimalOverlay, isMinimal && { backgroundColor: minimalPage(isLight) }, theme === 'scroller' && { backgroundColor: '#1C1C1E' }, theme === 'glass' && { backgroundColor: skin?.page || '#102d32', borderColor: 'rgba(220,255,255,.18)' }]}>
            <SheetFrost />
          </View>

          {/* The handle and the title row both start the swipe down — the 24dp
              handle alone was too thin a target. */}
            <Animated.View>
              <Animated.View style={{ height: inline ? 20 : 24, alignItems: "center", justifyContent: "center" }}>
                <View style={{ width: 36, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.2)" }} />
              </Animated.View>

              <CommentsSheetHead
                tab={activeTab}
                onTab={setActiveTab}
                count={count}
                sort={sort}
                onSortChange={pickSort}
                searchOpen={searchOpen}
                query={query}
                onQueryChange={setQuery}
                onToggleSearch={toggleSearch}
                onClose={inline ? requestClose : undefined}
              />
            </Animated.View>

          {activeTab === "comments" && visible && !bodyMounted && <LateRows box={!commentsDisabled && !forKids && !start} placeholder={placeholder} />}
          {activeTab === "comments" && bodyMounted && (
            <MenuViewport backRef={menuBack.backRef}>
              <CommentSection
                tokenId={tokenId}
                onClose={requestClose}
                highlightCommentId={highlightCommentId}
                start={start}
                sort={sort}
                query={searchOpen ? query : ""}
                contentType={contentType}
                commentsDisabled={commentsDisabled}
                replyPolicy={replyPolicy}
                forKids={forKids}
                postCreator={postCreator}
                onDirtyChange={onDirtyChange}
                keyboardHandled={inline}
                keys={rides ? keys : undefined}
                placeholder={placeholder}
              />
            </MenuViewport>
          )}

          {activeTab === "quotes" && (
            <MenuViewport backRef={menuBack.backRef}>
              <QuoteTab tokenId={tokenId} nested={inline} />
            </MenuViewport>
          )}

          {activeTab === "reposts" && (
            <RepostTab tokenId={tokenId} />
          )}
          {inline && <InlineKeys keys={inlineKeys} under={inlineUnder} place={inlinePlace} />}
          {rides && <Animated.View pointerEvents="none" style={[glassStyles.keysRoom, keysRoom]} />}
        </DraggableSheet>
      </GestureHandlerRootView>
  );

  if (inline) {
    return <Animated.View style={[glassStyles.inline, { height: SHEET_HEIGHT }, grown]}>
      <ListContextResetter>{content}</ListContextResetter>
    </Animated.View>;
  }
  // navigationBarTranslucent: without it the Modal's window first opened short
  // of the navigation bar, painted that bar light grey and then grew to the
  // full screen, so for two frames on Android the sheet showed a bar's height
  // higher with a white strip under it, then dropped back before sliding up.
  return (
    <Modal visible={visible || (Platform.OS === "android" && !isFullyClosed)} transparent animationType="none" statusBarTranslucent navigationBarTranslucent onRequestClose={menuBack.onRequestClose}>
      <ScreenSpaceWindowContext.Provider value>
        {Platform.OS === "ios"
          ? <ProfileOpenOverride showUserProfile={openProfileAfterClose}>{content}</ProfileOpenOverride>
          : content}
      </ScreenSpaceWindowContext.Provider>
    </Modal>
  );
};

const glassStyles = StyleSheet.create({
  sheet: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    overflow: "hidden",
  },
  inline: { position: "absolute", left: 0, right: 0, bottom: 0, overflow: "hidden" },
  keysRoom: { flexShrink: 0 },
  keysEdge: { height: 1, marginTop: -1 },
  overlay: {
    // The composer bar's colour (CommentSection), so the two never differ.
    backgroundColor: "#0C0C0E",
    borderTopWidth: 1,
    borderColor: SHEET_GLASS_BORDER,
  },
  // Minimal: body in the page colour, a single hairline along the top edge.
  minimalOverlay: {
    borderTopWidth: 1,
    borderColor: MINIMAL_HAIRLINE,
  },
});

export const CommentBottomSheet = memo(CommentBottomSheetComponent);
export default CommentBottomSheet;
