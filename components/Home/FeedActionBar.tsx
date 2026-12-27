import { usePerfProbe, perfPropsEqual } from "../../libs/perfTrace";
import { FEED_ICON_SIZE, FEED_BOOKMARK_STYLE } from './feed-icon-size';
import { useTranslation as _useCopy } from 'react-i18next';
import React, { memo, useCallback, useEffect, useMemo, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Animated, I18nManager, View, Pressable, Text } from "react-native";
import { Pressable as NativeTapPressable } from "react-native-gesture-handler";
import { feedTooFastToTap } from "../../libs/scrollActivity";
import Icon from "../ui/Icon";
import { HeartIcon } from "../ui/HeartIcon";
import { formatCompactNumber } from "../../libs/numbers.util";
import ReactionPicker from "./ReactionPicker";
import {
  heartTapReaction,
  reactionMeta,
  resolveLeadReaction,
  resolveThumbReaction,
  resolveThumbCount,
  type PostReaction,
  type ReactionCounts,
} from "../../libs/reactions";
import { ReactionEmoji } from "./ReactionEmoji";
import { ThumbNod } from "./ThumbNod";
import { haptic } from "../../libs/haptics";
import { maybeShowReactionTip } from "../../libs/reaction-tip";
import { useAppPrefs } from "../../hooks/useAppPrefs";
import { subscribePostTipped } from "../../libs/tip-events";
import { TipGemIcon } from "./TipGemIcon";
import { TipTopGifts } from "./TipTopGifts";
import { measureGem, openPostGem, usePostGift } from "../../libs/post-gifts";
import { CommentedIcon } from "./CommentedIcon";
import { useViewerCommentedPost } from "../../hooks/useViewerCommentedPost";
import { DistributeIcon } from "../ui/DistributeIcon";
import { getActiveTheme } from "../../theme/colors";
import { useMetaGrey } from "../../theme/metaGrey";
import { useAppTheme } from "../../context/ThemeContext";
import { getThemeSkin, MONO_TEXT } from "../../theme/skins";
import { useViewerTippedPost } from "../../hooks/useViewerTippedPost";
import { usePostTopGifts } from "../../hooks/usePostTopGifts";
import { useCellState } from "../../hooks/useCellState";

import { formatCount as formatShortCount } from '../../libs/format-count';
const ICON_ACTIVE = "#F9FBFF";
const COUNT_COLOR = "#8B8D90";

interface FeedActionBarProps {
  liked: boolean;
  disliked: boolean;
  saved: boolean;
  reposted: boolean;
  likeCount: number;
  dislikeCount?: number;
  commentCount: number;
  repostCount: number;
  /**
   * Reposts + link copies. A copy of the post URL is a share too, so the
   * button carries both; falls back to the repost count when a surface has
   * not loaded copy data.
   */
  shareCount?: number;
  tipCount: number;
  /** Tap on the thumb: casts what it wears, or takes back what you hold (👎 included). */
  onLike: () => void;
  onComment: () => void;
  /** Touch-down on the comment button — a head start on the thread's reads. */
  onCommentPressIn?: () => void;
  /** Opens the Share sheet (repost / quote / copy-link / send-in-DM / share-as-image). */
  onShare: () => void;
  onTip?: () => void;
  /** The post's token id — lets the tip gem react when this viewer tips it. */
  tokenId?: number | string | null;
  /** Viewer wallet, to light the gem for a tip made before this load. */
  viewerAddress?: string | null;
  onSave: () => void;
  onInfo: () => void;
  /** Which of the ten reactions the viewer holds. `liked`/`disliked` are its polarity. */
  myReaction?: PostReaction | null;
  /** Per-reaction totals — the most-used one leads on the card, and the tray shows each. */
  reactionCounts?: ReactionCounts | null;
  /**
   * Cast a specific reaction — including 👎, which lives in the tray behind the
   * thumbs-up now that there is no thumbs-down button. Omit for a plain like
   * button with no tray.
   */
  onReact?: (reaction: PostReaction) => void;
  /**
   * Opens the who-reacted-what breakdown from the ⓘ at the end of the tray.
   * Pass only on the viewer's own posts — that list is the author's, and the
   * API returns an empty one to anybody else.
   */
  onShowReactionInfo?: () => void;
  /**
   * The card is on screen. The viewer's own reaction plays as an animated
   * emoji; on a retained card off screen it kept decoding frames and asking
   * for redraws the whole time, which browsers never do for unseen images.
   */
  isVisible?: boolean;
}

