import { publicReplyUrl } from "../../config/links";
import { outsideImage } from "../../libs/outside-image";
import { commentTextImageUrls } from "../../libs/comment-image-links";
import { commentTime } from "../../libs/video-comment-time";
import { usePostStage } from "../../libs/postStage";
import { RIFT_TIP_PURCHASES_AVAILABLE } from "../../hooks/useRiftTipCredits";
import { TOKEN_SPENDING_ENABLED, usePurchaseOfferVisible } from "../../config/storefront";
import { COMMENT_ICON_SIZE } from '../Home/feed-icon-size';
import { useReplyDelivery } from '../../libs/reply-delivery';
import BadgeArtwork from "../common/BadgeArtwork";
import { PremiumMark } from "../Premium/PremiumMark";
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { View, Text, Pressable, ActivityIndicator, type AccessibilityActionEvent } from "react-native";
import { shareWithRef } from "../../libs/shareRef";
import SmartImage from "../common/SmartImage";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSequence,
  withTiming,
  withDelay,
  withSpring,
} from "react-native-reanimated";
import Icon from "../ui/Icon";
import TranslateButton, { type TranslateToggle } from "../ui/TranslateButton";
import { useTranslation } from "../../hooks/useTranslation";
import { useTranslation as useCopy } from "react-i18next";
import { formatCommentTime } from "../../libs/comment-time";
import Avatar from "../common/Avatar";
import NewMemberChip from "../common/NewMemberChip";
import VoiceNotePlayer from "./VoiceNotePlayer";
import { useSocialAvatar } from "../../hooks/useSocialAvatar";
import { getAvatarUrl, buildCdnPath, getBadgeUrlFor, getBadgeHoverOpticalStyle as getBadgeOpticalStyle } from "../../libs/misc";
import { openBadgeShowcase, tierForBadgeImage } from "../../libs/badgeShowcase";
import { formatCompactNumber } from "../../libs/numbers.util";
import { isAssistantAddress } from "../../libs/assistant";
import { checkImpersonation } from "../../libs/impersonation";
import type { PostCreator } from "../../libs/impersonation";

const resolveMediaUrl = (path: string): string => {
  if (path.startsWith('file://') || path.startsWith('/') || path.startsWith('http://') || path.startsWith('https://')) {
    return path;
  }
  return buildCdnPath(path) ?? path;
};
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { useAppTheme } from "../../context/ThemeContext";
import { useMetaGrey } from "../../theme/metaGrey";

// Minimal theme: badge chips keep their outline but lose the fill, and media
// and voice tiles sit straight on the black with no well behind them.
const MINIMAL_UNFILLED = { backgroundColor: "transparent" } as const;
const MINIMAL_VOICE_TILE = { backgroundColor: "transparent", paddingHorizontal: 0 } as const;
import { useUser } from "../../context/AuthContext";
import { LikeCommentResult, DislikeCommentResult, ReactCommentResult } from "../../services/nft.service";
import type { Comment } from "../../services/nft.service";
import FullScreenVideoPlayer from "../common/FullScreenVideoPlayer";
import ImageViewerModal from "../common/ImageViewerModal";
import ReactionPicker from "../Home/ReactionPicker";
import {
  applyReactionDelta,
  isPositiveReaction,
  reactionForTap,
  reconcileReactionCounts,
  resolveLeadReaction,
  resolveThumbReaction,
  resolveThumbCount,
  dislikesOutnumberLikes,
  heartTapReaction,
  type PostReaction,
  type ReactionCounts,
} from "../../libs/reactions";
import { useAppPrefs } from "../../hooks/useAppPrefs";
import { HeartIcon } from "../ui/HeartIcon";

/** The tray for a host that can only send a plain like or dislike. */
const PLAIN_PAIR: readonly PostReaction[] = ["like", "dislike"];
import { ReactionEmoji } from "../Home/ReactionEmoji";
import { ThumbNod } from "../Home/ThumbNod";
import { measureMessageRow } from "../Chat/measureMessageRow";
import type { CommentHoldExtra, CommentLayout } from "./CommentContextMenu";
import { WEBSITE_LINK } from "../../config";
import { DehubLinkCards, MAX_CARDS_PER_MESSAGE } from "../common/DehubLinkCard";
import LinkPreviewCard from "../common/LinkPreviewCard";
import { renderLinkEmojis } from "../common/LinkEmoji";
import { findDehubLinks, stripDehubLinkMatches } from "../../libs/dehub-links";
import { AssetRefCards, MAX_ASSET_CARDS_PER_MESSAGE } from "../common/AssetRefCard";
import { findAssetRefs, stripAssetRefs } from "../../libs/asset-refs";
import { expandEmojiTokens } from "../common/EmojiText";
import { TipGemIcon } from "../Home/TipGemIcon";
import { TipAmountChip } from "./TipWall";
import { subscribePostTipped, commentTipKey } from "../../libs/tip-events";

import { formatCount } from '../../libs/format-count';
import { getUserLanguage } from '../../services/translation.service';
import { baseLanguage } from '../../libs/read-languages';

/** A comment's language is known and is not the reader's: offer Translate under it. */
function isOtherLanguage(lang: string | null | undefined, readerLang: string): boolean {
  if (!lang || ['auto', 'und', 'unknown'].includes(lang)) return false;
  return baseLanguage(lang) !== baseLanguage(readerLang);
}
const ICON_MUTED = "#6F7174";
const ICON_ACTIVE = "#F9FBFF";
const COMMENT_BODY_TEXT = { fontSize: 16, color: "#C2C4C7", lineHeight: 22 } as const;

function CommentTimeLink({ tokenId, label, seconds }: { tokenId: string | number; label: string; seconds: number }) {
  const { video } = usePostStage(tokenId);
  if (!video || seconds >= video.duration) return <Text>{label}</Text>;
  return (
    <Text
      accessibilityRole="link"
      style={{ fontWeight: "700", textDecorationLine: "underline" }}
      onPress={(event) => { event.stopPropagation(); video.seek(seconds); }}
    >
      {label}
    </Text>
  );
}
const COMMENT_CLAMP_LINES = 8;

function formatTipTotal(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `${(n / 1e3).toFixed(1)}K`;
  return String(Math.round(n));
}