const BOUNCE_CONFIG = { damping: 12, stiffness: 300 };

// The tap bounce rides the whole button, icon and count together, the way
// web's ActionBar scales its button. Animated makes whatever it wraps a real
// native view, so a separate Animated.View around the icon was one more view
// per button, seven per card.
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
// Headroom above and below each button, taken back with a negative margin so
// the row keeps its height. Without it the button's own bounds stopped at the
// icon's edge and Android cut the bottom off an emoji drawn any larger.
const GLYPH_ROOM = 6;
const BUTTON_ROW = {
  flexDirection: "row",
  alignItems: "center",
  gap: 4,
  paddingVertical: GLYPH_ROOM,
  marginVertical: -GLYPH_ROOM,
} as const;

interface AnimatedActionButtonProps {
  onPress: () => void;
  onPressIn?: () => void;
  onLongPress?: () => void;
  iconName: React.ComponentProps<typeof Icon>["name"];
  iconNameActive?: React.ComponentProps<typeof Icon>["name"];
  active?: boolean;
  activeColor?: string;
  activeFill?: string;
  activeStrokeWidth?: number;
  inactiveColor?: string;
  iconSize?: number;
  count?: number;
  countColor?: string;
  formatCount?: boolean;
  /** Renders in place of the icon — the reaction whose emoji to show. */
  glyph?: PostReaction;
  /** The glyph is the viewer's own reaction, so it plays its animation. */
  glyphAnimated?: boolean;
  /** Its card is on screen; off screen the animation holds its frame. */
  glyphPlaying?: boolean;
  /** Renders in place of the icon — a custom, self-animating one. */
  iconNode?: React.ReactNode;
  /** Sits after the count: the gifts a post was given. */
  trailing?: React.ReactNode;
  /** The icon is your own 👍 / 👎: it nods once every 5 seconds. */
  nod?: "up" | "down";
  accessibilityLabel?: string;
  /**
   * Answer a tap the moment the feed has slowed to a stop. A plain Pressable
   * loses every tap until the list reports its glide fully over, which on
   * Android is long after it looks still. A tap while the feed is still
   * moving fast only stops it, as everywhere else in the feed.
   */
  tapWhileScrolling?: boolean;
  /** The button itself, for measuring where it is. */
  buttonRef?: React.RefObject<View | null>;
}

// Memoised: the bar re-renders each time its card scrolls on or off screen
// (isVisible), and only the like button reads that. Every other prop the bar
// hands a button is a primitive or a stable callback / memoised node.
const MINE_COUNT = { fontWeight: "700" as const };
const claimTouch = () => true;

const AnimatedActionButton = memo(function AnimatedActionButton({ onPress, onPressIn, onLongPress, iconName, iconNameActive, active, activeColor, activeFill, activeStrokeWidth, inactiveColor, iconSize = 20, count, countColor, formatCount, glyph, glyphAnimated, glyphPlaying = true, iconNode, trailing, nod, accessibilityLabel, tapWhileScrolling, buttonRef }: AnimatedActionButtonProps) {
  // The skin and the theme colour passes are read while rendering, so a
  // memoised button has to hear a theme switch itself.
  useAppTheme();
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => () => scale.stopAnimation(), [scale]);
  // Seven buttons per retained card only animate when tapped. Native-driver
  // transforms avoid registering idle icons in every Reanimated props commit.
  const buttonStyle = useMemo(() => [BUTTON_ROW, { transform: [{ scale }] }], [scale]);

  const handlePress = useCallback(() => {
    scale.stopAnimation();
    Animated.sequence([
      Animated.timing(scale, {
        toValue: 1.3,
        duration: 100,
        useNativeDriver: true,
        isInteraction: false,
      }),
      Animated.spring(scale, {
        ...BOUNCE_CONFIG,
        toValue: 1,
        useNativeDriver: true,
        isInteraction: false,
      }),
    ]).start();
    haptic.tap();
    onPress();
  }, [onPress, scale]);

  // Read at touch-down: by the time the finger lifts, the tap has already
  // stopped the feed.
  const stopTap = useRef(false);
  const handleNativePressIn = useCallback(() => {
    stopTap.current = feedTooFastToTap();
    onPressIn?.();
  }, [onPressIn]);
  const handleNativePress = useCallback(() => {
    if (stopTap.current) {
      stopTap.current = false;
      return;
    }
    handlePress();
  }, [handlePress]);

  const resolvedIcon = active && iconNameActive ? iconNameActive : iconName;
  const baseColor = inactiveColor || ICON_ACTIVE;
  const resolvedColor = active ? (activeColor || ICON_ACTIVE) : baseColor;
  const resolvedFill = active && activeFill ? activeFill : undefined;
  // Lucide's own stroke, as on web. It is also what lets Android draw the icon
  // as a font glyph instead of a software-rendered SVG.
  const resolvedStrokeWidth = active && activeStrokeWidth ? activeStrokeWidth : 2;
  // War reads counts as monospace readouts (web war-theme.css).
  const mono = getThemeSkin(getActiveTheme())?.mono ? MONO_TEXT : null;

  const glyphEmoji = glyph ? (
    <ReactionEmoji
      reaction={glyph}
      animate={glyphAnimated}
      playing={glyphPlaying}
      size={iconSize + 1.76}
      // Wider than the slot (Samsung's emoji draw wider than the font
      // size) and with no lineHeight: Android puts the extra line height
      // above the glyph, which pushed the face down past the bottom edge.
      textStyle={{ fontSize: iconSize - 1.76, width: iconSize + 12, textAlign: "center", textAlignVertical: "center", includeFontPadding: false }}
    />
  ) : null;

  const content = (
    <>
      {iconNode ? iconNode : glyph ? (
        // A fixed box, as on web: the emoji is taller than the icon it
        // replaces, and a row that grew when the lead reaction changed moved
        // every post below it.
        <View style={{ width: iconSize, height: iconSize + GLYPH_ROOM * 2, marginVertical: -GLYPH_ROOM, alignItems: "center", justifyContent: "center" }}>
          {/* Your own emoji shows bare (no ring): the
              bold, coloured count beside it marks it as yours. */}
          {glyphEmoji}
        </View>
      ) : nod ? (
        <ThumbNod down={nod === "down"} playing={glyphPlaying}>
          <Icon name={resolvedIcon} size={iconSize} color={resolvedColor} strokeWidth={resolvedStrokeWidth} fill={resolvedFill} />
        </ThumbNod>
      ) : resolvedIcon === "Heart" ? (
        <View style={{ transform: [{ scale: 0.92 }] }}>
          <Icon name={resolvedIcon} size={iconSize} color={resolvedColor} strokeWidth={resolvedStrokeWidth} fill={resolvedFill} />
        </View>
      ) : (
        <Icon name={resolvedIcon} size={iconSize} color={resolvedColor} strokeWidth={resolvedStrokeWidth} fill={resolvedFill} />
      )}
      {count !== undefined && (
        <Text style={[{ fontSize: 12, color: countColor || COUNT_COLOR }, glyph && active ? MINE_COUNT : null, mono]}>
          {/* Always short (1.2K), whatever formatCount says. */}
          {formatCompactNumber(count)}
        </Text>
      )}
      {trailing}
    </>
  );

  const label =
    accessibilityLabel !== undefined && count !== undefined
      ? `${accessibilityLabel}, ${formatShortCount(count)}`
      : accessibilityLabel;
  const hitSlop = { top: 13 - GLYPH_ROOM, bottom: 13 - GLYPH_ROOM, left: 6, right: 6 };

  if (tapWhileScrolling) {
    return (
      // The native button does not take the touch away from React Native's own
      // presses, so on iPhone the card behind it also got the tap and opened
      // the post in Shorts. This view claims it, over the same tap area.
      <View onStartShouldSetResponder={claimTouch} hitSlop={hitSlop}>
      <NativeTapPressable
        onPress={handleNativePress}
        onPressIn={handleNativePressIn}
        onLongPress={onLongPress ? () => { haptic.press(); onLongPress(); } : undefined}
        delayLongPress={400}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={active === undefined ? undefined : { selected: active }}
        hitSlop={hitSlop}
      >
        <Animated.View style={buttonStyle}>{content}</Animated.View>
      </NativeTapPressable>
      </View>
    );
  }

  return (
    <AnimatedPressable
      ref={buttonRef as React.Ref<React.ComponentRef<typeof AnimatedPressable>>}
      onPress={handlePress}
      onPressIn={onPressIn}
      onLongPress={onLongPress ? () => { haptic.press(); onLongPress(); } : undefined}
      // Matches the web tray's 400ms hold so the gesture feels the same on both.
      delayLongPress={400}
      accessibilityRole="button"
      // The count is folded into the label rather than left as a sibling Text:
      // once a Pressable carries an accessibilityLabel its children stop being
      // announced, so "Comments" alone would lose the number entirely.
      accessibilityLabel={label}
      // `active` means reacted / reposted / saved depending on the
      // button; all three are on-off states the UI only signals with colour.
      accessibilityState={active === undefined ? undefined : { selected: active }}
      // Vertical slop takes the 18pt icon to a 44pt tap height (HIG minimum)
      // without changing layout. Horizontal stays at 6: the row is
      // justify-between with ~16pt gaps, so wider horizontal slop would make
      // neighbouring buttons' tap areas overlap and steal each other's taps.
      hitSlop={hitSlop}
      style={buttonStyle}
    >
      {content}
    </AnimatedPressable>
  );
});