interface CommentItemProps {
  comment: Comment;
  isReply?: boolean;
  onReply?: (comment: Comment) => void;
  onTip?: (comment: Comment) => void;
  /** DHB already tipped to this comment, shown beside the gem when > 0. */
  tipTotal?: number;
  /** This viewer has tipped this comment before. */
  viewerTipped?: boolean;
  onLike?: (commentId: number) => Promise<LikeCommentResult | void>;
  onDislike?: (commentId: number) => Promise<DislikeCommentResult | void>;
  /**
   * Cast a specific one of the ten — what the hold-open trays route to.
   * Its presence is also what turns the trays on: a host that only knows
   * like/dislike keeps the plain pair, as it did before reactions.
   */
  onReact?: (commentId: number, reaction: PostReaction) => Promise<ReactCommentResult | void>;
  /** Own comment's like button opens who-liked instead of liking — the server
   *  refuses self-likes, and this is the author's only door to the list. */
  onShowLikers?: (commentId: number) => void;
  onUserPress?: (userId: string) => void;
  onEdit?: (comment: Comment) => void;
  /**
   * The long-press menu's other rows, for the row's screen-reader actions.
   * Each is passed only when the host's menu would offer it at all (a pin
   * needs the viewer's own post, a report a signed-in viewer); the per-comment
   * rules — own comment, top-level only — are applied here, as the menu does.
   */
  onPin?: (comment: Comment) => void;
  /** Hide/unhide on the viewer's own post. Also marks a hidden reply for them. */
  onHide?: (comment: Comment) => void;
  /** A moderator may delete anybody's comment. */
  canModerate?: boolean;
  onReport?: (comment: Comment) => void;
  onDelete?: (comment: Comment) => void;
  onLongPress?: (comment: Comment, layout: CommentLayout, extra: CommentHoldExtra) => void;
  tokenId?: number | string;
  contentType?: "video" | "feed";
  /** Plays the send landing (spring up + glow) when the row mounts. */
  landing?: boolean;
  /** Tighter rows, for the Shorts split sheet. */
  dense?: boolean;
  repliesExpanded?: boolean;
  onToggleReplies?: () => void;
  /** Replies in this thread that are hidden behind the toggle. */
  hiddenReplyCount?: number;
  loadingReplies?: boolean;
  /** The post creator, for the Creator / Not-the-creator chips. */
  postCreator?: PostCreator | null;
}

const CommentItemComponent: React.FC<CommentItemProps> = ({
  comment,
  isReply = false,
  onReply,
  onTip,
  tipTotal,
  viewerTipped,
  onLike,
  onDislike,
  onReact,
  onShowLikers,
  onUserPress,
  onEdit,
  onPin,
  onHide,
  canModerate,
  onReport,
  onDelete,
  onLongPress,
  tokenId,
  contentType = "video",
  landing = false,
  dense = false,
  repliesExpanded = false,
  onToggleReplies,
  hiddenReplyCount = 0,
  loadingReplies = false,
  postCreator,
}) => {
  const showPurchaseOffer = usePurchaseOfferVisible();
  const { t } = useCopy();
  const delivery = useReplyDelivery(tokenId, comment.id);
  const isPending = comment.id < 0 || delivery?.status === 'sending' || delivery?.status === 'failed';
  const { showUserProfile } = useUserProfileSheet();
  const { isMinimal, theme } = useAppTheme();
  const metaGrey = useMetaGrey();
  // The usual grey sinks into the Winter picture behind the row.
  const iconMuted = theme === "winter" ? metaGrey : ICON_MUTED;
  const currentUser = useUser();
  // Bumps each time this viewer tips this comment, replaying the gem swirl.
  const [tipBurst, setTipBurst] = useState(0);
  const [videoOpen, setVideoOpen] = useState(false);
  const [viewing, setViewing] = useState<string[] | null>(null);
  const [viewingAt, setViewingAt] = useState(0);
  useEffect(() => {
    const key = commentTipKey(comment.id);
    return subscribePostTipped((id) => { if (id === key) setTipBurst((n) => n + 1); });
  }, [comment.id]);
  const [liked, setLiked] = useState(!!comment.isLiked);
  const [likeCount, setLikeCount] = useState(comment.likeCount || 0);
  const [isLiking, setIsLiking] = useState(false);
  const [disliked, setDisliked] = useState(!!comment.isDisliked);
  const [dislikeCount, setDislikeCount] = useState(comment.dislikeCount || 0);
  const [isDisliking, setIsDisliking] = useState(false);
  // Which of the ten this viewer holds. Falls back to the polarity flags,
  // which is exactly what a plain like always was — a comment voted on before
  // reactions shipped, or served by an API that has not deployed them yet,
  // would otherwise draw the viewer's own like as no reaction at all.
  const [myReaction, setMyReaction] = useState<PostReaction | null>(
    comment.myReaction ?? (comment.isLiked ? "like" : comment.isDisliked ? "dislike" : null),
  );
  const [reactionCounts, setReactionCounts] = useState<ReactionCounts>(comment.reactionCounts ?? {});
  /**
   * Follow the comment when newer data for it arrives.
   *
   * These were seeded once, so the row kept whatever it first rendered: a Like
   * from the long-press menu never lit the thumb, a reload never corrected a
   * count, and the next tap on the thumb undid the like instead of casting it.
   * Skipped while this row's own vote is in flight, or the copy from before the
   * tap would overwrite it.
   */
  const voteBusyRef = useRef(false);
  voteBusyRef.current = isLiking || isDisliking;
  useEffect(() => {
    if (voteBusyRef.current) return;
    setLiked(!!comment.isLiked);
    setDisliked(!!comment.isDisliked);
    setLikeCount(comment.likeCount || 0);
    setDislikeCount(comment.dislikeCount || 0);
    setMyReaction(comment.myReaction ?? (comment.isLiked ? "like" : comment.isDisliked ? "dislike" : null));
    setReactionCounts(comment.reactionCounts ?? {});
  }, [comment.isLiked, comment.isDisliked, comment.likeCount, comment.dislikeCount, comment.myReaction, comment.reactionCounts]);
  // One tray, behind the thumbs-up: every reaction, 👎 last — see FeedActionBar.
  const [trayOpen, setTrayOpen] = useState(false);
  const containerRef = useRef<View>(null);

  const likeScale = useSharedValue(1);
  // Your own new comment springs up into its slot with its text softly
  // glowing. Rows already there never move.
  const landsNow = useRef(comment.id < 0 || landing).current;
  // Long comments open clamped with "see more" under them.
  // Unknown until the hidden copy is measured. A long comment stays clamped
  // from its first frame, so it never paints in full and then snaps shut,
  // which shook the thread and threw the scroll position on iPhone.
  const [textOverflows, setTextOverflows] = useState<boolean | null>(null);
  const [textExpanded, setTextExpanded] = useState(false);
  // iOS can keep drawing the body at a width it had before the sheet settled:
  // one line runs off the edge and the next is blank. Redraw on a new width.
  const [bodyWidth, setBodyWidth] = useState(0);
  const highlightOpacity = useSharedValue(landsNow ? 1 : 0);
  const landProgress = useSharedValue(landsNow ? 0 : 1);
  useEffect(() => {
    if (!landsNow) return;
    landProgress.value = withSpring(1, { damping: 16, stiffness: 180, mass: 0.9 });
    highlightOpacity.value = withDelay(700, withTiming(0, { duration: 1800 }));
  }, [landsNow, landProgress, highlightOpacity]);
  const landStyle = useAnimatedStyle(() => ({
    opacity: Math.min(1, landProgress.value * 1.6),
    transform: [
      { translateY: (1 - landProgress.value) * 28 },
      { scale: 0.97 + landProgress.value * 0.03 },
    ],
  }));

  const likeAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: likeScale.value }],
  }));

  // Alphas go through toFixed: near the end of the fade the value gets tiny
  // enough for JS to print it as "3e-9", Reanimated's colour parser rejects
  // that on the UI thread, and iOS aborts the app.
  // A just-sent comment glows on its text only and never paints the row box
  // (that box was cut off at the sheet's sides). A comment opened from a
  // notification shows nothing extra: the list lands on it, and that is enough.
  const highlightAnimStyle = useAnimatedStyle(() => ({
    textShadowColor: `rgba(194,196,199,${(Math.max(0, highlightOpacity.value) * 0.5).toFixed(3)})`,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 6 * highlightOpacity.value,
  }));
  // A just-sent comment's avatar and name glow with its text, so it is plain
  // which row is yours and that it went through.
  const nameGlowStyle = useAnimatedStyle(() => {
    const v = landsNow ? Math.max(0, highlightOpacity.value) : 0;
    return {
      textShadowColor: `rgba(220,222,226,${(v * 0.55).toFixed(3)})`,
      textShadowOffset: { width: 0, height: 0 },
      textShadowRadius: 8 * v,
    };
  });
  const avatarGlowStyle = useAnimatedStyle(() => {
    const v = landsNow ? Math.max(0, highlightOpacity.value) : 0;
    return { opacity: Number((v * 0.9).toFixed(3)), transform: [{ scale: 0.9 + v * 0.15 }] };
  });

  const user = comment.user;
  const displayName = user?.displayName || user?.username || t("settings.unknown");
  const avatarUrl = useSocialAvatar(user?.address || comment.address, getAvatarUrl(user?.avatarImageUrl || ""));
  const userId = user?.username || user?.address || comment.address || "";
  // The badge rides the comment's account row, same as a feed card reads it off
  // the minter's — balance and grandfathered lock together, and nothing at all
  // when the holder has opted out of showing it.
  const badgeImg = useMemo(
    () => (user?.hideBadgeAndBalance ? undefined : getBadgeUrlFor(user)),
    [user],
  );
  const badgeRef = useRef<View>(null);
  // Addresses compared case-insensitively, and only when both sides have one:
  // `undefined === undefined` made every comment without a populated author
  // row read as the viewer's own — and a signed-out viewer's own, at that.
  const authorAddress = (user?.address ?? comment.address)?.toLowerCase();
  const isOwnComment =
    (!!authorAddress &&
      [currentUser?.address, currentUser?.walletAddress].some(
        (mine) => !!mine && mine.toLowerCase() === authorAddress,
      )) ||
    (!!currentUser?.username && currentUser.username === user?.username);

  // The full tray needs the reaction handler; a host that only knows the
  // plain pair still gets a tray, of just 👍 and 👎.
  const reactionsEnabled = !!onReact;
  const trayEnabled = reactionsEnabled || !!onDislike;
  /** The crowd's pick, for the label — yours outranks it. */
  const leadReaction = isOwnComment ? null : resolveLeadReaction(reactionCounts, myReaction);
  /**
   * The glyph the thumbs-up wears — yours (a 👎 too, since there is no
   * thumbs-down to show it), else the thread's most-used. On your own comment
   * the crowd's pick is not drawn: that thumb is the door to the likers list.
   */
  const shownCounts = reconcileReactionCounts(likeCount, dislikeCount, reactionCounts);
  const thumbGlyph =
    (isOwnComment
      ? myReaction && !isPositiveReaction(myReaction)
        ? myReaction
        : dislikesOutnumberLikes(shownCounts) ? "dislike" : null
      : resolveThumbReaction(shownCounts, myReaction)) ?? undefined;
  const thumbCount = resolveThumbCount(likeCount, dislikeCount, thumbGlyph);
  /** Your own reaction is the one that moves. A 👍 or 👎 stays the plain
   * thumb icon (turned down for a 👎), filled and nodding when it is yours. */
  const thumbAnimated = !!thumbGlyph && thumbGlyph === myReaction;
  const thumbDown = thumbGlyph === "dislike";
  const thumbMine = thumbDown ? myReaction === "dislike" || disliked : liked;
  /** Same heart as a post's action bar: what a tap casts, or null for the thumb. */
  const { postHeart } = useAppPrefs();
  const heartTap = heartTapReaction(postHeart && reactionsEnabled, myReaction, liked, disliked);

  // Address is the identity; the name is only ever evidence. A commenter with
  // no address makes no claim either way.
  const { isCreator, isImpersonating } = useMemo(
    () =>
      checkImpersonation(
        {
          address: user?.address || comment.address,
          displayName: user?.displayName,
          username: user?.username,
        },
        postCreator,
      ),
    [user?.address, user?.displayName, user?.username, comment.address, postCreator],
  );

  const timeAgo = formatCommentTime(comment.createdAt, t);

  const translationTexts = useMemo(() => ({ content: comment.content || '' }), [comment.content]);
  const { isTranslated, translatedTexts, isLoading: translating, handleTranslate, handleShowOriginal, shouldShow: showTranslate, sourceLang: translationSourceLang, textLang: commentLang } =
    useTranslation(translationTexts, (comment as any).detectedLanguage, true, true);

  const displayContent = isTranslated ? (translatedTexts.content || comment.content) : comment.content;
  // Picture links in the words show as the picture, not as a link card.
  const textImages = useMemo(() => commentTextImageUrls(comment.content, comment.imageUrl), [comment.content, comment.imageUrl]);
  const [brokenTextImages, setBrokenTextImages] = useState<string[]>([]);
  const shownTextImages = textImages.filter((url) => !brokenTextImages.includes(url));

  // A reply pointing at another post, a shop item or a community gets the same
  // card the post got, and its URL comes out of the text.
  const dehubLinks = useMemo(
    () => findDehubLinks(displayContent).slice(0, MAX_CARDS_PER_MESSAGE),
    [displayContent],
  );
  const linkFreeContent = useMemo(
    () => (dehubLinks.length ? stripDehubLinkMatches(displayContent, dehubLinks) : displayContent || ""),
    [displayContent, dehubLinks],
  );

  // Contract addresses and tickers card up here too. Addresses come out of the
  // text; tickers stay, because they read as part of the sentence.
  const assetRefs = useMemo(
    () => findAssetRefs(linkFreeContent).slice(0, MAX_ASSET_CARDS_PER_MESSAGE),
    [linkFreeContent],
  );
  const assetFreeContent = useMemo(
    () => stripAssetRefs(linkFreeContent, assetRefs),
    [linkFreeContent, assetRefs],
  );

  const parsedContent = useMemo(() => {
    const content = assetFreeContent || "";
    const parts: { text: string; isMention: boolean; username?: string }[] = [];
    const regex = /@([\w.]+)/g;
    let lastIndex = 0;
    let match;

    while ((match = regex.exec(content)) !== null) {
      if (match.index > lastIndex) {
        parts.push({ text: content.slice(lastIndex, match.index), isMention: false });
      }
      parts.push({ text: match[0], isMention: true, username: match[1] });
      lastIndex = regex.lastIndex;
    }
    if (lastIndex < content.length) {
      parts.push({ text: content.slice(lastIndex), isMention: false });
    }
    return parts.length > 0 ? parts : [{ text: content, isMention: false }];
  }, [assetFreeContent]);

  const handleMentionPress = useCallback((username: string) => {
    showUserProfile(username);
  }, [showUserProfile]);

  const handleUserPress = useCallback(() => {
    if (userId) {
      if (onUserPress) {
        onUserPress(userId);
      } else {
        showUserProfile(userId);
      }
    }
  }, [userId, onUserPress, showUserProfile]);

  /**
   * Cast one of the ten on this comment.
   *
   * The single vote path for the row — the plain thumbs below only pick which
   * reaction a tap means. Holds the same three rules the server does:
   * re-casting what you hold removes it, the two counts move only when the
   * polarity changes, and the per-reaction split moves every time.
   */
  const handleReact = useCallback(async (reaction: PostReaction) => {
    if (isLiking || isDisliking) return;
    setTrayOpen(false);

    const nextPositive = isPositiveReaction(reaction);
    if (isOwnComment && nextPositive) {
      // Your own comment's thumb is the door to the likers list, and the
      // server refuses a self-like anyway. Removing a historical one is fine.
      if (onShowLikers) { onShowLikers(comment.id); return; }
      if (myReaction !== reaction) return;
    }

    const previous = myReaction;
    const next: PostReaction | null = previous === reaction ? null : reaction;
    const wasPositive = previous ? isPositiveReaction(previous) : null;
    const nowPositive = next ? isPositiveReaction(next) : null;

    const before = { liked, disliked, likeCount, dislikeCount, myReaction, reactionCounts };
    let likes = likeCount;
    let dislikes = dislikeCount;
    if (wasPositive !== nowPositive) {
      if (wasPositive === true) likes = Math.max(0, likes - 1);
      if (wasPositive === false) dislikes = Math.max(0, dislikes - 1);
      if (nowPositive === true) likes += 1;
      if (nowPositive === false) dislikes += 1;
    }

    setLiked(nowPositive === true);
    setDisliked(nowPositive === false);
    setMyReaction(next);
    setLikeCount(likes);
    setDislikeCount(dislikes);
    setReactionCounts((counts) => applyReactionDelta(counts, previous, next));

    // One thumb carries both polarities now, so it is the one that bounces.
    likeScale.value = withSequence(
      withTiming(1.3, { duration: 100 }),
      withSpring(1, { damping: 12, stiffness: 300 }),
    );

    const setBusy = nextPositive ? setIsLiking : setIsDisliking;
    setBusy(true);
    try {
      // A host that only knows the plain pair keeps working: those two
      // endpoints are wrappers on the same server-side state machine.
      const result = onReact
        ? await onReact(comment.id, reaction)
        : nextPositive
          ? await onLike?.(comment.id)
          : await onDislike?.(comment.id);
      if (result && "currentReaction" in result) {
        setLiked(result.liked);
        setDisliked(result.disliked);
        setMyReaction(result.currentReaction ?? null);
        setLikeCount(result.likes);
        setDislikeCount(result.dislikes);
        if (result.reactionCounts) setReactionCounts(result.reactionCounts);
      } else if (result && "liked" in result) {
        setLiked(result.liked);
        setLikeCount(result.likes);
      } else if (result && "disliked" in result) {
        setDisliked(result.disliked);
        setDislikeCount(result.dislikes);
      }
    } catch {
      setLiked(before.liked);
      setDisliked(before.disliked);
      setMyReaction(before.myReaction);
      setLikeCount(before.likeCount);
      setDislikeCount(before.dislikeCount);
      setReactionCounts(before.reactionCounts);
    } finally {
      setBusy(false);
    }
  }, [
    liked, disliked, likeCount, dislikeCount, myReaction, reactionCounts,
    isLiking, isDisliking, isOwnComment, comment.id, onReact, onLike, onDislike,
    onShowLikers, likeScale,
  ]);

  /** A plain tap casts whatever the thumb is wearing — see reactionForTap. */
  const handleLikePress = useCallback(
    () => handleReact(heartTap ?? reactionForTap(true, myReaction, reactionCounts)),
    [handleReact, heartTap, myReaction, reactionCounts],
  );
  const handleDislikePress = useCallback(
    () => handleReact(reactionForTap(false, myReaction)),
    [handleReact, myReaction],
  );

  const handleReplyPress = useCallback(() => {
    if (isPending) return;
    onReply?.(comment);
  }, [comment, onReply, isPending]);

  const handleLongPress = useCallback(() => {
    if (!onLongPress || isPending) return;
    measureMessageRow(containerRef, layout => {
      onLongPress(comment, layout, {
        liked,
        disliked,
        isOwnComment,
        isReply,
        // Translate lives in this menu, not on the row.
        translate: showTranslate
          ? { isTranslated, toggle: isTranslated ? handleShowOriginal : handleTranslate }
          : undefined,
        // The sheet's reaction row goes through this row's own path, so the
        // thumb and counts update in place, optimistic like a tap.
        myReaction,
        react: onReact || onLike ? (reaction) => { void handleReact(reaction); } : undefined,
      });
    });
  }, [onLongPress, comment, liked, disliked, isOwnComment, isReply, isPending, showTranslate, isTranslated, handleTranslate, handleShowOriginal, myReaction, onReact, onLike, handleReact]);

  const handleSharePress = useCallback(async () => {
    try {
      const shareUrl = tokenId
        ? publicReplyUrl(tokenId, comment.id)
        : WEBSITE_LINK;
      await shareWithRef({ message: t("comments.shareMessage", { url: shareUrl }), url: shareUrl }, undefined, "comment");
    } catch (e) {
      console.error("Share error:", e);
    }
  }, [tokenId, comment.id, t]);

  const hasMedia = !!(comment.imageUrl || comment.gifUrl || comment.audioUrl || comment.videoUrl);
  // iPhone tips go through Apple: tip credits bought in the app, where the
  // App Store build has them (the same switch as posts).
  const canTip = !!onTip && (showPurchaseOffer || TOKEN_SPENDING_ENABLED || RIFT_TIP_PURCHASES_AVAILABLE) && !!(comment.user?.address || comment.address);
  const showRepliesToggle = !!onToggleReplies && (hiddenReplyCount > 0 || repliesExpanded);
  const repliesToggleLabel = repliesExpanded
    ? t("comments.hideReplies")
    : t("governance.discussion.showMoreReplies", { count: hiddenReplyCount });

  /**
   * The long-press menu and the row's small icons, as screen-reader actions.
   *
   * The row is one accessibility element — tapping it replies — so a screen
   * reader never reached the thumbs, the tip gem, share or the replies toggle
   * inside it, and edit, pin, report and delete were behind a long-press with
   * nothing to say it was there. Each action is listed under the same rule the
   * menu uses to show its row, and runs the handler that row runs.
   */
  const a11yActions: { name: string; label: string }[] = [];
  if (onReply) a11yActions.push({ name: "reply", label: t("communities.reply") });
  if (isOwnComment) {
    if (onShowLikers) a11yActions.push({ name: "likers", label: t("comments.whoLiked") });
  } else {
    a11yActions.push({
      name: "like",
      label: liked ? t("comments.unlike") : t(`reactionInfo.labels.${leadReaction ?? "like"}`),
    });
  }
  if (onDislike || onReact) {
    a11yActions.push({ name: "dislike", label: disliked ? t("comments.removeDislike") : t("comments.dislike") });
  }
  if (canTip) a11yActions.push({ name: "tip", label: t("comments.tip") });
  a11yActions.push({ name: "share", label: t("postOptions.share") });
  if (showRepliesToggle) a11yActions.push({ name: "toggleReplies", label: repliesToggleLabel });
  if (isOwnComment && onEdit && !hasMedia) a11yActions.push({ name: "edit", label: t("common.edit") });
  // Top-level only — a reply sits in a subtree nothing re-orders.
  if (onPin && !isReply) {
    a11yActions.push({
      name: "pin",
      label: comment.isPinned ? t("comments.unpinAction") : t("comments.pinAction"),
    });
  }
  // Never on your own: the server refuses a self-report.
  if (!isOwnComment && onReport) a11yActions.push({ name: "report", label: t("comments.reportComment") });
  // onHide is only passed to the post owner, who may delete any comment on it.
  if ((isOwnComment || onHide || canModerate) && onDelete) a11yActions.push({ name: "delete", label: t("common.delete") });

  const handleAccessibilityAction = (event: AccessibilityActionEvent) => {
    switch (event.nativeEvent.actionName) {
      case "reply": handleReplyPress(); break;
      case "likers": onShowLikers?.(comment.id); break;
      case "like": void handleLikePress(); break;
      case "dislike": void handleDislikePress(); break;
      case "tip": onTip?.(comment); break;
      case "share": void handleSharePress(); break;
      case "toggleReplies": onToggleReplies?.(); break;
      case "edit": onEdit?.(comment); break;
      case "pin": onPin?.(comment); break;
      case "report": onReport?.(comment); break;
      case "delete": onDelete?.(comment); break;
    }
  };

  if (comment.notFound) {
    return (
      <View style={{ paddingVertical: 12, paddingLeft: 42 }}>
        <Text style={{ color: "#A6A9AC", fontSize: 13, fontStyle: "italic" }}>
          {t("comments.notFound")}
        </Text>
      </View>
    );
  }

  // Tap the row to answer that comment.
  //
  // Reply was only ever the small speech-bubble icon in the action row, so
  // readers answered in the main comment box instead and their answer posted
  // as a new top-level comment — the thread came out as unconnected remarks.
  // The row was already a Pressable for the long-press menu with onPress doing
  // nothing, so the target costs nothing to add. Web does the same.
  return (
    <Pressable
      onPress={handleReplyPress}
      onLongPress={handleLongPress}
      delayLongPress={300}
      // Read as one sentence rather than every chip, count and icon in the row
      // run together; the controls inside are the actions below.
      accessible={!isPending}
      accessibilityRole={!isPending && onReply ? "button" : undefined}
      accessibilityLabel={t("comments.rowA11yLabel", {
        name: displayName,
        time: timeAgo,
        text: assetFreeContent || "",
      })}
      accessibilityHint={onReply ? t("comments.rowA11yHint") : undefined}
      accessibilityActions={isPending ? [] : a11yActions}
      onAccessibilityAction={handleAccessibilityAction}
    >
      <Animated.View ref={containerRef} collapsable={false} style={[{ flexDirection: "row", paddingVertical: dense ? 6 : 10 }, landStyle, onHide && comment.hiddenByCreator ? { opacity: 0.5 } : null]}>
        <Pressable onPress={handleUserPress}>
          {landsNow && (
            <Animated.View
              pointerEvents="none"
              style={[{
                // Same rounded-square shape as the avatar (16% of 32px), grown
                // by the 5px it sticks out, so the ring hugs the corners.
                position: "absolute", left: -5, top: -5, width: 42, height: 42, borderRadius: Math.round(32 * 0.16) + 5,
                backgroundColor: "rgba(220,222,226,0.18)",
                borderWidth: 1.5, borderColor: "rgba(220,222,226,0.45)",
              }, avatarGlowStyle]}
            />
          )}
          <Avatar
            uri={avatarUrl && avatarUrl !== "default-avatar" ? avatarUrl : undefined}
            size={32}
            name={displayName}
          />
        </Pressable>

        <View style={{ flex: 1, marginLeft: 10 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            {/* Name and badge sit in their own row so the badge keeps the 2px
                it has on a feed card rather than the 6px this row puts between
                the chips that follow. */}
            <View style={{ flexDirection: "row", alignItems: "center", flexShrink: 1, minWidth: 0 }}>
              <Animated.Text
                style={[{ flexShrink: 1, minWidth: 0, fontSize: 16, lineHeight: 20, fontWeight: "600", color: ICON_ACTIVE }, nameGlowStyle]}
                onPress={handleUserPress}
                numberOfLines={1}
              >
                {displayName}
              </Animated.Text>
              <PremiumMark address={user?.address || comment.address} style={{ height: 20, marginLeft: 3 }}>
                {badgeImg && (
                  <Pressable
                    ref={badgeRef}
                    onPress={() => openBadgeShowcase(tierForBadgeImage(badgeImg), badgeRef.current)}
                    style={{ flexShrink: 0, height: 20, marginLeft: 2, justifyContent: "center" }}
                    hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  >
                    <BadgeArtwork
                      source={badgeImg}
                      style={[getBadgeOpticalStyle(badgeImg, 16, 0, 20), { marginLeft: 0 }]}
                      contentFit="contain"
                    />
                  </Pressable>
                )}
              </PremiumMark>
            </View>
            {/* Creator on one side, name-wearer on the other. Both answer the
                same question a reader is asking — is this really them — so
                they sit next to the name rather than anywhere cleverer. */}
            {isCreator && (
              <View
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 6,
                  backgroundColor: "rgba(255,255,255,0.12)",
                  borderWidth: 1,
                  borderColor: "rgba(255,255,255,0.12)",
                  ...(isMinimal ? MINIMAL_UNFILLED : null),
                }}
              >
                <Text style={{ fontSize: 10, fontWeight: "600", color: "rgba(255,255,255,0.75)" }}>
                  {t("postInfo.creator")}
                </Text>
              </View>
            )}
            {/* Why this comment is at the top. Without it a pinned comment
                just looks like the newest one, and the creator's choice reads
                as an accident of ordering. */}
            {/* Only the creator sees this: the writer is never told. */}
            {onHide && comment.hiddenByCreator && (
              <View
                accessibilityLabel={t("hideReply.hiddenTitle")}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 2,
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 6,
                  backgroundColor: "rgba(255,255,255,0.12)",
                  borderWidth: 1,
                  borderColor: "rgba(255,255,255,0.12)",
                  ...(isMinimal ? MINIMAL_UNFILLED : null),
                }}
              >
                <Icon name="EyeOff" size={10} color="rgba(255,255,255,0.75)" />
                <Text style={{ fontSize: 10, fontWeight: "600", color: "rgba(255,255,255,0.75)" }}>
                  {t("hideReply.hiddenBadge")}
                </Text>
              </View>
            )}
            {comment.isPinned && (
              <View
                accessibilityLabel={t("comments.pinnedByCreator")}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  gap: 2,
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 6,
                  backgroundColor: "rgba(255,255,255,0.12)",
                  borderWidth: 1,
                  borderColor: "rgba(255,255,255,0.12)",
                  ...(isMinimal ? MINIMAL_UNFILLED : null),
                }}
              >
                <Icon name="Pin" size={10} color="rgba(255,255,255,0.75)" />
                <Text style={{ fontSize: 10, fontWeight: "600", color: "rgba(255,255,255,0.75)" }}>
                  {t("comments.pinnedBadge")}
                </Text>
              </View>
            )}
            {comment.tip && comment.tip.amount > 0 && (
              <View accessibilityLabel={t("tip.wallLabel")}>
                <TipAmountChip amount={comment.tip.amount} symbol={comment.tip.symbol} minimal={isMinimal} />
              </View>
            )}
            {/* Same name, different account. Said plainly, and never by hiding
                the comment — the reader decides, this only removes the doubt. */}
            {isImpersonating && (
              <View
                accessibilityLabel={t("comments.notCreator")}
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 6,
                  backgroundColor: "rgba(255,255,255,0.15)",
                  borderWidth: 1,
                  borderColor: "rgba(255,255,255,0.30)",
                  ...(isMinimal ? MINIMAL_UNFILLED : null),
                }}
              >
                <Text style={{ fontSize: 10, fontWeight: "600", color: "#F4F4F5" }}>
                  {t("comments.notCreatorBadge")}
                </Text>
              </View>
            )}
            <NewMemberChip address={comment.address} />
            {/* The bot comments under a normal account, so without this it is
                indistinguishable from a user who picked the handle. */}
            {isAssistantAddress(user?.address || comment.address) && (
              <View
                style={{
                  paddingHorizontal: 6,
                  paddingVertical: 2,
                  borderRadius: 6,
                  backgroundColor: "rgba(255,255,255,0.12)",
                  borderWidth: 1,
                  borderColor: "rgba(255,255,255,0.12)",
                  ...(isMinimal ? MINIMAL_UNFILLED : null),
                }}
              >
                <Text style={{ fontSize: 10, fontWeight: "600", color: "rgba(255,255,255,0.75)" }}>
                  {t("editor.rail.agent", "AI")}
                </Text>
              </View>
            )}
            <Text style={{ fontSize: 13, lineHeight: 18, color: "#8B8D90" }}>{timeAgo}</Text>
          </View>
          {/* Sending and sent look exactly like any other comment. Only a
              failure says anything, with the way to send it again. */}
          {delivery?.status === 'failed' && (
            <View accessibilityLiveRegion="polite" style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6, paddingVertical: 2 }}>
              <Text style={{ fontSize: 12, color: "#8B8D90", flexShrink: 1 }}>
                {delivery.error || t('toasts.failed_to_post_comment')}
              </Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t('common.retry')} onPress={() => { void delivery.retry?.(); }} style={{ minHeight: 44, minWidth: 44, justifyContent: "center" }}>
                <Text style={{ fontSize: 13, color: ICON_ACTIVE, textDecorationLine: "underline" }}>{t('common.retry')}</Text>
              </Pressable>
            </View>
          )}

          {assetFreeContent ? (() => {
            // One emoji + **bold** pass over the whole comment, so a bold run can hold a mention or link.
            const time = commentTime(assetFreeContent);
            const body = expandEmojiTokens(parsedContent.flatMap<React.ReactNode>((part, idx) =>
              part.isMention ? [
                <Text
                  key={idx}
                  style={{ fontWeight: "700", color: "#D4D4D8" }}
                  onPress={() => handleMentionPress(part.username!)}
                  suppressHighlighting
                >
                  {part.text}
                </Text>,
              ] : idx === 0 && time && tokenId != null ? [
                <CommentTimeLink key="time" tokenId={tokenId} {...time} />,
                ...renderLinkEmojis(part.text.slice(time.label.length), { keyPrefix: `lk-${idx}` }),
              ] : renderLinkEmojis(part.text, { keyPrefix: `lk-${idx}` })
            ), { fontSize: 16, keyPrefix: "em" });
            const clamped = textOverflows !== false && !textExpanded;
            return (
              <View
                style={{ alignSelf: "stretch", minWidth: 0, marginTop: 3 }}
                onLayout={(e) => {
                  const w = Math.round(e.nativeEvent.layout.width);
                  setBodyWidth((prev) => (prev === w ? prev : w));
                }}
              >
                {/* Unclamped copy, never seen, that only counts the lines the
                    comment needs at this width. */}
                <View
                  pointerEvents="none"
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                  style={{ position: "absolute", left: 0, right: 0, top: 0, opacity: 0 }}
                >
                  <Text style={COMMENT_BODY_TEXT} onTextLayout={(e) => setTextOverflows(e.nativeEvent.lines.length > COMMENT_CLAMP_LINES)}>
                    {body}
                  </Text>
                </View>
                {/* The key changes when the clamp opens or closes: iOS keeps the
                    clamped height on a reused Text, which cut the last line of
                    an opened comment. */}
                {/* Only a row that is landing glows. A Reanimated style on
                    every comment's text left iOS drawing it on a stale layout:
                    the last line ran off the right edge and the rest vanished. */}
                {landsNow ? (
                  <Animated.Text key={`${bodyWidth}-${clamped ? "c" : "o"}`} style={[COMMENT_BODY_TEXT, highlightAnimStyle]} numberOfLines={clamped ? COMMENT_CLAMP_LINES : undefined}>
                    {body}
                  </Animated.Text>
                ) : (
                  <Text key={`${bodyWidth}-${clamped ? "c" : "o"}`} style={COMMENT_BODY_TEXT} numberOfLines={clamped ? COMMENT_CLAMP_LINES : undefined}>
                    {body}
                  </Text>
                )}
                {textOverflows === true && (
                  <Pressable
                    onPress={() => setTextExpanded((open) => !open)}
                    accessibilityRole="button"
                    hitSlop={8}
                    style={{ alignSelf: "flex-start", paddingVertical: 2 }}
                  >
                    <Text style={{ fontSize: 14, fontWeight: "600", color: "#D4D4D8" }}>
                      {textExpanded ? t("copy.8fc6889d642b", { defaultValue: "see less" }) : t("copy.b19a6f63eaf3", { defaultValue: "see more" })}
                    </Text>
                  </Pressable>
                )}
              </View>
            );
          })() : null}

          <DehubLinkCards links={dehubLinks} />
          <LinkPreviewCard text={displayContent} hidden={textImages} />
          {shownTextImages.length > 0 ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
              {shownTextImages.map((url, index) => (
                <Pressable
                  key={url}
                  onPress={() => setViewing([...shownTextImages.slice(index), ...shownTextImages.slice(0, index)].map((u) => outsideImage(u)))}
                  onLongPress={handleLongPress}
                  accessibilityRole="imagebutton"
                  accessibilityLabel={t("dm.photo")}
                  style={[{ borderRadius: 10, overflow: "hidden", maxWidth: 220, backgroundColor: "rgba(255,255,255,0.04)" }, isMinimal && MINIMAL_UNFILLED]}
                >
                  <SmartImage
                    source={{ uri: outsideImage(url) }}
                    recyclingKey={url}
                    style={{ width: shownTextImages.length > 1 ? 140 : 220, height: shownTextImages.length > 1 ? 105 : 165 }}
                    contentFit="cover"
                    onError={() => setBrokenTextImages((prev) => (prev.includes(url) ? prev : [...prev, url]))}
                  />
                </Pressable>
              ))}
            </View>
          ) : null}
          <AssetRefCards refs={assetRefs} />

          {showTranslate && (
            <TranslateButton
              isTranslated={isTranslated}
              isLoading={translating}
              detectedLanguage={translationSourceLang}
              onTranslate={handleTranslate}
              onShowOriginal={handleShowOriginal}
              statusOnly
              // A comment or reply in another language offers Translate under it.
              // Replies are mostly short, too short for the text's own guess, so
              // the backend's label counts for the offer as well.
              offer={!!translatedTexts.content || (!isOwnComment && !isPending && isOtherLanguage(commentLang || (comment as any).detectedLanguage, getUserLanguage()))}
              textLang={commentLang}
            />
          )}

          {comment.photoUrls && comment.photoUrls.length > 1 ? (
            // Several photos sent together: one even grid of square tiles,
            // two across for 2 or 4, three across otherwise.
            <View
              testID="comment-photo-grid"
              style={[PHOTO_GRID, { width: comment.photoUrls.length === 2 || comment.photoUrls.length === 4 ? PHOTO_GRID_TWO : PHOTO_GRID_THREE }]}
            >
              {comment.photoUrls.map((url, index) => {
                const size = comment.photoUrls!.length === 2 || comment.photoUrls!.length === 4 ? PHOTO_TILE_TWO : PHOTO_TILE_THREE;
                const resolved = resolveMediaUrl(url);
                return (
                  <Pressable
                    key={`${url}-${index}`}
                    onPress={() => { setViewingAt(index); setViewing(comment.photoUrls!.map((one) => resolveMediaUrl(one))); }}
                    onLongPress={handleLongPress}
                    accessibilityRole="imagebutton"
                    accessibilityLabel={t("dm.photo")}
                    style={[PHOTO_TILE, { width: size, height: size }, isMinimal && MINIMAL_UNFILLED]}
                  >
                    <SmartImage source={{ uri: resolved }} recyclingKey={resolved} style={{ width: "100%", height: "100%" }} contentFit="cover" />
                  </Pressable>
                );
              })}
            </View>
          ) : comment.imageUrl ? (
            <Pressable
              onPress={() => { setViewingAt(0); setViewing([resolveMediaUrl(comment.imageUrl!)]); }}
              onLongPress={handleLongPress}
              accessibilityRole="imagebutton"
              accessibilityLabel={t("dm.photo")}
              style={[{ marginTop: 6, borderRadius: 10, overflow: "hidden", maxWidth: 220, backgroundColor: "rgba(255,255,255,0.04)" }, isMinimal && MINIMAL_UNFILLED]}
            >
              <SmartImage
                source={{ uri: resolveMediaUrl(comment.imageUrl) }}
                recyclingKey={resolveMediaUrl(comment.imageUrl)}
                style={{ width: 220, height: 165 }}
                contentFit="cover"
              />
            </Pressable>
          ) : null}

          {comment.gifUrl ? (
            <Pressable
              onPress={() => setViewing([outsideImage(comment.gifUrl!)])}
              onLongPress={handleLongPress}
              accessibilityRole="imagebutton"
              style={[{ marginTop: 6, borderRadius: 10, overflow: "hidden", maxWidth: 220, backgroundColor: "rgba(255,255,255,0.04)" }, isMinimal && MINIMAL_UNFILLED]}
            >
              <SmartImage
                source={{ uri: outsideImage(comment.gifUrl) }}
                recyclingKey={comment.gifUrl}
                style={{ width: 220, height: 165 }}
                contentFit="cover"
              />
            </Pressable>
          ) : null}
          <ImageViewerModal images={viewing} initialIndex={viewingAt} onClose={() => { setViewing(null); setViewingAt(0); }} allowDownload />

          {comment.videoUrl ? (
            <>
              <Pressable
                onPress={() => setVideoOpen(true)}
                accessibilityRole="button"
                accessibilityLabel={t("comments.playVideo", { defaultValue: "Play video" })}
                style={{ marginTop: 6, width: 220, height: 124, borderRadius: 10, overflow: "hidden", backgroundColor: "#000", alignItems: "center", justifyContent: "center" }}
              >
                <Icon name="CirclePlay" size={34} color="#FFFFFF" />
              </Pressable>
              {videoOpen ? (
                <FullScreenVideoPlayer visible={videoOpen} uri={resolveMediaUrl(comment.videoUrl)} onClose={() => setVideoOpen(false)} />
              ) : null}
            </>
          ) : null}

          {comment.audioUrl ? (
            <View style={[{ marginTop: 6, borderRadius: 10, maxWidth: 260, backgroundColor: "rgba(255,255,255,0.04)", paddingHorizontal: 8 }, isMinimal && MINIMAL_VOICE_TILE]}>
              <VoiceNotePlayer
                audioUrl={resolveMediaUrl(comment.audioUrl)}
                duration={comment.audioDuration}
                compact
              />
            </View>
          ) : null}

          {/* Inert, not hidden, while sending: the row looks the same before and after it lands. */}
          <View pointerEvents={isPending ? "none" : "auto"} style={{ flexDirection: "row", alignItems: "center", marginTop: dense ? 3 : 6, gap: 12 }}>
            {/* Hold this thumb for the tray of every reaction — the faces,
                a divider, then 👎; there is no separate thumbs-down. The
                wrapper is the tray's positioning context. No tray on your own
                comment, because every face it could cast the server would
                refuse. */}
            <View style={{ position: "relative" }}>
              {/* Mounted only while open — it renders nothing closed, but one
                  per row still ran its hooks on every comment in the list. */}
              {trayEnabled && !isOwnComment && trayOpen && (
                <ReactionPicker
                  open={trayOpen}
                  current={myReaction}
                  counts={reconcileReactionCounts(likeCount, dislikeCount, reactionCounts)}
                  only={reactionsEnabled ? undefined : PLAIN_PAIR}
                  onSelect={handleReact}
                  onClose={() => setTrayOpen(false)}
                  align="left"
                />
              )}
              <Pressable
                onPress={handleLikePress}
                onLongPress={trayEnabled && !isOwnComment ? () => setTrayOpen(true) : undefined}
                delayLongPress={400}
                disabled={isLiking || isDisliking}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                accessibilityRole="button"
                accessibilityLabel={
                  isOwnComment
                    ? t("comments.seeWhoLiked")
                    : myReaction
                      ? t("comments.holdToChangeReaction", {
                          reaction: t(`reactionInfo.labels.${myReaction}`),
                        })
                      : t("comments.holdToReact", {
                          reaction: t(`reactionInfo.labels.${heartTap ?? leadReaction ?? "like"}`),
                        })
                }
                accessibilityState={{ selected: liked || disliked }}
                style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
              >
                <Animated.View style={likeAnimStyle}>
                  {thumbGlyph && !thumbDown && !heartTap ? (
                    <ReactionEmoji
                      reaction={thumbGlyph}
                      animate={thumbAnimated}
                      size={20}
                      // Wider than the 18pt slot, pulled back in with negative margins, and
                      // centred without lineHeight, which Android adds above the glyph.
                      textStyle={{ fontSize: 17, height: 21, width: 26, marginHorizontal: -4, textAlign: "center", textAlignVertical: "center", includeFontPadding: false }}
                    />
                  ) : heartTap ? (
                    <HeartIcon liked={thumbMine} size={COMMENT_ICON_SIZE.like} color={iconMuted} />
                  ) : thumbMine ? (
                    <ThumbNod down={thumbDown}>
                      <Icon
                        name={thumbDown ? "ThumbsDown" : "ThumbsUp"}
                        size={COMMENT_ICON_SIZE.like}
                        color={ICON_ACTIVE}
                        fill={ICON_ACTIVE}
                        strokeWidth={1.8}
                      />
                    </ThumbNod>
                  ) : (
                    <Icon
                      name={thumbDown ? "ThumbsDown" : "ThumbsUp"}
                      size={COMMENT_ICON_SIZE.like}
                      color={iconMuted}
                      strokeWidth={1.8}
                    />
                  )}
                </Animated.View>
                {thumbCount > 0 && (
                  <Text style={{ fontSize: 12, color: "#8B8D90" }}>{formatCount(thumbCount)}</Text>
                )}
              </Pressable>
            </View>

            {onReply && (
              <Pressable
                onPress={handleReplyPress}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                accessibilityRole="button"
                accessibilityLabel={t("communities.reply")}
                style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
              >
                <Icon name="MessageSquare" size={COMMENT_ICON_SIZE.comment} color={iconMuted} strokeWidth={1.8} />
                {(comment.replyIds?.length ?? 0) > 0 && (
                  <Text style={{ fontSize: 12, color: "#8B8D90" }}>
                    {comment.replyIds!.length}
                  </Text>
                )}
              </Pressable>
            )}

            {/* Tip the comment's author. Shown for own comments too so the
                author sees what the comment earned; the sheet refuses
                self-tips. Hidden when the API gave us no author address to
                pay, and where the storefront offers no tipping. */}
            {canTip && (
              <Pressable
                onPress={() => onTip?.(comment)}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                accessibilityRole="button"
                accessibilityLabel={t("comments.tip")}
                style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
              >
                <TipGemIcon tipped={!!viewerTipped || tipBurst > 0} burstKey={tipBurst} counted={(tipTotal ?? 0) > 0} size={COMMENT_ICON_SIZE.tip} color={iconMuted} />
                {(tipTotal ?? 0) > 0 && (
                  <Text style={{ fontSize: 12, color: "#8B8D90" }}>
                    {formatTipTotal(tipTotal!)}
                  </Text>
                )}
              </Pressable>
            )}

            <Pressable
              onPress={handleSharePress}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityRole="button"
              accessibilityLabel={t("postOptions.share")}
            >
              <Icon name="Share2" size={COMMENT_ICON_SIZE.share} color={iconMuted} strokeWidth={1.8} />
            </Pressable>

            {/* Views on the comment itself, recorded by the host list when
                the row scrolls into the viewport.

                A View, not a Pressable, and last in the row on purpose: it
                is the one static figure among tappable icons, and putting it
                mid-row made it read as another button. No hitSlop for the
                same reason — nothing here responds to a tap.

                Hidden at 0, which is what a comment posted seconds ago and
                not yet seen by anyone else reads as. */}
            {(comment.views ?? 0) > 0 && (
              <View
                accessibilityRole="text"
                accessibilityLabel={t("comments.viewCount", { count: comment.views })}
                style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
              >
                <Icon name="Eye" size={COMMENT_ICON_SIZE.like} color={iconMuted} strokeWidth={1.8} />
                <Text style={{ fontSize: 12, color: iconMuted }}>
                  {formatCompactNumber(comment.views!)}
                </Text>
              </View>
            )}
          </View>
          {/* The thread's own control, on the last reply that is on screen.
              A collapsed thread shows one reply and hides the rest behind it. */}
          {showRepliesToggle && (
            <Pressable
              onPress={onToggleReplies}
              accessibilityRole="button"
              accessibilityLabel={repliesToggleLabel}
              accessibilityState={{ expanded: repliesExpanded, busy: loadingReplies }}
              style={{
                flexDirection: "row",
                alignItems: "center",
                marginTop: 8,
              }}
            >
              <View style={{ width: 16, height: 1, backgroundColor: "#6F7174", marginRight: 6 }} />
              {loadingReplies ? (
                <ActivityIndicator size="small" color="#6F7174" style={{ marginRight: 6 }} />
              ) : null}
              <Text style={{ fontSize: 12, fontWeight: "600", color: "#A6A9AC" }}>
                {repliesToggleLabel}
              </Text>
            </Pressable>
          )}
        </View>
      </Animated.View>
    </Pressable>
  );
};

/** Several photos in one comment: square tiles, 4pt apart, 260pt wide at most. */
const PHOTO_GAP = 4;
const PHOTO_TILE_TWO = 128;
const PHOTO_TILE_THREE = 84;
const PHOTO_GRID_TWO = PHOTO_TILE_TWO * 2 + PHOTO_GAP;
const PHOTO_GRID_THREE = PHOTO_TILE_THREE * 3 + PHOTO_GAP * 2;
const PHOTO_GRID = { marginTop: 6, flexDirection: "row" as const, flexWrap: "wrap" as const, gap: PHOTO_GAP };
const PHOTO_TILE = { borderRadius: 8, overflow: "hidden" as const, backgroundColor: "rgba(255,255,255,0.04)" };

export const CommentItem = memo(CommentItemComponent);
export default CommentItem;