const FeedActionBarComponent: React.FC<FeedActionBarProps> = ({
  liked,
  disliked,
  saved,
  reposted,
  likeCount,
  dislikeCount,
  commentCount,
  repostCount,
  shareCount,
  tipCount,
  onLike,
  onComment,
  onCommentPressIn,
  onShare,
  onTip,
  tokenId,
  viewerAddress,
  onSave,
  onInfo,
  myReaction = null,
  reactionCounts = null,
  onReact,
  onShowReactionInfo,
  isVisible = true,
}) => {
  usePerfProbe("CardActions");
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  // Idle icons and counts wear the view counter's grey; an engaged button
  // (tipped, reposted, liked, saved) keeps its full ink.
  const grey = useMetaGrey();
  // Left-handed mode mirrors the whole row so the thumb lands on the left.
  const { leftHanded, shareIconStyle, postHeart } = useAppPrefs();
  // One tray, behind the thumbs-up: every positive face, a divider, then 👎.
  // Closed again whenever the bar is handed another post, so a pick can never
  // go to the wrong one.
  const [trayOpen, setTrayOpen] = useCellState(false, [tokenId]);

  // The tray needs a handler to route to; without one this is a plain like.
  const reactionsEnabled = !!onReact;
  const heartTap = heartTapReaction(postHeart && reactionsEnabled, myReaction, liked, disliked);

  const viewerTipped = useViewerTippedPost(tokenId, viewerAddress);
  // Lit like a liked thumb once this viewer has commented here.
  const [viewerCommented, commentBurst] = useViewerCommentedPost(tokenId, viewerAddress);
  // Bumps each time this viewer tips this post, replaying the gem's swirl.
  // Per post: a tip on one post must not leave the gem lit on the next.
  const [tipBurst, setTipBurst] = useCellState(0, [tokenId]);
  useEffect(() => {
    if (tokenId == null) return;
    const id = String(tokenId);
    return subscribePostTipped((tipped) => { if (tipped === id) setTipBurst((n) => n + 1); });
  }, [tokenId, setTipBurst]);

  const handleSelect = useCallback((reaction: PostReaction) => {
    setTrayOpen(false);
    onReact?.(reaction);
  }, [onReact, setTrayOpen]);

  // Stable handlers and icon nodes: the picker and the buttons are memoised,
  // and an inline one would re-render all of them with every bar render.
  // The nodes are rebuilt on a theme switch, since the theme's colour and
  // shape passes run when an element is created.
  const themeValue = useAppTheme();
  const closeTray = useCallback(() => setTrayOpen(false), [setTrayOpen]);
  const openTray = useCallback(() => setTrayOpen(true), [setTrayOpen]);
  const handleShowInfo = useMemo(
    () =>
      onShowReactionInfo
        ? () => {
            setTrayOpen(false);
            onShowReactionInfo();
          }
        : undefined,
    [onShowReactionInfo, setTrayOpen],
  );
  const handleLikePress = useCallback(() => {
    if (trayOpen) { setTrayOpen(false); return; }
    // A first plain like is when the viewer has found the button but
    // not the tray behind it — point them at it, once.
    if (!liked && !disliked && reactionsEnabled) void maybeShowReactionTip(viewerAddress);
    if (heartTap && onReact) onReact(heartTap);
    else onLike();
  }, [heartTap, onReact, trayOpen, setTrayOpen, liked, disliked, reactionsEnabled, viewerAddress, onLike]);
  const tipIconLit = viewerTipped || tipBurst > 0;
  // The gift they sent sits in the diamond's place, and the next one lands there.
  const postGift = usePostGift(tokenId);
  const tipButton = useRef<View | null>(null);
  const { isLight } = useAppTheme();
  const canTip = !!onTip;
  useEffect(() => {
    if (tokenId == null || !canTip) return;
    // The icon leads the button, so its box is read off the button's: no extra view on every card.
    const icon = FEED_ICON_SIZE.tip;
    return openPostGem(String(tokenId), {
      light: isLight,
      measure: measureGem(() => tipButton.current, (box) => ({
        x: I18nManager.isRTL ? box.x + box.width - icon : box.x,
        y: box.y + (box.height - icon) / 2,
        width: icon,
        height: icon,
      })),
    });
  }, [tokenId, canTip, isLight]);
  const tipIconNode = useMemo(
    () => (tipIconLit || postGift ? <TipGemIcon tipped counted gift={postGift} burstKey={tipBurst} size={FEED_ICON_SIZE.tip} color={ICON_ACTIVE} /> : undefined),
    [tipIconLit, tipBurst, postGift, grey, themeValue],
  );
  // The biggest gifts this post was given, for everyone. Their own already sits in the diamond's place.
  const topGifts = usePostTopGifts(canTip ? tokenId : null, tipCount > 0);
  const topGiftsNode = useMemo(() => {
    const shown = topGifts.filter((key) => key !== postGift);
    return shown.length ? <TipTopGifts gifts={shown} /> : undefined;
  }, [topGifts, postGift]);
  const commentIconNode = useMemo(
    () => (viewerCommented && tokenId != null ? <CommentedIcon size={FEED_ICON_SIZE.comment} color={ICON_ACTIVE} playKey={commentBurst} postId={String(tokenId)} /> : undefined),
    [viewerCommented, commentBurst, tokenId, themeValue],
  );
  const shareIconNode = useMemo(
    () => (shareIconStyle === "distribute" ? <DistributeIcon size={FEED_ICON_SIZE.share} color={reposted ? ICON_ACTIVE : grey} strokeWidth={reposted ? 2.6 : 2} /> : undefined),
    [shareIconStyle, reposted, grey, themeValue],
  );
  const bookmarkIconNode = useMemo(
    () => (
      <View style={FEED_BOOKMARK_STYLE}>
        <Icon name="Bookmark" size={FEED_ICON_SIZE.bookmark} color={saved ? "#D4D4D8" : grey} fill={saved ? "#D4D4D8" : undefined} />
      </View>
    ),
    [saved, grey, themeValue],
  );

  /**
   * The one glyph the thumb wears — the viewer's own reaction (a 👎 too, since
   * this is the only thumb left to show it), else the post's most-used
   * positive one, else undefined for the plain thumbs-up icon. It is also what
   * a tap casts or takes back, so the two can never disagree.
   */
  const leadReaction = resolveLeadReaction(reactionCounts, myReaction);
  const resolvedThumb = heartTap ?? resolveThumbReaction(reactionCounts, myReaction);
  // A 👍 or 👎 stays the plain thumb icon (turned down for a 👎), filled and
  // nodding once every 5 seconds when it is your own; any other reaction in
  // the lead shows as its emoji, moving when it is yours.
  const thumbDown = resolvedThumb === "dislike";
  const thumbGlyph = resolvedThumb && !thumbDown && !heartTap ? resolvedThumb : undefined;
  // A liked heart is red on every theme (white or black read as "not liked").
  const activeInk = heartTap ? "#FF2D55" : ICON_ACTIVE;
  const thumbMine = thumbDown ? disliked || myReaction === "dislike" : liked;
  const thumbCount = resolveThumbCount(likeCount, dislikeCount ?? reactionCounts?.dislike ?? 0, resolvedThumb ?? undefined);

  // Single row, every button a direct child spread edge-to-edge (matches the
  // web ActionBar). Order left → right: tip · share · comment · like ·
  // bookmark · info. There is no thumbs-down: 👎 is the last pick in the
  // tray behind the like.
  return (
    <View
      className={`${leftHanded ? "flex-row-reverse" : "flex-row"} items-center justify-between pt-2`}>
      {onTip ? (
        <AnimatedActionButton
          buttonRef={tipButton}
          onPress={onTip}
          accessibilityLabel={t("comments.tip")}
          iconName="Gem"
          iconSize={FEED_ICON_SIZE.tip}
          iconNode={tipIconNode}
          trailing={topGiftsNode}
          inactiveColor={grey}
          countColor={grey}
          count={tipCount}
          formatCount
        />
      ) : null}
      {/* Share — carries reposts + link copies; bolder once reposted. */}
      <AnimatedActionButton
        onPress={onShare}
        accessibilityLabel={t("feedCard.shareAndRepost")}
        iconName="Share2"
        iconNode={shareIconNode}
        active={reposted}
        activeColor={ICON_ACTIVE}
        activeStrokeWidth={2.6}
        iconSize={FEED_ICON_SIZE.share}
        count={shareCount ?? repostCount}
        inactiveColor={grey}
        countColor={reposted ? ICON_ACTIVE : grey}
        formatCount
      />
      <AnimatedActionButton
        onPress={onComment}
        onPressIn={onCommentPressIn}
        accessibilityLabel={t("postInfo.comments")}
        iconName="MessageSquare"
          iconSize={FEED_ICON_SIZE.comment}
        iconNode={commentIconNode}
        active={viewerCommented}
        inactiveColor={grey}
        countColor={grey}
        count={commentCount}
        formatCount
      />
      {/* Reactions — tap to like/unlike, hold for the tray of every reaction
          (👎 included). The wrapper is the tray's positioning context, and
          stays a single flex item so the row's edge-to-edge spacing is
          unchanged. */}
      <View style={{ position: "relative" }}>
        <ReactionPicker
          open={trayOpen && reactionsEnabled}
          current={myReaction}
          counts={reactionCounts}
          onSelect={handleSelect}
          onClose={closeTray}
          align={leftHanded ? "left" : "right"}
          onShowInfo={handleShowInfo}
        />
        <AnimatedActionButton
          onPress={handleLikePress}
          onLongPress={reactionsEnabled ? openTray : undefined}
          tapWhileScrolling
          iconName={heartTap ? "Heart" : thumbDown ? "ThumbsDown" : "ThumbsUp"}
          iconNode={heartTap ? (
            // The fill loses the outline's 1.7 units of height (18.3 / 16.6).
            <View style={thumbMine ? { transform: [{ scale: 1.1 }] } : undefined}>
              <HeartIcon liked={thumbMine} size={FEED_ICON_SIZE.like} color={grey} />
            </View>
          ) : undefined}
          iconSize={FEED_ICON_SIZE.like}
          glyph={thumbGlyph}
          glyphAnimated={!!thumbGlyph && thumbGlyph === myReaction}
          glyphPlaying={isVisible}
          nod={thumbMine && !heartTap ? (thumbDown ? "down" : "up") : undefined}
          active={thumbGlyph ? thumbGlyph === myReaction : thumbMine}
          activeColor={activeInk}
          activeFill={activeInk}
          inactiveColor={grey}
          countColor={thumbGlyph && thumbGlyph === myReaction ? ICON_ACTIVE : grey}
          count={thumbCount}
          formatCount
          accessibilityLabel={
            myReaction
              ? _copy("copy.a3156ed263d2", { defaultValue: "{{value1}}: hold to change your reaction", value1: reactionMeta(myReaction).label })
              : _copy("copy.12b91b0ac5dd", { defaultValue: "{{value1}}: hold to react", value1: reactionMeta(heartTap ?? leadReaction ?? "like").label })
          }
        />
      </View>
      <AnimatedActionButton
        onPress={onSave}
        accessibilityLabel={t("feedCard.saveToLibrary")}
        iconName="Bookmark"
          iconSize={FEED_ICON_SIZE.bookmark}
        iconNode={bookmarkIconNode}
        active={saved}
        activeColor="#D4D4D8"
        activeFill="#D4D4D8"
      />
      <AnimatedActionButton
        onPress={onInfo}
        accessibilityLabel={t("feedCard.postDetails")}
        iconName="Info"
        iconSize={FEED_ICON_SIZE.info}
        inactiveColor={grey}
      />
    </View>
  );
};

const FeedActionBar = memo(FeedActionBarComponent, perfPropsEqual("CardActions"));
export default FeedActionBar;
