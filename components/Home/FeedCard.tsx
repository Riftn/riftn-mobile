import EntityCover from "../covers/EntityCover";
import { shownVisibility } from "../../libs/post-visibility";
import { useUprightWindow } from "../../hooks/useUprightWindow";
import { TokenText, TokenWord } from "../common/TokenAmount";
import VideoSetControls, { useVideoSetIndex, VideoSetSwipe, withVideoSlide } from "./VideoSetControls";
import { RIFT_TIP_PURCHASES_AVAILABLE } from "../../hooks/useRiftTipCredits";
import { ppvTokenLabel, tokenLabel, tokenSlot } from '../../libs/token-label';
import { useIsNotInterested } from "../../libs/not-interested-store";
import { usePerfProbe, perfMark, perfPropsEqual } from "../../libs/perfTrace";
import { useClockLabel } from "../../libs/minuteClock";
import { formatArticlePostDate, formatPostAge, formatPostDate, parsePostTimestamp } from "../../i18n/post-timestamp";
import { useCommentCount } from '../../libs/comment-count-store';
import { useTranslation as _useCopy } from 'react-i18next';
import { useVideoDownload } from "../../context/VideoDownloadContext";
import { SessionExpiredError } from "../../libs/api.client";
import { createLogger } from "../../libs/logger";
import { isStreamLive } from '../../libs/live-status';
import { canShareToMoment } from '../Stories/post-moment';
import { openPostMoment } from '../../store/stories.store';
import { isHoldGated, cheapestSubscriberQuote, formatSubscriberTokens, formatSubscriberUsd } from "../../libs/content-gate";
import { DhbCoin } from "../common/DhbCoin";
import { isVideoAccessExpiring, useVideoAccess, videoNeedsAccess } from "../../libs/video-access";
import React, { memo, useCallback, useRef, useState, useMemo, useEffect, useLayoutEffect } from "react";
import {
  View,
  Platform,
  DeviceEventEmitter,
  Text,
  TouchableOpacity,
  Pressable,
  StyleSheet,
  Image,
  type LayoutChangeEvent,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { CardFrost, useCardFrost } from "../theme/CardFrost";
import { GestureDetector } from "react-native-gesture-handler";
import { useHorizontalScrollGuard, useHorizontalSectionGuard } from "../../context/PagerGestureContext";
import { FeedScrubContext, useFeedScrubBoundary } from "../../hooks/useFeedScrubBoundary";
import { useNavigation } from "@react-navigation/native";
import { PostShopButton } from "./PostShopButton";
import { FeedCardHeader } from "./FeedCardHeader";
import { FEED_SIDE } from "./feedLayout";
import FeedActionBar from "./FeedActionBar";
import { openPostInFeedHost } from "../../libs/feedPostHost";
import ShopBoard from "../common/ShopBoard";
import type { ShopLink } from "../../services/nft.service";
import { FeedCaption } from "./FeedCaption";
import MatureContentGate, { useMatureGate } from "./MatureContentGate";
import ContentWarningGate, { useContentWarning } from "./ContentWarningGate";
import AudioPostPlayer from "./ProtectedAudioPostPlayer";
import FeedVideoPlayer from "./FeedVideoPlayer";
import { downloadGalleryImage } from "../../libs/downloadGalleryImage";
import { galleryIndex, rememberGalleryIndex } from "../../libs/media-presentation";
import { nextPhotoViewerKey, pingPhotoViewerHost, registerPhotoViewerHost, type PhotoViewerPost } from "../../libs/photoViewerPost";
import StatusBadge from "./StatusBadge";
import { CommentBottomSheet } from "../Comments";
import { warmCommentThread } from "../Comments/CommentSection";
import { useQueryClient } from "@tanstack/react-query";
import { seedPostDetail, warmRequest } from "../../libs/navPrefetch";
import { canOpenPostVideoViewer, postVideoViewerParams } from '../../navigation/postVideoViewerParams';
import { noteProfileFeedOpen, useProfileFeedSource } from '../../libs/profileFeedOrigin';
import { useWarmVideoViewer } from '../../navigation/useWarmVideoViewer';
import { warmShortsFeed } from '../../navigation/warmShortsFeed';
import { markContentWarningSeen } from '../../libs/contentWarningSeen';
import ReactionInfoSheet from "./ReactionInfoSheet";
import { useFeedSplitComments } from "./feedSplitComments";
import PostStatsSheet from "../Post/stats/PostStatsSheet";
import PostOptionsMenu, { type CopyMediaRow, type PostLookRow } from "../common/PostOptionsMenu";
import ImageTranslationSheet from "../common/ImageTranslationSheet";
import QuotedPostEmbed from "../common/QuotedPostEmbed";
import { DehubLinkCards, MAX_CARDS_PER_MESSAGE } from "../common/DehubLinkCard";
import LinkPreviewCard from "../common/LinkPreviewCard";
import { DesoArchiveCard } from "./DesoArchiveCard";
import { findDehubLinks, stripDehubLinkMatches } from "../../libs/dehub-links";
import { AssetRefCards, MAX_ASSET_CARDS_PER_MESSAGE } from "../common/AssetRefCard";
import { findAssetRefs, stripAssetRefs } from "../../libs/asset-refs";
import PrivateLiveCover from "./PrivateLiveCover";
import { isPrivateLiveShut } from "../../services/private-live.service";
import SmartImage from "../common/SmartImage";
import { useAppTheme } from "../../context/ThemeContext";
import { XmasSnowCap, useXmasPageSnow } from "../Christmas/XmasDecor";
import ComicDeck from "./ComicDeck";
import { useMetaGrey } from "../../theme/metaGrey";
import { PostLicensePill } from "./PostLicensePill";
import { LIGHT_PAGE_FILL, MINIMAL_HAIRLINE } from "../../theme/colors";
import ArticleCover from "../article/ArticleCover";
import ArticleReaderBody from "../article/ArticleReaderBody";
import { articleAccess, articleRestrictions, articleTranslation, openArticleTranslation, takeArticleTranslation } from "../../libs/article-translation";
import { articleLook, articleReadingMinutes } from "../../libs/article";
import ContainedFeedImage from "./ContainedFeedImage";
import { FeedBleedContext, type FeedBleed, type MediaTool } from "./feedBleed";
import {
  CinematicAuthorChip,
  CinematicIconButton,
  CinematicToolsMenu,
  CINEMATIC_EDGE,
  CINEMATIC_TEXT_INSET,
  CINEMATIC_TOP_BAND,
  CINEMATIC_BOTTOM_BAND,
  CINEMATIC_BOTTOM_BAND_LOW,
  CINEMATIC_BOTTOM_LIFT,
} from "./CinematicChrome";
import PhotoPosition from "./PhotoPosition";
import { emptyCardPicture, holdOpeningVideo, measureCardPicture, openOnFrame, type OpenFrom } from "../../libs/videoOpening";
import { copyVideoFrame } from "../../libs/videoFrame";
import { isProfileCovering } from "../../libs/profileCover";
import FeedImageGallery from "./FeedImageGallery";
import PostTapSurface from "./PostTapSurface";
import { RowWall } from "../common/RowWall";
import LiveFeedPreview from "../common/LiveFeedPreview";
import LiveVideoGifts from "../common/LiveVideoGifts";
import LiveFeedReactionFlow, { type SelfReaction } from "../LiveProducer/LiveFeedReactionFlow";
import { useWebSocketApi } from "../../context/WebSocketContext";
import { liveReactionType } from "../../libs/live-reaction-flow";
import { LivestreamEvents } from "../../services/enums/livestream.enum";
import { cdnImage, cdnImageSource } from "../../libs/cdnImage";
import { FEED_BENTO_RADIUS } from "../../libs/feed-image-layout";
import { hlsUrlFor, isBigEvent, liveThumbnailFor } from "../../libs/live-ingest";
import { markBigEventLive } from "../../libs/sharedLivePlayer";
import { replayDurationSec } from "../../libs/live-replay";
import { replayLabel, useLiveReplay } from "../../hooks/useLiveReplay";
import GlassTipSheet from "../Tip/GlassTipSheet";
import { playSentGift } from "../../libs/sent-gifts";
import { useSentTipTotal } from "../../hooks/useSentTipTotal";
import PPVSheet from "../PPV/PPVSheet";
import FeedGatePreview from "./FeedGatePreview";
import UnlockReveal from "../common/UnlockReveal";
import { nextUnlockRevealKind, type UnlockRevealKind } from "../../libs/unlockReveal";
import type { AudioDeckControls } from "./AudioDeck";
import FeedAudioContent from "./FeedAudioContent";
import BountyInfoSheet from "./BountyInfoSheet";
import AskAISheet from "./AskAISheet";
import AddToFolderSheet from "./AddToFolderSheet";
import ShareToDmSheet from "../DM/ShareToDmSheet";
import BoostSheet from "../common/BoostSheet";
import { DIGITAL_PURCHASES_ENABLED, TOKEN_SPENDING_ENABLED } from "../../config/storefront";
import { isPostHiddenByStorefront } from "../../libs/storefront-content";
import { useFeedSuperpowers } from "../../context/FeedSuperpowersContext";
import ShareSheet from "./ShareSheet";
import RepostShareSheet from "./RepostShareSheet";
import { withLiveShareRef } from "../../libs/shareRef";
import { PostStageActions, PostStageChrome, PostStageCreator } from "./PostStage";
import { clearPostStage, patchPostStage } from "../../libs/postStage";
import { followUser, unfollowUser } from "../../services/user.service";
import CashtagSheet from "./CashtagSheet";
import Icon, { type IconName } from "../ui/Icon";
import TranslateButton from "../ui/TranslateButton";
import SoundtrackBadge, { SoundDrift } from "../Post/SoundtrackBadge";
import RemixCredits from "../Post/RemixCredits";
import { attachedSoundFrom, parseSoundtrack } from "../../libs/parseSoundtrack";
import { useTranslation } from "../../hooks/useTranslation";
import { useTranslation as useCopy } from "react-i18next";
import { useImageTranslation } from "../../hooks/useImageTranslation";
import { useKeyedState } from "../../hooks/useItemState";
import { liveFrameSize, replayRatio } from "../../libs/live-frame-size";
import { clampAspect, getMeasuredMediaAspect, knownVideoAspect, rememberVideoAspect, THIN_MIN_RATIO, useMediaAspect } from "../../hooks/useMediaAspect";
import { CINEMATIC_PHONE_MAX_WIDTH } from "../../hooks/useCinematicPhone";
import { useFeedFrameAspect } from "../../hooks/useFeedFrameAspect";
import { isTabletPortraitFeed } from "../../libs/tablet-portrait-feed";
import { resolveViewCount } from "../../libs/numbers.util";
import { seedViewerStats } from "../../libs/viewers.util";
import { LyricSongs } from "./LyricSongs";
import { ScreenNames } from "../../navigation/ScreenNames";
import { closeProfileSheetForLink } from "../../libs/deeplink.events";
import { preparePostMediaNavigation } from "../../libs/post-media-session";
import { useUser, useAuthActions, useAuthState } from "../../context/AuthContext";
import { useEngagementWeight } from "../../hooks/useEngagementWeight";
import { appliedEngagementWeight } from "../../libs/engagement-weight";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { useCoAuthorState } from "../../libs/coAuthors";
import PollCard from "../DM/PollCard";
import { ArticleLook, ImmersiveLookContext, LiveChatLines, bigWordsFor, type ImmersiveLook } from "./ImmersiveLooks";
import QuizCard from "../Quiz/QuizCard";
import OwnLyrics from "./OwnLyrics";
import PostFileCard from "../PostFile/PostFileCard";
import QuizEditorSheet from "../Quiz/QuizEditorSheet";
import PhotoTagsOverlay from "../PhotoTags/PhotoTagsOverlay";
import PhotoTagSheet from "../PhotoTags/PhotoTagSheet";
import { removeMyPhotoTag, setPhotoTags, type PhotoTag } from "../../services/photo-tags.service";
// Direct module imports, not the `libs` barrel — it `export *`s the axios
// client and auth utils into every card module.
import { getAvatarUrl, getBadgeUrlFor, getImageUrl, getImageUrlApiSimple, buildFeedImageUrls, getAudioUrl, getVideoUrl, getShortsThumbnailUrl, resolveThumbnail, DEFAULT_BANNER_SENTINEL } from "../../libs/misc";
import { usePlaybackUrl } from "../../hooks/usePlaybackUrl";
import { formatCompactNumber } from "../../libs/numbers.util";
import { toastError, toastSuccess, toastWithAction } from "../../libs/toast";
import { copyToClipboard } from "../../libs/clipboard.utils";
import {
  usePostLinkCopyCount,
  useLinkCopyFloor,
  useTrackPostLinkCopy,
} from "../../libs/link-copy-count";
import { canScreenshotPost, setPostShotClosed } from "../../libs/post-shot";
import { cacheConfirmedReaction } from "../../libs/liveCounts";
import { flushQueuedVote, queuedVotes, sendVote, voteLocked, votesInFlight, type ConfirmedVote } from "../../libs/voteQueue";
import {
  engagementGeneration,
  applyEngagement,
  revertEngagement,
  engagementKeyOf,
  isFailedResponse,
  markReactionSettled,
  useEngagement,
} from "../../libs/engagementCache";
import { markMatureOpened } from "../../libs/openedPosts";
import { markTokenUnlocked, useTokenUnlocked } from "../../libs/unlocked-tokens";
import { useUnlockedItem } from "../../libs/unlocked-item";
import { secondsToHMMSS } from "../../libs/date.util";
import { useStreamAccessInfo } from "../../libs/validators.util";
import { getPpvSalesCount, getNFT } from "../../services/nft.service";
import {
  applyReactionDelta,
  heldReaction,
  isPositiveReaction,
  reactionForTap,
  settledReaction,
  type PostReaction,
} from "../../libs/reactions";
import { savePost } from "../../services/feed.service";
import { quoteTargetId } from "../../libs/quoteComposer";
import { toggleRepost } from "../../services/repost.service";
import { WEBSITE_LINK } from "../../config";
import { ShareLinks } from "../../navigation/linking.config";
import env from "../../config/env";
import { audioPostSource, isAudioPostItem, type UnifiedFeedItem } from "../../services/feed.unified.service";
import type { AIPostContext } from "../../services/ai.service";
import HoldGateSheet from "../common/HoldGateSheet";
import { hideDislikedPost, restoreDislikedPost } from "../../libs/disliked-posts-store";
import KeywordFilterGate from "./KeywordFilterGate";
import { useIsAuthorBlocked } from "../../libs/blocked-authors";
import { opensWatchPage } from "../../libs/immersiveWatch";
import { storedVideoAspect, storedVideoSizeShown } from "../../libs/video-aspect";
import { reportPostDownload, reportPostEvent } from "../../services/post-stats.service";
import { feedFetchWidth, imageWidthFor } from "../../libs/feed-photo-width";

import { formatCount } from '../../libs/format-count';
import { useAppPrefs } from "../../hooks/useAppPrefs";
import { FEED_LINE_SIDE_GAIN, FeedLineContext } from "../../libs/feedSeparator";
import { parseFollowLists } from "../../libs/profile-privacy";
import { OnPaneContext } from "../page/openPage";
/** System Light post bento outline: a thin, subtle grey line (web --sl-bento-line).
 *  Written as hsla so the light-tone colour pass (libs/jsx/tone.js) leaves it as is. */
const LIGHT_BENTO_LINE = 'hsla(240,8%,5%,0.11)';
const CF_CARD_LIP = { borderTopColor: '#6a5aa6' } as const;

// The single image's width: screen minus the list's padding (8/side), the
// card's padding (12/side) and its 1px border. The column sizes the photo
// itself (ContainedFeedImage); this only decides where the height cap bites,
// so a list that pads its cards wider costs nothing.
const singleImageWidthFor = (screenWidth: number) => screenWidth - 42;
// Width, in points, of the thumbnail a locked post blurs. 20px of blur on a
// 96px-wide image reads exactly like 20px of blur on the full one.
const LOCKED_PREVIEW_WIDTH = 32;


// Minimal theme text inset from the screen edge — the common 16pt mobile
// gutter. Media bleeds back out by exactly this much to reach both edges.
const MINIMAL_TEXT_INSET = 16;
// The side padding every feed list gives its cards. A minimal card steps out
// over it; measured per card (handleMinimalLayout) because not every list
// that renders a FeedCard pads the same, this is only the first guess.
const DEFAULT_LIST_GUTTER = 8;

type PostContentType = "image" | "video" | "audio" | "live" | "short";

// What the owner changed from the options menu, laid over the post's own data
// until the feed refetches. Held against the post it was made on (see
// useKeyedState), so a card handed another post shows that post's fields.
type PostEdits = {
  name?: string;
  description?: string;
  articleBody?: string;
  category?: string[];
  commentsDisabled?: boolean;
  contentRating?: string;
  forKids?: boolean;
  shopLinks?: ShopLink[];
  shopListingCount?: number;
  hidden?: boolean;
  spoilerText?: string;
  /** The poster closed the price card for the $TICKER / address in the caption. */
  hideAssetCards?: boolean;
  /** Links whose preview card the poster closed. */
  hiddenLinkPreviews?: string[];
  desoArchive?: import('../../libs/deso-archive').DesoArchiveSource;
  quotePolicy?: "public" | "followers" | "nobody";
  replyPolicy?: "public" | "followers" | "following" | "mentioned";
  /** License id, changed from the edit sheet. */
  license?: string;
  /** Who can see it, changed from the edit sheet ("self" = Only me). */
  visibility?: "public" | "followers" | "self";
  /** Comic or carousel, switched from the menu. null = carousel. */
  layout?: "comic" | null;
};
const NO_EDITS: PostEdits = {};
// One shared empty list, so a post with no categories keeps FeedCaption's memo.
const NO_CATEGORIES: string[] = [];
export function resolveContentType(item: UnifiedFeedItem): PostContentType {
  if (item.postType === "live") return "live";
  if (item.postType === "short") return "short";
  if (isAudioPostItem(item)) return "audio";
  const hasVideo = !!(
    (item as any).videoDuration ||
    item.postType === "video" ||
    // As in the profile reel, a typeless video can also have a cover image.
    (!item.postType && (item.videoUrl || (item as any).videoExt)) ||
    (item as any).streamKey
  );
  if (hasVideo) return "video";
  return "image";
}

interface FeedCardProps {
  item: UnifiedFeedItem;
  /** The post holds several videos: which one shows, and how to change it. */
  videoSet?: ReturnType<typeof useVideoSetIndex>;
  /** Dedicated post navigation, rendered beside the player's volume control. */
  onBack?: () => void;
  /** The retained feed pill already provides the post page\'s back control. */
  retainFeedNav?: boolean;
  onCategorySelect?: (category: string) => void;
  fullContent?: boolean;
  disablePress?: boolean;
  postPage?: boolean;
  inlinePostCard?: boolean;
  /** Held press on the card (450 ms): own profile text posts open the background picker. */
  onHold?: () => void;
  /**
   * Mounted out of sight to show only this post's menu (a held grid tile):
   * opens the ⋯ menu at once, and calls onDone once it and every sheet it
   * led to have closed.
   */
  menuHost?: { onDone: () => void; look?: PostLookRow };
  onCommentPress?: () => void;
  isVisible?: boolean;
  /** True on the one card the list has handed autoplay to. A card that is
   *  visible but not the autoplay target still plays when it is tapped. */
  isAutoplayActive?: boolean;
  enablePreview?: boolean;
  /** Fires before any card-press navigation (e.g. to close a bottom sheet). */
  onBeforeNavigate?: () => void;
  /** Show a "Reposted" label inside the card above the user header row. */
  showRepostLabel?: boolean;
  /** Post-detail media is already on screen and must not wait behind feed images. */
  prioritizeMedia?: boolean;
  /** Post page, immersive like the web: no bento, and the media sits first,
   *  edge to edge across the screen, with the creator row and caption under
   *  it. The screen drops its top bar for a floating back button. */
  immersive?: boolean;
  /** Post page for a post with no media on top (text, audio, quotes): no
   *  bento, full width, the text on the same inset as an immersive post. */
  flat?: boolean;
  /** Home feed, Immersive theme only: no bento, media edge to edge with the
   *  author and caption laid over it, the actions underneath. Ignored under
   *  every other theme. */
  cinematic?: boolean;
  /** Cinematic only: how far the top of the screen's chrome reaches into
   *  this post. Set on the feed's first row, which starts under the floating
   *  capsule; its author and buttons are pushed below it. */
  topChromeInset?: number;
  /** First post under the Home activity row, where there is no preceding divider. */
  firstInFeed?: boolean;
  /** Cinematic only: no hairline under this post (the row after it draws its own). */
  hideDivider?: boolean;
  /**
   * Post page on a phone ("Stage"): glass back / Ask AI / ⋯ on the media, the
   * creator with a Follow button under it, a clamped caption, and one big
   * five-tile action bar whose repost tile opens the repost + share sheet.
   * Only with `immersive` or `flat`.
   */
  stage?: boolean;
  /** Stage only: where the post's media (or, without media, its text) ends, in card coordinates. */
  onStageAnchor?: (y: number) => void;
  /**
   * The picked entry on a Music chart (web's `hideActions` card inside
   * `[data-listening-desk-player]`): no bento, the media first, then a small
   * avatar row with the options button, the caption and the time/plays row.
   * No action bar, poll or shop board.
   */
  desk?: boolean;
  /** Music chart "Song" mode for a music video (see FeedVideoPlayer). */
  songMode?: boolean;
  /** An audio post drawn as the Music page's deck: the player and nothing else of the card. */
  audioDeck?: AudioDeckControls;
}

/** Side inset for the text of an immersive post; the media ignores it. */
const IMMERSIVE_INSET = 16;

const META_TEXT = { fontSize: 13, lineHeight: 18, color: "#8B8D90" } as const;
// The row's 12px gap separates the pairs; this pulls each label back to 4px from its icon.
const META_LABEL = { ...META_TEXT, marginLeft: -8 } as const;
const META_PILL = {
  flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 8, paddingVertical: 2,
  borderRadius: 999, backgroundColor: "rgba(255,255,255,0.08)",
} as const;
/** The "5m" label, kept moving by the shared clock (see libs/minuteClock). */
function PostTime({ createdAt, color }: { createdAt: string; color: string }) {
  const { t, i18n } = useCopy();
  const date = useMemo(() => parsePostTimestamp(createdAt), [createdAt]);
  const label = useClockLabel((nowMs) => formatPostAge(date, i18n.language, t, nowMs));
  if (!date) return null;
  const exactTimestamp = formatPostDate(date, i18n.language, { dateStyle: "medium", timeStyle: "short" });
  return (
    <>
      <Icon name="TimeAgo" size={13} color={color} />
      <Text style={[META_LABEL, { color }]} accessibilityLabel={exactTimestamp}>{label}</Text>
    </>
  );
}

/**
 * Clock + time, then the post kind's icon + count, then who may see it when
 * that is narrower than everyone. A fragment, so the row adds no wrapper views.
 */
// Memoised: every prop is a primitive or the card's memoised openStats, so the
// card's own re-renders (visibility flips while scrolling) skip the row. Theme
// and language still reach it through its own hooks.
export const PostMetaItems = memo(function PostMetaItems({ createdAt, icon, count, visibility, boosted, onStatsPress, license, downloads }: {
  createdAt?: string;
  /** The post's license id. A Creative Commons one shows a pill that opens its deed. */
  license?: string;
  /** People who saved its photo, each once. Shown once anyone has. */
  downloads?: number;
  /** Your own post: the count becomes a pill that opens its stats. */
  onStatsPress?: () => void;
  /** Paid boost slot: says so in words, right after the time. */
  boosted?: boolean;
  icon: IconName;
  count: string;
  visibility?: string;
}) {
  const { t } = useCopy();
  const { isLight } = useAppTheme();
  const restricted = !!visibility && visibility !== "public";
  const iconColor = useMetaGrey();
  const label = [META_LABEL, { color: iconColor }];
  return (
    <>
      {createdAt ? <PostTime createdAt={createdAt} color={iconColor} /> : null}
      {boosted ? (
        <Text
          style={[META_TEXT, { fontSize: 12, color: isLight ? "hsla(240,6%,10%,0.85)" : "hsla(0,0%,100%,0.85)" }]}
        >
          {t("work.boosted")}
        </Text>
      ) : null}
      {onStatsPress ? (
        <Pressable
          onPress={onStatsPress}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t("postStats.open")}
          testID="post-stats-trigger"
          style={({ pressed }) => [META_PILL, pressed && { opacity: 0.7 }]}
        >
          <Icon name={icon} size={13} color={iconColor} />
          <Text style={[META_TEXT, { color: iconColor }]}>{formatCount(count)}</Text>
          <Icon name="ChartColumn" size={12} color={iconColor} />
        </Pressable>
      ) : (
        <>
          <Icon name={icon} size={13} color={iconColor} />
          <Text style={label}>{formatCount(count)}</Text>
        </>
      )}
      {restricted ? (
        <>
          <Icon name={visibility === "direct" ? "AtSign" : "Lock"} size={13} color={iconColor} />
          <Text style={label} testID="post-visibility-label">
            {t(`postVisibility.${visibility === "lists" ? "selected" : visibility}`)}
          </Text>
        </>
      ) : null}
      {typeof downloads === "number" && downloads > 0 ? (
        <>
          <Icon name="Download" size={13} color={iconColor} />
          <Text style={label} accessibilityLabel={t("postStats.downloadsAria", { n: formatCount(downloads) })} testID="post-downloads">{formatCount(downloads)}</Text>
        </>
      ) : null}
      <PostLicensePill license={license} color={iconColor} />
    </>
  );
});

/** The sheets whose open state lives in CardSheets rather than in the card. */
type CardSheet = "comments" | "stats" | "reactionInfo" | "tip" | "ai" | "addToFolder" | "options" | "shareToDm" | "boost" | "share";
type CardSheetsOpen = Readonly<Partial<Record<CardSheet, boolean>>>;
/** Opens or closes one sheet, for the post it was asked for only. */
type CardSheetControl = (postKey: string, sheet: CardSheet, open: boolean) => void;
const NO_SHEETS_OPEN: CardSheetsOpen = {};

/**
 * Holds which of the card's sheets are open and draws them with the card's
 * own `render`. Opening a sheet re-renders this, not the card around it, so
 * the sheet's first frame does not wait for the whole card to render again.
 * The card still re-renders this on its own renders, so every sheet sees the
 * card's latest values. Keyed to the post like the rest of the card's state.
 */
const CardSheets = memo(function CardSheets({
  postKey,
  control,
  render,
  onAnyOpenChange,
}: {
  postKey: string;
  control: React.MutableRefObject<CardSheetControl | null>;
  render: (open: CardSheetsOpen) => React.ReactNode;
  /** Only the menu host listens, so ordinary cards never re-render for it. */
  onAnyOpenChange?: (anyOpen: boolean) => void;
}) {
  const [open, setOpen] = useKeyedState<CardSheetsOpen>(postKey, NO_SHEETS_OPEN);
  const anyOpen = Object.values(open).some(Boolean);
  useEffect(() => { onAnyOpenChange?.(anyOpen); }, [anyOpen, onAnyOpenChange]);
  useLayoutEffect(() => {
    control.current = (key, sheet, next) => {
      // A late open (after sign-in, after a save) meant for a post this card
      // no longer shows is dropped, as useKeyedState drops its writes.
      if (key !== postKey) return;
      setOpen((prev) => (!!prev[sheet] === next ? prev : { ...prev, [sheet]: next }));
    };
  }, [control, postKey, setOpen]);
  return <>{render(open)}</>;
});

const FeedCardComponent: React.FC<FeedCardProps> = ({
  item,
  videoSet,
  onBack,
  retainFeedNav = false,
  onCategorySelect,
  fullContent = false,
  disablePress = false,
  postPage = false,
  inlinePostCard = false,
  onHold,
  menuHost,
  onCommentPress: onCommentPressProp,
  isVisible = true,
  isAutoplayActive = true,
  enablePreview = true,
  onBeforeNavigate,
  showRepostLabel = false,
  prioritizeMedia = false,
  immersive = false,
  flat = false,
  cinematic = false,
  topChromeInset = 0,
  firstInFeed = false,
  hideDivider = false,
  stage: stageProp = false,
  onStageAnchor,
  desk = false,
  songMode = false,
  audioDeck,
}) => {
  usePerfProbe("FeedCard");
  const { t: _copy } = _useCopy();
  const navigation = useNavigation<any>();
  const profileFeed = useProfileFeedSource();
  const { t, i18n } = useCopy();
  const user = useUser();
  const { requireAuth } = useAuthActions();
  const { isSignedIn } = useAuthState();
  // Live window width, so split-screen and unfolding resize the card instead
  // of keeping the width the app started with.
  const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = useUprightWindow();
  const { isMinimal, skin, theme, isLight, themeChoice } = useAppTheme();
  const xmasSnow = useXmasPageSnow();
  const colourful = themeChoice === "colourful";
  // Colourful's card lip: a lighter top edge on the border. It used to be an
  // inset box shadow plus a 16 pt drop shadow on every card, which iPhone
  // draws as a card-sized bitmap each time a card lays out, and that was most
  // of why the feed dragged on Colourful. The drop shadow was dark on a dark
  // page and could not be seen.
  const panelShadow = colourful ? CF_CARD_LIP : undefined;
  // Settings > Post separator > Thin line: no bento, one line between posts,
  // and the content moves out to where the bento's edge was. Only where the
  // card would otherwise be a bento.
  const lineSep = useAppPrefs().feedSeparator === 'line'
    && !desk && !immersive && !flat && !isMinimal && theme !== 'immersive';
  const lineGain = lineSep ? 2 * FEED_LINE_SIDE_GAIN : 0;
  const IMAGE_WIDTH = imageWidthFor(SCREEN_WIDTH) + lineGain;
  // What feed pictures are fetched at (see feedFetchWidth). Layout still uses
  // IMAGE_WIDTH; only the requested pixel size is capped.
  const FETCH_WIDTH = feedFetchWidth(IMAGE_WIDTH);
  // Line mode also loses the bento's 1pt border on each side.
  const SINGLE_IMAGE_WIDTH = singleImageWidthFor(SCREEN_WIDTH) + (lineSep ? lineGain + 2 : 0);

  // Deep Current is the one power spent on somebody ELSE's post, so it is the
  // one row that belongs in the non-owner half of the options menu.
  // `status.powers` is the authority for whether this account has it — the
  // badge the client draws from a live wallet read deliberately over-reports.
  const superpowerStatus = useFeedSuperpowers();

  const canGiftBoost = !!superpowerStatus?.powers.some(
    p => p.key === 'deep_current' && p.unlocked && p.available,
  );
  const { showUserProfile, hideUserProfile } = useUserProfileSheet();

  const contentType = useMemo(() => resolveContentType(item), [item]);
  const postVideo = !!onBack && (contentType === "video" || contentType === "short");

  // --- Data derivation ---
  const stream = (item as any).stream;
  const streamInfo = (item as any).streamInfo || stream?.streamInfo;
  const tokenId = item.tokenId ?? (item as any).id ?? stream?.tokenId;
  const coAuthorState = useCoAuthorState(tokenId, item);
  // The HLS ladder when the post has one, else the MP4. The player and every
  // hand-off to the shorts viewer or post page key the native player on this
  // exact string (via postVideoUrl below). Downloads use postFileUrl: they
  // need the file.
  // A video carousel's slide plays its own file; everything else stays the post's.
  const playbackTokenId = (item as any).__playbackTokenId ?? tokenId;
  const videoPlaybackUrl = usePlaybackUrl({ tokenId: playbackTokenId, hlsUrl: item.hlsUrl });
  // Which post this card is showing. Everything the card remembers about a
  // post (open sheets, edits, a deletion) is held against this, so none of it
  // can follow the card onto a different post.
  const postKey = tokenId != null ? String(tokenId) : String((item as any).__listKey ?? (item as any)._id ?? "");
  const chainId = (item as any).chainId || 8453;

  const minterUser = item.minterUser;
  const displayName =
    minterUser?.displayName ||
    minterUser?.username ||
    minterUser?.address ||
    item.minterDisplayName ||
    item.minterUsername ||
    item.minter ||
    t("settings.unknown");
  const username = minterUser?.username || item.minterUsername || item.minter || "";
  const downloadVideo = useVideoDownload();
  const minterAddress = minterUser?.address || item.minter || item.owner || "";
  // Following belongs to the creator, not the post, so a follow made from
  // this card is held against the creator's address.
  const followKey = minterAddress ? minterAddress.toLowerCase() : postKey;
  // URL building and the "untitled" check are per-item, not per-render; a card
  // re-renders many times over its life (engagement ticks, visibility).
  const avatarSource = minterUser?.avatarImageUrl || item.minterAvatarUrl || "";
  const avatar = useMemo(() => getAvatarUrl(avatarSource), [avatarSource]);
  const hideBadge = !!minterUser?.hideBadgeAndBalance;
  const badgeImg = useMemo(
    () => (hideBadge ? null : getBadgeUrlFor(minterUser || item)),
    [hideBadge, minterUser, item],
  );

  const createdAt = item.createdAt || stream?.createdAt;
  const rawTitle = item.name || item.title || stream?.title || "";
  // Trimmed, because the Go Live flow mints its post with a single space for a
  // name when the broadcaster leaves the title empty. " " is truthy, so every
  // `title || fallback` on this card rendered that space instead of the
  // fallback — a live card whose caption was one blank character.
  const title = useMemo(() => {
    const trimmed = rawTitle.trim();
    return trimmed.toLowerCase() === "untitled" ? "" : trimmed;
  }, [rawTitle]);
  const description = item.description || stream?.description || "";
  const soundtrack = useMemo(() => parseSoundtrack(description), [description]);
  const hasSoundtrack = !!soundtrack;
  // A photo's song lives on the photo itself: a glass capsule on its bottom
  // edge that opens into a wave across it while playing.
  const [soundPlaying, setSoundPlaying] = useState(false);
  const isLive = contentType === "live";
  // Keep the API's zero authoritative. Falling through on zero can revive a
  // stale stream count and make the card disagree with the opened thread.
  const commentCount = useCommentCount(item.tokenId ?? item.id ?? stream?.tokenId, isLive
    ? Math.max(item.commentCount ?? stream?.commentCount ?? 0, (item as any).liveChatCount ?? 0)
    : (item.commentCount ?? (item as any).comments ?? stream?.commentCount ?? 0));
  // The canonical count, for EVERY post type — the API already folds the
  // signed-out and badge-weighted halves into totalViews and the web card
  // renders exactly this number. The old `|| peakViewers || stream.totalViews`
  // tail traded a real zero for a stream's audience figures, which measure
  // something else entirely (see the live chips below).
  const views = resolveViewCount(item);
  // Moves the moment this phone sends a tip, not on the next feed fetch.
  const totalTips = useSentTipTotal(tokenId, (item as any).totalTips || (item as any).tips || 0);
  const isAudioPost = contentType === "audio";
  const audioSource = audioPostSource(item);
  const isVideo = contentType === "video" || contentType === "short";
  const isShort = contentType === "short";

  const userAddress = user?.address || user?.walletAddress || "";
  // What one reaction from this viewer counts for — their badge multiplier.
  // A badge never buys a second reaction, only a heavier one.
  const voteWeight = useEngagementWeight();
  const isOwnerPost = !!(item as any).isOwner || (
    userAddress && minterAddress && userAddress.toLowerCase() === minterAddress.toLowerCase()
  );
  // A followers-only or direct post cannot be reposted, quoted, embedded or
  // sent in a message — each would hand it to people it was not written for.
  const isPublicPost = !item.visibility || item.visibility === "public";
  // Quiz on the post, and people tagged on its photos (riftn-backend
  // src/quiz, src/photo-tags). Tags change from this card's menu, so the card
  // holds its own copy once edited.
  const [quizAdded, setQuizAdded] = useState(false);
  const hasQuiz = !!(item as any).hasQuiz || quizAdded;
  const [showQuizEditor, setShowQuizEditor] = useState(false);
  const [tagsOverride, setTagsOverride] = useState<PhotoTag[] | null>(null);
  const photoTags: PhotoTag[] = tagsOverride ?? (Array.isArray((item as any).imageTags) ? (item as any).imageTags : []);
  const [showPhotoTagger, setShowPhotoTagger] = useState(false);
  const iAmTagged = !!userAddress && photoTags.some((tag) => tag.address?.toLowerCase() === userAddress.toLowerCase());

  // The shared frosted wallpaper (components/theme/CardFrost) is up: the card
  // paints its tint over that instead of over the sharp scene.
  const frosted = useCardFrost() && !!skin;
  const articleUi = useMemo(() => articleLook(theme), [theme]);
  // How far this card has to step out to span the screen. Worked out from the
  // width the list actually gives it, so a list with other padding still
  // lands edge to edge. The applied margin is added back before comparing, or
  // the measurement would chase its own correction.
  const [minimalGutter, setMinimalGutter] = useState(DEFAULT_LIST_GUTTER);
  const handleMinimalLayout = useCallback((e: LayoutChangeEvent) => {
    const listWidth = e.nativeEvent.layout.width - 2 * minimalGutter;
    const next = Math.max(0, Math.round((SCREEN_WIDTH - listWidth) / 2));
    if (Math.abs(next - minimalGutter) > 1) setMinimalGutter(next);
  }, [minimalGutter, SCREEN_WIDTH]);
  const [tabletColumnWidth, setTabletColumnWidth] = useState(0);
  const handleFeedLayout = useCallback((e: LayoutChangeEvent) => {
    const width = e.nativeEvent.layout.width;
    // 0 is a hidden pager page, not a column.
    if (width > 0 && SCREEN_WIDTH >= 560 && SCREEN_WIDTH <= 1366) setTabletColumnWidth(width);
    if (isMinimal && !immersive && !flat) handleMinimalLayout(e);
  }, [SCREEN_WIDTH, isMinimal, immersive, flat, handleMinimalLayout]);

  const [replacementImages, setReplacementImages] = useState<{ tokenId: string; imageUrls: string[] } | null>(null);
  // Only the owner can replace a post's images, so only the owner's own card
  // needs to hear about it; one listener per mounted card was the alternative.
  useEffect(() => {
    if (!isOwnerPost) return;
    const subscription = DeviceEventEmitter.addListener('post-images-replaced', (updated: { tokenId: string; imageUrls: string[] }) => {
      if (updated.tokenId === String(tokenId)) setReplacementImages(updated);
    });
    return () => subscription.remove();
  }, [tokenId, isOwnerPost]);
  const [replacementCover, setReplacementCover] = useState<{ tokenId: string; imageUrl: string } | null>(null);
  useEffect(() => {
    if (!isOwnerPost) return;
    const subscription = DeviceEventEmitter.addListener('post-cover-replaced', (updated: { tokenId: string; imageUrl: string }) => {
      if (updated.tokenId === String(tokenId)) setReplacementCover(updated);
    });
    return () => subscription.remove();
  }, [tokenId, isOwnerPost]);
  // --- Gallery images (for image posts) ---
  // Measured on a Galaxy S24+ with Android's frame log: a third of frames
  // janky on the home feed, every one of them a "slow bitmap upload". Two
  // sizing mistakes fed it. The gallery asked for 640pt, which on a 3x screen
  // snaps to a 2048px-wide image for a card a third of that; and the
  // single-image path passed no width at all, which `cdnImage` treats as "no
  // transform" — the original upload, tens of megapixels, decoded and pushed
  // to the GPU in the middle of a fling. Both now ask for the card's width.
  const rawImageUrls = useMemo<string[]>(
    () =>
      replacementImages?.tokenId === String(tokenId)
        ? replacementImages.imageUrls
        : Array.isArray(item.imageUrls)
          ? item.imageUrls
          : [],
    [item, tokenId, replacementImages],
  );
  const galleryImages = useMemo(() => {
    if (rawImageUrls.length > 0) return buildFeedImageUrls(rawImageUrls, FETCH_WIDTH);
    const single = getImageUrl(item.imageUrl || item.thumbnailUrl || "", FETCH_WIDTH);
    return single ? [single] : [];
  }, [item, rawImageUrls, IMAGE_WIDTH]);
  // A locked post shows its picture blurred. Blurring a full-width image
  // costs the same decode and upload as showing it; blurring a thumbnail
  // looks identical under a 20px blur and is a fraction of the work. It also
  // means the phone never holds the full-resolution picture of a paywalled
  // post it has not paid for.
  const lockedPreviewUri = useMemo(() => {
    if (rawImageUrls.length > 0) return buildFeedImageUrls([rawImageUrls[0]], LOCKED_PREVIEW_WIDTH)[0];
    return getImageUrl(item.imageUrl || item.thumbnailUrl || "", LOCKED_PREVIEW_WIDTH) || galleryImages[0];
  }, [item, rawImageUrls, galleryImages]);
  const hasImages = galleryImages.length > 0;
  // A post that is only words: its text is the post, so a double tap on the
  // text likes it the way a double tap on a photo does. Captions under media
  // open on the first tap; the media above them takes the double tap.
  const textOnly = !isVideo && !isLive && !hasImages && contentType !== "audio";
  const postImage = contentType === "image" && hasImages;
  const hasMultipleImages = galleryImages.length > 1;

  // --- Video/Live thumbnail ---
  // Every branch is sized to IMAGE_WIDTH — the card's real content width, which
  // is also what the thumbnail renders into. This is a poster frame behind a
  // play button, never something the user zooms into, so it does not need the
  // original: the fullscreen player fetches the video itself.
  const thumbnail = useMemo(() => {
    if (isLive) {
      const thumb = stream?.thumbnail;
      if (thumb) {
        const abs = thumb.startsWith("http") ? thumb : `${env.CDN_BASE_URL}/${thumb}`;
        return cdnImage(abs, { width: FETCH_WIDTH });
      }
      const itemThumb = item.imageUrl || item.thumbnailUrl;
      if (itemThumb) {
        const abs = itemThumb.startsWith("http")
          ? itemThumb
          : `${env.CDN_BASE_URL}/${itemThumb}`;
        return cdnImage(abs, { width: FETCH_WIDTH });
      }
      // Neither the post nor the stream carries a picture. Livepeer renders a
      // poster for a running broadcast — the closest thing to a recent
      // screenshot available without one. The self-hosted ingest renders none
      // and an ended stream's poster 404s, so both fall through to whatever
      // the post itself can offer.
      const liveNow = String(stream?.status ?? (item as any).status ?? "").toLowerCase();
      if (liveNow === "live" || liveNow === "paused") {
        const poster = liveThumbnailFor(stream as any);
        if (poster) return poster;
      }
      // resolveThumbnail answers with the SENTINEL "default-banner" — not a
      // URL — when a post carries no picture at all. It reads as a thumbnail to
      // every `typeof === string` check downstream, so a live post with no
      // cover (the norm: the self-hosted ingest renders none and the token
      // carries no image) handed that string to <Image>, which throws
      // "no scheme was found for default-banner" and paints nothing. The card
      // was then a flat grey slab: the poster was "present" so neither the
      // preview's placeholder nor the fallback below could run.
      const resolved = resolveThumbnail(item as any, FETCH_WIDTH);
      return resolved === DEFAULT_BANNER_SENTINEL ? "" : resolved;
    }
    if (isVideo) {
      // A cover just changed from Edit Post, before the feed refetches.
      if (replacementCover?.tokenId === String(tokenId)) return cdnImage(`${env.CDN_BASE_URL}/${replacementCover.imageUrl}`, { width: FETCH_WIDTH });
      if (isShort) {
        // A changed cover sits on its own key; read it rather than the id-built one.
        if (item.imageUrl?.startsWith("shorts/")) return cdnImage(`${env.CDN_BASE_URL}/${item.imageUrl}`, { width: FETCH_WIDTH });
        return getShortsThumbnailUrl(tokenId, FETCH_WIDTH) || "";
      }
      const rawThumb =
        (item as any).thumbnail ||
        stream?.thumbnail ||
        item.thumbnailUrl ||
        item.imageUrl ||
        "";
      return getImageUrl(rawThumb, FETCH_WIDTH);
    }
    return "";
  }, [item, stream, isLive, isVideo, isShort, tokenId, IMAGE_WIDTH, replacementCover]);

  const [failedLiveThumbnail, setFailedLiveThumbnail] = useState<string | null>(null);
  const hasThumb = typeof thumbnail === "string" && thumbnail.trim().length > 0
    && (!isLive || thumbnail !== failedLiveThumbnail);
  const liveDurationSec = isLive ? replayDurationSec(stream) : undefined;
  const durationSeconds = (item as any).videoDuration || liveDurationSec;
  const duration = durationSeconds ? secondsToHMMSS(durationSeconds) : undefined;

  // --- Monetization badges ---
  const isPayPerView = streamInfo?.isPayPerView;
  const payPerViewAmount = streamInfo?.payPerViewAmount || 0;
  const payPerViewTokenSymbol = streamInfo?.payPerViewTokenSymbol || "DHB";
  // PPV payment chain — Solana posts pay in SOL/SPL (#41)
  const payPerViewChainId = Array.isArray(streamInfo?.payPerViewChainIds)
    ? streamInfo?.payPerViewChainIds[0]
    : streamInfo?.payPerViewChainIds;

  // PPV sales count — fetch once for owner's own PPV posts
  const [ppvSalesCount, setPpvSalesCount] = useKeyedState<number | null>(postKey, null);
  useEffect(() => {
    if (!isOwnerPost || !isPayPerView || !tokenId) return;
    let cancelled = false;
    getPpvSalesCount(tokenId).then(r => { if (!cancelled) setPpvSalesCount(r.salesCount); }).catch(() => {});
    return () => { cancelled = true; };
  }, [isOwnerPost, isPayPerView, tokenId, setPpvSalesCount]);
  const isLocked = isHoldGated(streamInfo?.isLockContent, streamInfo?.lockAmount ?? streamInfo?.lockContentAmount);
  const lockContentAmount = streamInfo?.lockAmount || streamInfo?.lockContentAmount || 0;
  const lockContentTokenSymbol = streamInfo?.lockContentTokenSymbol || "DHB";
  const isBounty = !!(streamInfo?.isAddBounty || (item as any).is_w2e);
  const bountyAmount = streamInfo?.addBountyAmount || 0;
  const bountyTokenSymbol = streamInfo?.addBountyTokenSymbol || "DHB";

  // --- Stream status ---
  //
  // Two different `status` fields collide on a live post. The item's is its
  // MINT status ("signed"/"minted"), the stream's is the broadcast's
  // ("LIVE"/"OFFLINE"/"SCHEDULED"). Reading the item's first meant a live post
  // always answered "minted": no badge (StatusBadge knows no such status) and
  // never live. The stream's own status wins wherever there is one.
  //
  // Case-folded before comparing, because the API answers in upper case while
  // this check was written in lower — so `isCurrentlyLive` was false even for a
  // stream that was running.
  const rawStatus: string | undefined = stream?.status || (item as any).status;
  // The room can end a broadcast while its card is on screen; the post the
  // card holds still says LIVE until the feed refetches.
  const [endedInPlace, setEndedInPlace] = useKeyedState(postKey, false);
  const onLiveEnded = useCallback(() => setEndedInPlace(true), [setEndedInPlace]);
  const status = endedInPlace ? "ENDED" : rawStatus ? rawStatus.toUpperCase() : undefined;
  const isCurrentlyLive = !endedInPlace && isStreamLive(stream, status === "LIVE" || status === "PAUSED");
  const liveReactionStreamId = isLive ? stream?._id || stream?.streamId || stream?.id : undefined;
  // The core namespace specifically: the shared flag is also true when only
  // the DM socket is up, which would send the reaction nowhere. Read at tap
  // time through the getter, not subscribed: the status half of the socket
  // context changes on every reconnect — every return from the background on
  // Android — and every mounted card re-rendered for it.
  const { emitAuthed: emitLiveReaction, isCoreConnected: isReactionSocketConnected } = useWebSocketApi();
  // The viewer's own floating reaction, played on tap rather than waiting on
  // the room echo — see LiveFeedReactionFlow's `self`.
  const [selfLiveReaction, setSelfLiveReaction] = useKeyedState<SelfReaction | null>(postKey, null);
  const selfLiveReactionNonce = useRef(0);

  // HLS ladder for the in-card preview. Derived from the playbackId the same
  // way the post page does it — `playbackUrl` off the API is usually absent
  // for a self-hosted stream.
  const livePreviewUrl = useMemo(() => {
    if (!isLive) return null;
    const url = hlsUrlFor(stream as any);
    // The card often builds the shared player the viewer later takes over, so
    // a big event's deep buffer has to be known here, before it exists.
    markBigEventLive(url, isBigEvent(stream as any));
    return url;
  }, [isLive, stream]);

  // A finished stream leaves a plain mp4 replay on the CDN once its capture
  // reports ready, and the HLS ladder above is dead the moment ingest stops.
  // So a past live plays its replay in the card where a running one plays its
  // stream — otherwise every ended stream is a poster with nothing behind it.
  // The capture lands minutes after the end. Until then the card says so,
  // then swaps the replay in place. See hooks/useLiveReplay.
  const replay = useLiveReplay({
    tokenId: isLive ? tokenId : undefined,
    stream,
    ended: isLive && !isCurrentlyLive,
    liveUrls: [livePreviewUrl ?? undefined, (stream as any)?.playbackUrl],
  });
  const replayUrl = replay?.phase === "ready" ? replay.url : undefined;
  const replayStateLabel = replayLabel(replay?.phase, t);
  const replayKey = !isCurrentlyLive && replayUrl ? replayUrl : undefined;
  const livePlayableUrl = isCurrentlyLive ? livePreviewUrl : replayUrl || null;
  const posterAspect = useMediaAspect(replayKey && hasThumb ? thumbnail : undefined, replayKey, THIN_MIN_RATIO);
  const [streamSize, setStreamSize] = useState<{ url: string; ratio: number }>();
  const onStreamAspect = useCallback((url: string, ratio: number) => {
    if (url === replayKey) rememberVideoAspect(url, ratio);
    setStreamSize(previous => previous?.url === url && previous.ratio === ratio ? previous : { url, ratio });
  }, [replayKey]);
  // A live card takes the shape of the broadcast's last captured frame, so it
  // does not grow under the reader once the preview starts playing.
  const liveFrame = isCurrentlyLive ? liveFrameSize((stream as any)?._id, stream, { width: 0, height: 0 }) : null;
  const liveFrameRatio = liveFrame?.width ? liveFrame.width / liveFrame.height : null;
  // Cache the real recording shape for reuse without resizing a replay
  // under the reader. A broadcast can still rotate while it is on air.
  const streamRatio = streamSize && streamSize.url === livePlayableUrl
    ? streamSize.ratio : replayKey ? knownVideoAspect(replayKey) ?? replayRatio(stream) : liveFrameRatio;
  const measuredStreamAspect = streamRatio == null ? null : clampAspect(streamRatio, THIN_MIN_RATIO);
  const streamAspect = useFeedFrameAspect(`${replayKey ? "replay" : "live"}:${tokenId ?? livePlayableUrl}`,
    measuredStreamAspect ?? posterAspect, isVisible, !!livePlayableUrl && !fullContent && !immersive, measuredStreamAspect, !!replayKey);

  // --- Live stats ---
  // An audience, not a view count, and the two stream fields mean the opposite
  // of what this card assumed: `peakViewers` IS the high-water mark, while the
  // stream's own `totalViews` counts JOINS — one viewer whose connection drops
  // and returns three times makes it 3. See libs/viewers.util. So the row was
  // printing the peak under "watching now" and a reconnect tally under "Peak".
  const [observedPeak, setObservedPeak] = useKeyedState(postKey, 0);
  const peakAudience = Math.max(seedViewerStats(stream).peakViewers, observedPeak);
  const onLiveViewerCount = useCallback((count: number) => setObservedPeak(peak => Math.max(peak, count)), [setObservedPeak]);
  // Same grey as the view count beside it; META_TEXT's hex gets lifted to white on dark themes.
  const metaGrey = useMetaGrey();
  const liveLikes = stream?.likes || item.likes || 0;

  // --- Access info (for navigation) ---
  const accessInfo = useStreamAccessInfo(item as any);

  // Derive actual gating state from computed access (accounts for ownership and unlock status)
  const streamStatus = accessInfo?.streamStatus;
  const isServerLockedPPV = !!streamStatus?.isLockedWithPPV;
  const isActuallyLockedHoldings = !!streamStatus?.isLockedWithLockContent;
  // Same server verdict, different question: subscribe to this creator.
  const isActuallySubGated = !!streamStatus?.isLockedWithSubscription;
  // Price for the subscriber wall: tokens with the dollar value under it. The
  // App Store build names no prices for digital goods, so it keeps "Subscribe to".
  const subQuote = isActuallySubGated && DIGITAL_PURCHASES_ENABLED
    ? cheapestSubscriberQuote((item as any).plansDetails)
    : undefined;

  // --- Interactive state ---
  const engagementKey = engagementKeyOf(item);
  // Read straight from the shared overlay instead of local useState. This is
  // what makes a like survive the row being recycled or the screen being left
  // and re-entered, and what keeps the six feed lists HomeScreen mounts over
  // the same posts in agreement without a refetch. Writes go through
  // applyEngagement in the handlers below, which re-renders every mounted card
  // for that post. See libs/engagementCache.ts.
  const {
    isLiked: liked,
    isDisliked: disliked,
    isSaved: saved,
    isReposted: reposted,
    likeCount,
    dislikeCount,
    repostCount,
    myReaction,
    reactionCounts,
  } = useEngagement(item);

  // Share counter = reposts + link copies. The copies come from Supabase
  // (batched to one request per feed page); the floor is the copies made this
  // session, so the number moves on the tap rather than on the next refetch.
  const { data: linkCopyCount = 0 } = usePostLinkCopyCount(tokenId);
  const linkCopyFloor = useLinkCopyFloor(tokenId);
  const shareCount = repostCount + Math.max(linkCopyCount, linkCopyFloor);
  const trackLinkCopy = useTrackPostLinkCopy();
  // Which sheet is open, held against the post it was opened for. Several of
  // these open late (after a save resolves, after sign-in), and a card handed
  // another post in the meantime must not open them there.
  //
  // The common sheets keep their open state in CardSheets, not here: opening
  // one as card state re-rendered this whole card (~40ms on a Galaxy S24+)
  // before the sheet could start to slide in.
  const sheetControl = useRef<CardSheetControl | null>(null);
  const setSheet = useCallback(
    (sheet: CardSheet, open: boolean) => sheetControl.current?.(postKey, sheet, open),
    [postKey],
  );
  const setShowShareSheet = useCallback((open: boolean) => setSheet("share", open), [setSheet]);
  const setShowComments = useCallback((open: boolean) => setSheet("comments", open), [setSheet]);
  const setShowReactionInfo = useCallback((open: boolean) => setSheet("reactionInfo", open), [setSheet]);
  // Your own post's stats, from the pill on its view count. Not for lives.
  const setShowStats = useCallback((open: boolean) => setSheet("stats", open), [setSheet]);
  const openStats = useMemo(
    () => (isOwnerPost && !isLive && tokenId != null ? () => setShowStats(true) : undefined),
    [isOwnerPost, isLive, tokenId, setShowStats],
  );
  const setShowOptionsMenu = useCallback((open: boolean) => setSheet("options", open), [setSheet]);
  const setShowTipModal = useCallback((open: boolean) => setSheet("tip", open), [setSheet]);
  const [showPPVModal, setShowPPVModal] = useKeyedState(postKey, false);
  // A paid photo post plays its reveal over the gate before the card opens.
  const [revealKind, setRevealKind] = useKeyedState<UnlockRevealKind | null>(postKey, null);
  const [showBountyModal, setShowBountyModal] = useKeyedState(postKey, false);
  const setShowAISheet = useCallback((open: boolean) => setSheet("ai", open), [setSheet]);
  const setShowAddToFolder = useCallback((open: boolean) => setSheet("addToFolder", open), [setSheet]);
  const setShowShareToDm = useCallback((open: boolean) => setSheet("shareToDm", open), [setSheet]);
  const setShowBoost = useCallback((open: boolean) => setSheet("boost", open), [setSheet]);
  const [activeCashtag, setActiveCashtag] = useKeyedState<string | null>(postKey, null);
  // Read from the session store, never kept here: a card recycled out of the
  // FlatList window does not re-lock a post the viewer just paid for, and a
  // card handed another post never carries this one's unlock onto it.
  const ppvUnlocked = useTokenUnlocked(tokenId);
  // Local unlock overrides server PPV state after successful payment
  const isActuallyLockedPPV = isServerLockedPPV && !ppvUnlocked;
  const isActuallyComboLocked = isActuallyLockedPPV && isActuallyLockedHoldings;
  const isActuallyGated = isActuallyLockedPPV || isActuallyLockedHoldings || isActuallySubGated;
  // A gated post's file is private: once the viewer is through the gate it
  // plays from a signed URL the API hands out. A locked viewer never asks.
  const requiresVideoAccess = isVideo && !isLive && videoNeedsAccess(item as any);
  const videoAccess = useVideoAccess(playbackTokenId, requiresVideoAccess && !isActuallyGated, userAddress);
  // What the player loads: the signed file for a gated post, otherwise the
  // HLS ladder when the post has one. postFileUrl is always a real file, for
  // the download and the rotation probe.
  const postFileUrl = requiresVideoAccess ? videoAccess.data?.url : getVideoUrl(tokenId);
  const postVideoUrl = requiresVideoAccess ? videoAccess.data?.url : videoPlaybackUrl;
  const refetchVideoAccess = videoAccess.refetch;
  const onVideoPlaybackFailed = useCallback(() => {
    if (videoAccess.data?.private && isVideoAccessExpiring(videoAccess.data)) void refetchVideoAccess();
  }, [videoAccess.data, refetchVideoAccess]);
  const soundtrackOnMedia = hasSoundtrack && !isActuallyGated && hasImages
    && contentType !== "live" && contentType !== "short" && contentType !== "video" && contentType !== "audio";
  // The owner's edits from the options menu, laid over the post's own fields
  // so a change shows on this card without waiting for the feed to refetch.
  // Only the fields actually edited are held; everything else keeps reading
  // the post, so a refetch still lands.
  const [edits, setEdits] = useKeyedState<PostEdits>(postKey, NO_EDITS);
  const postLayout = edits.layout !== undefined ? edits.layout : item.layout;
  // Re-rating a post from its own options menu takes effect at once.
  const localContentRating: string | undefined = edits.contentRating ?? (item as any).contentRating;
  // Same for the Kids Mode marking, so taking it off re-opens the comment box
  // on this card without a refetch.
  const localForKids = edits.forKids ?? !!(item as any).forKids;
  // Same for the Shop board, so adding or clearing links shows on this card
  // immediately.
  const localShopLinks = edits.shopLinks;
  const localShopListingCount = edits.shopListingCount;
  // Independent of the monetisation gates above: a post can be both mature and
  // pay-per-view, and the creator's own post is warned about too — the warning
  // is for whoever is holding the phone.
  const matureGate = useMatureGate(localContentRating, postKey);
  const rawContentWarning = useContentWarning(edits.spoilerText ?? item.spoilerText, postKey);
  const canDownloadImage = postImage && !isActuallyGated && (!isBounty || isOwnerPost) && !matureGate.isGated && !rawContentWarning.hidden;
  // Copy image / video in the hold menu: the same open-post rule as Download.
  // A video copies its file link (no phone clipboard holds a video); a
  // private or paid one is left out so its file never gets passed around.
  const copyMediaRow = useMemo<CopyMediaRow | undefined>(() => {
    if (canDownloadImage) {
      const first = cdnImageSource(galleryImages[0] || "");
      return {
        kind: /\.gif(?:$|[?#])/i.test(first) ? "gif" : "image",
        url: () => cdnImageSource(galleryImages[Math.min(galleryIndex(String(tokenId)), galleryImages.length - 1)] || ""),
      };
    }
    if (isVideo && !isLive && !requiresVideoAccess && !isActuallyGated && !matureGate.isGated && !rawContentWarning.hidden && postFileUrl) {
      return { kind: "video", url: () => postFileUrl };
    }
    return undefined;
  }, [canDownloadImage, galleryImages, tokenId, isVideo, isLive, requiresVideoAccess, isActuallyGated, matureGate.isGated, rawContentWarning.hidden, postFileUrl]);
  const isHidden = edits.hidden ?? !!(item as any).isHidden;
  const [follow, setFollow] = useKeyedState<{ following: boolean; pending: boolean } | null>(followKey, null);
  const isFollowingCreator = follow ? follow.following : !!(item as any).isFollowing;
  const isFollowReqPending = follow ? follow.pending : !!(item as any).isFollowRequestPending;
  const localTitle = edits.name ?? title;
  const localDescription = edits.description ?? description;
  const localArticleBody = edits.articleBody ?? item.articleBody;
  const localCommentsDisabled = edits.commentsDisabled ?? !!(item as any).commentsDisabled;
  const localCategories = edits.category ?? item.category ?? NO_CATEGORIES;
  // A Music video post shows as "Listening on Riftn" on the viewer's profile while it plays with sound.
  const musicVideoListen = useMemo(
    () => (localCategories.some((c: string) => String(c).toLowerCase() === 'music')
      ? { title: localTitle || '', artist: displayName, artwork: thumbnail || undefined }
      : undefined),
    [localCategories, localTitle, displayName, thumbnail],
  );

  const hiddenByStorefront = isPostHiddenByStorefront(DIGITAL_PURCHASES_ENABLED, accessInfo, isBounty, ppvUnlocked, TOKEN_SPENDING_ENABLED);
  const canReadArticle = (isOwnerPost || (!isLocked && (!streamInfo?.isPayPerView || ppvUnlocked) && !isActuallySubGated));
  // A post still behind a paywall sells the post, not the file on it; the server refuses it too.
  const postFile = item.postFile && !isLive && (isOwnerPost || (canReadArticle && !hiddenByStorefront)) ? item.postFile : null;
  const readerOpen = fullContent || (stageProp && (immersive || flat));
  const account = isSignedIn ? userAddress : '';
  const restrictions = localArticleBody ? articleRestrictions(item) : undefined;
  const access = localArticleBody ? articleAccess(restrictions, edits.visibility ?? item.visibility, localContentRating,
    !canReadArticle || isActuallyGated || isHidden || hiddenByStorefront || !!menuHost ||
      matureGate.isGated || rawContentWarning.hidden || (!!restrictions?.paid && !isOwnerPost && !ppvUnlocked),
    !!(isLocked || isPayPerView || isServerLockedPPV)) : null;
  const readableBody = readerOpen && access?.readable ? localArticleBody : undefined;
  const article = useMemo(() => readableBody ? articleTranslation(readableBody) : null, [readableBody]);
  const accessKey = access?.key;
  const scope = access ? JSON.stringify([postKey, account, access.key]) : postKey;
  const translationTexts = useMemo(() => ({
    title: access?.readable === false ? '' : localTitle || '',
    description: access?.readable === false ? '' : localDescription || '',
    ...(article?.text && { article: article.text }),
    // The creator's warning line translates with the post, so a reader sees
    // the warning in their own language before deciding to open it.
    spoiler: rawContentWarning.text,
  }), [localTitle, localDescription, article, access?.readable, rawContentWarning.text]);
  const { isTranslated, translatedTexts, isLoading: translating, handleTranslate, handleShowOriginal, shouldShow: showTranslate, sourceLang: translationSourceLang } =
    useTranslation(translationTexts, article ? null : item.detectedLanguage, !access, access?.isPublic ?? true, scope);
  useEffect(() => {
    if (accessKey && takeArticleTranslation(postKey, account, accessKey, readerOpen) && article) handleTranslate();
  }, [postKey, account, accessKey, readerOpen, article, handleTranslate]);
  const articleBody = useMemo(() => isTranslated && article && translatedTexts.article
    ? article.restore(translatedTexts.article).body : localArticleBody,
  [isTranslated, article, translatedTexts.article, localArticleBody]);
  const contentWarning = useMemo(() => (
    isTranslated && translatedTexts.spoiler
      ? { ...rawContentWarning, text: translatedTexts.spoiler }
      : rawContentWarning
  ), [rawContentWarning, isTranslated, translatedTexts.spoiler]);
  // Riftn links in the caption become entity cards, and the URLs that became
  // cards come out of the text — the same contract the DM, comment and
  // community-chat surfaces already follow, and the same one web's PostCard
  // uses. Without this the feed was the one surface where a stage, community
  // or shop link stayed a bare URL that opened the in-app browser.
  //
  // Run on the text actually being displayed, not the original: a translation
  // that mangled a URL then keeps it as visible text rather than dropping it
  // for a card that never renders.
  const captionText = (isTranslated ? translatedTexts.description : localDescription) || '';
  const dehubLinks = useMemo(
    () => findDehubLinks(captionText).slice(0, MAX_CARDS_PER_MESSAGE),
    [captionText],
  );
  const captionWithoutLinks = useMemo(
    () => stripDehubLinkMatches(captionText, dehubLinks),
    [captionText, dehubLinks],
  );
  // Market references get the same treatment, and in this order: the entity pass
  // claims whole URLs first, so a dehub.io link carrying a hex id cannot also
  // read as a contract address. Tickers stay in the caption; addresses come out.
  // None at all when the poster closed the card: no card, and an address they
  // pasted stays in the caption.
  const assetRefs = useMemo(
    () => (item?.hideAssetCards ? [] : findAssetRefs(captionWithoutLinks).slice(0, MAX_ASSET_CARDS_PER_MESSAGE)),
    [captionWithoutLinks, item?.hideAssetCards],
  );
  const displayCaption = useMemo(
    () => stripAssetRefs(captionWithoutLinks, assetRefs),
    [captionWithoutLinks, assetRefs],
  );

  const { isLoading: imgTranslating, error: imgTranslateError, result: imgTranslateResult, pages: imgTranslatePages, translateImage, translateImages, clearResult: clearImgResult } =
    useImageTranslation();
  const [showImgTranslationSheet, setShowImgTranslationSheet] = useKeyedState(postKey, false);
  const [isDeleted, setIsDeleted] = useKeyedState(postKey, false);

  // --- Handlers ---
  const scrubBoundary = useFeedScrubBoundary();
  const handleUserPress = useCallback(() => {
    if (scrubBoundary.claimed.value) return;
    const id = username || minterAddress;
    if (!id) return;
    reportPostEvent(tokenId, "profile");
    showUserProfile(id);
  }, [username, minterAddress, showUserProfile, scrubBoundary.claimed, tokenId]);

  // A subscriber gate is opened by subscribing, so send them where the plans
  // are sold rather than to the post they cannot read.
  const handleSubscribePress = useCallback(() => {
    const id = username || minterAddress;
    if (!id) return;
    showUserProfile(id, DIGITAL_PURCHASES_ENABLED ? { source: "subscription-gate" } : undefined);
  }, [username, minterAddress, showUserProfile]);

  // Stable handlers so the memo'd header, caption and action bar keep their
  // bail-outs; an inline arrow here re-rendered all three on every card render.
  // The keyed setters change with the post, so every handler that calls one
  // lists it; a stale one would write under the previous post's key and the
  // sheet would never open on this one.
  const handleBoostPress = useCallback(() => setShowBoost(true), [setShowBoost]);
  // A paid boost slot marks itself: lit corner bolt and "Boosted" by the time.
  // It must say so in words, or a paid post reads as organic reach.
  const isBoosted = !!(item as any).__boosted;
  const goToSuperPowers = useCallback(() => navigation.navigate(ScreenNames.SuperPowers), [navigation]);
  // Tapping a video's song chip starts a new post with the same song.
  const openSoundtrackComposer = useCallback(() => {
    if (!soundtrack?.url) return;
    const sound = attachedSoundFrom(soundtrack);
    requireAuth?.(() => navigation.navigate(ScreenNames.Upload as never, { sound } as never));
  }, [soundtrack, requireAuth, navigation]);
  const handleShowReactionInfo = useCallback(() => setShowReactionInfo(true), [setShowReactionInfo]);
  const postDate = useMemo(() => parsePostTimestamp(createdAt), [createdAt]);
  const timeAgo = useMemo(() => formatPostAge(postDate, i18n.language, t), [postDate, i18n.language, t]);
  const warmPost = useCallback(() => {
    if (disablePress || isLive || isVideo || tokenId == null) return;
    seedPostDetail(tokenId, item);
    warmRequest(`nft:${tokenId}`, () => getNFT(tokenId));
  }, [disablePress, isLive, isVideo, tokenId, item]);

  // Hold-gated posts open the gate sheet, which can re-check balances.
  const [showHoldGate, setShowHoldGate] = useState(false);
  const openHoldGate = useCallback(() => {
    if (scrubBoundary.claimed.value) return;
    setShowHoldGate(true);
  }, [scrubBoundary]);
  const closeHoldGate = useCallback(() => setShowHoldGate(false), []);

  // A warned video opens in the shorts viewer too, which keeps the warning on
  // the clip until it is opened (WarningShortSlide); opened here, it is not
  // asked again there.
  const watchPage = !skin && opensWatchPage(theme, contentType, storedVideoAspect(item.videoInfo));
  const videoViewerReady = canOpenPostVideoViewer(item as any, isActuallyGated || matureGate.isGated);
  const { reveal: revealContentWarning } = contentWarning;
  const openContentWarning = useCallback(() => {
    markContentWarningSeen(tokenId);
    revealContentWarning();
  }, [tokenId, revealContentWarning]);
  useWarmVideoViewer(!watchPage && isVisible && isVideo && videoViewerReady);
  const cardPicture = useRef(emptyCardPicture());
  const livePictureRef = useRef<View>(null);
  const handleVideoViewerPress = useCallback(() => {
    if (!videoViewerReady || tokenId == null || scrubBoundary.claimed.value) return;
    if (localContentRating === 'mature') markMatureOpened(tokenId);
    if (postVideoUrl) preparePostMediaNavigation(postVideoUrl, { replayEndingVideo: true });
    if (!profileFeed) warmShortsFeed(isSignedIn);
    const open = (from?: OpenFrom) => {
      if (from?.showing) holdOpeningVideo(postVideoUrl);
      onBeforeNavigate?.();
      hideUserProfile();
      const params = postVideoViewerParams(item, tokenId, thumbnail, noteProfileFeedOpen(profileFeed, tokenId));
      // Under a profile that is still leaving, or behind a warning, there is no picture to grow.
      const covered = isProfileCovering() || localContentRating === 'mature' || !!String((item as any).spoilerText ?? '').trim();
      navigation.navigate(ScreenNames.ShortsViewer, from && !covered ? { ...params, from } : params);
    };
    measureCardPicture(cardPicture.current, open);
  }, [videoViewerReady, tokenId, localContentRating, postVideoUrl, onBeforeNavigate, hideUserProfile, navigation, item, thumbnail, scrubBoundary.claimed, profileFeed, isSignedIn]);

  const openLive = useCallback(() => {
    const target = isOwnerPost && stream?.provider !== "external" ? ScreenNames.LiveProducer : ScreenNames.LiveViewer;
    const streamId = stream?._id || stream?.id || (item as any)._id;
    // The room opens on the picture this card is showing.
    const aspect = thumbnail ? getMeasuredMediaAspect(thumbnail) ?? streamAspect : null;
    measureCardPicture({ frame: livePictureRef.current, radius: 0, bottom: 0, cover: { aspect, fit: "cover" } }, (from) =>
      navigation.navigate(target as never, {
        isLive: isCurrentlyLive,
        nft: item,
        accessInfo,
        streamId,
        tokenId,
        ...(thumbnail ? { poster: thumbnail } : {}),
        ...(from && thumbnail ? { card: { ...from, picture: thumbnail } } : {}),
      } as never));
  }, [isOwnerPost, stream, item, navigation, isCurrentlyLive, accessInfo, tokenId, thumbnail, streamAspect]);

  // `toViewer`: a tap on the picture of a video goes straight to the player;
  // a tap on its caption opens the post page, like every other kind of post.
  const openPost = useCallback((toViewer: boolean) => {
    if (scrubBoundary.claimed.value) return;
    if (disablePress) return;
    if (toViewer && isVideo && !isLive && videoViewerReady) {
      handleVideoViewerPress();
      return;
    }
    const leave = () => {
      if (postVideoUrl) preparePostMediaNavigation(postVideoUrl);
      if (audioSource) preparePostMediaNavigation(getAudioUrl(audioSource));
      if (soundtrack?.url) preparePostMediaNavigation(soundtrack.url);
      onBeforeNavigate?.();
      hideUserProfile();
      if (isLive) {
        openLive();
      } else if (tokenId != null) {
        // Hand the detail screen this card's post to paint at once, and start
        // its fetch now rather than after the new screen has rendered.
        if (accessKey) openArticleTranslation(postKey, account, accessKey, isTranslated && !readerOpen);
        seedPostDetail(tokenId, item);
        warmRequest(`nft:${tokenId}`, () => getNFT(tokenId));
        noteProfileFeedOpen(profileFeed, tokenId);
        // Text, image and audio posts open in place on Home, under the same
        // logo bar and pill; video keeps its own page.
        if (!isVideo && openPostInFeedHost(tokenId)) return;
        navigation.navigate(ScreenNames.FeedDetail, { postId: String(tokenId) });
      }
    };
    // A playing clip moves over to the post page, which opens on the frame
    // the card was showing instead of the cover.
    const clip = isVideo && !isLive ? cardPicture.current.clip : undefined;
    if (clip?.showing && postVideoUrl) void openOnFrame(postVideoUrl, () => copyVideoFrame(clip.view), leave);
    else leave();
  }, [
    disablePress, isLive, isVideo, videoViewerReady, handleVideoViewerPress, openLive, item, tokenId, postVideoUrl, audioSource,
    navigation, hideUserProfile, onBeforeNavigate, soundtrack, scrubBoundary.claimed, profileFeed, accessKey, postKey, account, readerOpen, isTranslated,
  ]);

  const handleCardPress = useCallback(() => openPost(!watchPage), [openPost, watchPage]);
  // Filled by the caption: a cut-off caption spends the first tap opening the
  // rest of its text, and only the next one leaves for the post.
  const captionTapExpand = useRef<(() => boolean) | null>(null);
  const handleCaptionPress = useCallback(() => {
    if (captionTapExpand.current?.()) return;
    openPost(false);
  }, [openPost]);

  // The post page turns the card's tap off, since it would only open the page
  // it is on. The live viewer is another screen, so the live picture still
  // opens it: on a live's own post page the playing stream was the one thing
  // that did nothing when tapped.
  const handleLivePicturePress = useCallback(() => {
    if (!disablePress) {
      handleCardPress();
      return;
    }
    if (scrubBoundary.claimed.value) return;
    onBeforeNavigate?.();
    hideUserProfile();
    openLive();
  }, [disablePress, handleCardPress, scrubBoundary.claimed, onBeforeNavigate, hideUserProfile, openLive]);

  // The photo viewer shows this post's author, caption and action bar over
  // the picture; it reads them from here (libs/photoViewerPost).
  const photoViewerKey = useMemo(() => nextPhotoViewerKey(), []);
  const photoViewerPostRef = useRef<() => PhotoViewerPost | null>(() => null);
  useEffect(() => registerPhotoViewerHost(photoViewerKey, () => photoViewerPostRef.current()), [photoViewerKey]);
  useEffect(() => {
    pingPhotoViewerHost(photoViewerKey);
  });

  const handleImagePress = useCallback((index: number = 0) => {
    if (!hasImages) return;
    // Only photos with a song continue in the shorts viewer; plain photos open the image viewer.
    if (soundtrack?.url && !isActuallyGated && !matureGate.isGated && tokenId != null) {
      rememberGalleryIndex(String(tokenId), index);
      onBeforeNavigate?.();
      hideUserProfile();
      navigation.navigate(ScreenNames.ShortsViewer, {
        initialIndex: 0,
        initialItems: [{ ...item, postType: 'feed-images', imageUrls: galleryImages }],
        initialThumbnail: galleryImages[index],
        feedParams: { brainrot: true, fromId: String(tokenId) },
      });
      return;
    }
    if (soundtrack?.url) preparePostMediaNavigation(soundtrack.url);
    // Dismiss the profile sheet first, otherwise the viewer opens behind it.
    onBeforeNavigate?.();
    hideUserProfile();
    navigation.navigate(ScreenNames.ImageViewer, {
      images: galleryImages,
      galleryKey: String(tokenId),
      initialIndex: index,
      allowDownload: canDownloadImage,
      soundtrack: !isActuallyGated && !matureGate.isGated ? soundtrack : undefined,
      postKey: tokenId != null ? photoViewerKey : undefined,
    });
  }, [navigation, galleryImages, hasImages, hideUserProfile, onBeforeNavigate, isActuallyGated, matureGate.isGated, soundtrack, tokenId, item, photoViewerKey, canDownloadImage]);

  const handleTranslateImage = useCallback(() => {
    if (!galleryImages[0]) return;
    setShowImgTranslationSheet(true);
    if (galleryImages.length === 1) return void translateImage(galleryImages[0]);
    void translateImages(galleryImages).then((agreed) => { if (!agreed) { setShowImgTranslationSheet(false); clearImgResult(); } });
  }, [galleryImages, translateImage, translateImages, clearImgResult, setShowImgTranslationSheet]);

  const queryClient = useQueryClient();

  /**
   * Cast, switch or toggle off a reaction.
   *
   * Sending the reaction the viewer already holds is what REMOVES it — the
   * server reads a repeat the same way, so the optimistic overlay and the
   * eventual refetch agree without the client modelling a separate "unreact".
   *
   * likeCount/dislikeCount track POLARITY, not the individual reaction, so
   * swapping like → love leaves both counts alone and only moves
   * reactionCounts. Getting that wrong would make a post's like count jump
   * every time somebody changed their mind.
   */
  const handleReaction = useCallback((reaction: PostReaction) => {
    if (tokenId == null) return;
    if (isCurrentlyLive) {
      requireAuth?.(() => {
        // The sender's own bubble, always. A missing stream id or a dropped
        // socket costs the room its copy, never the person who tapped theirs.
        selfLiveReactionNonce.current += 1;
        setSelfLiveReaction({ type: reaction, weight: voteWeight, nonce: selfLiveReactionNonce.current });
        if (liveReactionStreamId && isReactionSocketConnected()) {
          emitLiveReaction(LivestreamEvents.StreamReaction, {
            streamId: liveReactionStreamId, reactionType: liveReactionType(reaction),
          });
        }
      });
    }
    requireAuth?.(() => {
      const generation = engagementGeneration();
      const wasLiked = liked;
      const wasDisliked = disliked;
      const wasLikeCount = likeCount;
      const wasDislikeCount = dislikeCount;
      const wasReaction = heldReaction(myReaction, liked, disliked);
      const wasCounts = reactionCounts;

      const isRemoving = wasReaction === reaction;
      const next: PostReaction | null = isRemoving ? null : reaction;

      const wasPositive = wasReaction ? isPositiveReaction(wasReaction) : false;
      const wasNegative = wasReaction ? !wasPositive : false;
      const nextPositive = next ? isPositiveReaction(next) : false;
      const nextNegative = next ? !nextPositive : false;

      // The whole optimistic result at a given weight. A function of the
      // weight because the server answers with the weight it actually applied,
      // and that can differ from the one guessed here — the cached account row
      // can be a beat behind the one the API priced from.
      const countsAt = (weight: number, target: PostReaction | null = next) => {
        const targetPositive = target ? isPositiveReaction(target) : false;
        const targetNegative = target ? !targetPositive : false;
        let nextLikeCount = wasLikeCount;
        let nextDislikeCount = wasDislikeCount;
        if (wasPositive && !targetPositive) nextLikeCount = Math.max(0, nextLikeCount - weight);
        if (!wasPositive && targetPositive) nextLikeCount += weight;
        // A dislike always shows as one, whatever badge cast it.
        if (wasNegative && !targetNegative) nextDislikeCount = Math.max(0, nextDislikeCount - 1);
        if (!wasNegative && targetNegative) nextDislikeCount += 1;
        return {
          isLiked: targetPositive,
          isDisliked: targetNegative,
          myReaction: target,
          likeCount: nextLikeCount,
          dislikeCount: nextDislikeCount,
          reactionCounts: applyReactionDelta(wasCounts, wasReaction, target, weight),
        };
      };

      // Publish to the shared overlay; the sync effect above pushes it into
      // this card and every other mounted card for the same post. This runs
      // on every tap, before anything goes to the server.
      const optimistic = countsAt(voteWeight);
      applyEngagement(engagementKey, optimistic);
      // A dislike takes the post out of this viewer's feeds; undoing it brings it back.
      if (nextNegative && !wasNegative) hideDislikedPost(tokenId);
      else if (wasNegative && !nextNegative) restoreDislikedPost(tokenId);

      // One request at a time per post: two toggles racing each other can
      // cancel server-side. A tap made while one is out is queued instead of
      // dropped, and sent as soon as the one ahead of it lands.
      if (voteLocked(engagementKey)) {
        queuedVotes.set(engagementKey, { want: next, fields: optimistic, generation });
        return;
      }
      queuedVotes.delete(engagementKey);
      const lockedAt = Date.now();
      votesInFlight.set(engagementKey, lockedAt);
      // What the server holds once this request lands, for a queued tap.
      let settledHeld: PostReaction | null = next;
      let settledFields: ConfirmedVote = optimistic;
      let failed = false;

      const rollback = (error?: unknown) => {
        if (generation !== engagementGeneration() || votesInFlight.get(engagementKey) !== lockedAt) return;
        // Session invalidation already cleared account-specific overlays.
        // Restoring the old vote here would paint the signed-out feed with it.
        if (error instanceof SessionExpiredError) return;
        failed = true;
        // Any tap queued behind this one goes too: the heart returns to
        // where it was before the first tap.
        queuedVotes.delete(engagementKey);
        if (wasNegative) hideDislikedPost(tokenId);
        else restoreDislikedPost(tokenId);
        // Restore only the fields this handler owns, so a concurrent save or
        // repost that succeeded is not undone.
        revertEngagement(engagementKey, {
          isLiked: wasLiked,
          isDisliked: wasDisliked,
          myReaction: wasReaction,
          likeCount: wasLikeCount,
          dislikeCount: wasDislikeCount,
          reactionCounts: wasCounts,
        });
        createLogger('PostReaction').error('Failed to update reaction', { tokenId, reaction },
          error instanceof Error ? error : String((error as any)?.error || 'Unsuccessful response'));
        toastError(t("feedCard.reactionFailed"));
      };

      // Plain like/dislike keeps using the long-lived vote endpoint; anything
      // else needs the reaction one. Same row either way on the server.
      const request = sendVote(tokenId, reaction, userAddress);

      request
        // A 200 carrying `{ error }` resolves rather than throwing
        // (libs/api.client.ts only throws on !response.ok), so `.catch` alone
        // would record a failed vote as successful and then share it.
        .then((res: any) => {
          if (generation !== engagementGeneration() || votesInFlight.get(engagementKey) !== lockedAt) return;
          if (isFailedResponse(res)) {
            rollback(res);
            return;
          }
          // Settle on the weight the server actually applied. Only differs
          // when this side is a beat behind the account row — but the overlay
          // outlives the refetch, so a wrong number would sit on the card
          // until then. An API that does not send one is left alone rather
          // than settled to 1: absent means "older build", not "counted once".
          const raw = res?.weight ?? res?.result?.weight;
          const applied = typeof raw === "number" ? appliedEngagementWeight(raw) : voteWeight;
          // Settle on what the server now holds, too. If this card was a beat
          // behind (a like cast on another screen, an old boolean-only row),
          // the toggle lands the other way round server-side; showing the
          // optimistic guess would leave the heart lying until a refetch.
          const truth = settledReaction(res, reaction);
          const target = truth === undefined ? next : truth;
          const confirmed = countsAt(applied, target);
          settledHeld = target;
          settledFields = confirmed;
          // A tap queued behind this one owns the heart now: leave its
          // optimistic state up rather than flashing this result first.
          if (queuedVotes.has(engagementKey)) {
            markReactionSettled(engagementKey);
            return;
          }
          if (applied !== voteWeight || target !== next) {
            applyEngagement(engagementKey, confirmed);
            if (target !== next) {
              const targetNegative = target ? !isPositiveReaction(target) : false;
              if (targetNegative && !nextNegative) hideDislikedPost(tokenId);
              else if (!targetNegative && nextNegative) restoreDislikedPost(tokenId);
            }
          }
          cacheConfirmedReaction(queryClient, engagementKey, confirmed, generation);
        })
        .catch(rollback)
        .finally(() => {
          // Only our own lock: a stale one may already have been replaced.
          if (votesInFlight.get(engagementKey) !== lockedAt) return;
          votesInFlight.delete(engagementKey);
          if (!failed) {
            flushQueuedVote(engagementKey, tokenId, userAddress, queryClient, settledHeld, settledFields,
              () => toastError(t("feedCard.reactionFailed")));
          }
        });
    });
  }, [queryClient, tokenId, liked, disliked, likeCount, dislikeCount, myReaction, reactionCounts, engagementKey, userAddress, requireAuth, voteWeight, isCurrentlyLive, liveReactionStreamId, isReactionSocketConnected, emitLiveReaction, setSelfLiveReaction]);

  /**
   * Tapping a thumb casts whichever reaction it is WEARING: a card leading with
   * 🔥 draws a 🔥 thumb, so the tap reacts 🔥 rather than quietly casting a 👍
   * the viewer never picked. Tapping a reaction you already hold re-sends it,
   * which the server reads as "toggle it off" — so the thumb clears a 🔥 the
   * same way it clears a 👍, instead of downgrading it to a plain like.
   */
  const togglePolarity = useCallback((positive: boolean) => {
    handleReaction(reactionForTap(positive, heldReaction(myReaction, liked, disliked), reactionCounts));
  }, [handleReaction, myReaction, liked, disliked, reactionCounts]);

  const handleLikePress = useCallback(() => togglePolarity(true), [togglePolarity]);
  const handleVideoTapReaction = useCallback((reaction: PostReaction) => {
    // Media gestures only add or upgrade; they never toggle an existing vote
    // off when a deliberate play/pause tap happens to become a double tap.
    // Only the triple tap's love replaces a positive reaction you already hold.
    if (heldReaction(myReaction, liked, disliked) === reaction) return;
    if (reaction !== "love" && liked) return;
    handleReaction(reaction);
  }, [handleReaction, liked, disliked, myReaction]);

  const savingPosts = useRef(new Set<string>());
  const handleSavePress = useCallback(() => {
    requireAuth?.(() => {
      const generation = engagementGeneration();
      const requestKey = generation + ':' + userAddress + ':' + tokenId;
      if (tokenId == null || savingPosts.current.has(requestKey)) return;
      savingPosts.current.add(requestKey);
      const wasSaved = saved;
      const willBeSaved = !wasSaved;
      applyEngagement(engagementKey, { isSaved: willBeSaved });
      const rollback = () => {
        if (generation !== engagementGeneration()) return;
        revertEngagement(engagementKey, { isSaved: wasSaved });
        toastError(t("feedCard.saveFailed"));
      };
      savePost(Number(tokenId), willBeSaved)
        .then((res) => {
          if (generation !== engagementGeneration()) return;
          if (isFailedResponse(res)) return rollback();
          if (willBeSaved) {
            toastWithAction("success", t("toasts.saved_to_bookmarks"), t("addToFolder.title"), () => {
              if (generation === engagementGeneration()) setShowAddToFolder(true);
            });
          }
        })
        .catch(rollback)
        .finally(() => savingPosts.current.delete(requestKey));
    });
  }, [tokenId, userAddress, saved, engagementKey, requireAuth, setShowAddToFolder, t]);

  // An off-chain post shares as its own slug (/newpost/<n>), never as the
  // NFT-style /app/post/<tokenId> it hasn't earned. The slug survives minting
  // server-side, so links handed out now keep working after a mint.
  const shareUrl = useMemo(() => {
    // A post with a readable slug (first ten words) shares as that link.
    const articleSlug = (item as any).articleSlug;
    if (typeof articleSlug === "string" && articleSlug) {
      return tokenId != null ? ShareLinks.stream(tokenId, articleSlug) : ShareLinks.post(articleSlug);
    }
    const newPostId = (item as any).newPostId;
    if (rawStatus === "signed" && newPostId != null) {
      return `${WEBSITE_LINK || ""}/newpost/${newPostId}`;
    }
    return `${WEBSITE_LINK || ""}/app/post/${tokenId}`;
  }, [item, rawStatus, tokenId]);

  // Saved edits count at once: a post just made followers-only loses the option.
  const canScreenshot = canScreenshotPost({
    ...item, tokenId, visibility: edits.visibility ?? item.visibility, contentRating: localContentRating,
    spoilerText: edits.spoilerText ?? (item as any).spoilerText,
  }) && !isActuallyGated;
  useEffect(() => {
    if (tokenId != null) setPostShotClosed(tokenId, !canScreenshot);
  }, [tokenId, canScreenshot]);

  const canTip = !!minterAddress && (TOKEN_SPENDING_ENABLED || RIFT_TIP_PURCHASES_AVAILABLE) && !minterUser?.hideBadgeAndBalance;
  const handleTipPress = useCallback(() => {
    if (!minterAddress) return;
    requireAuth?.(() => {
      setShowTipModal(true);
    });
  }, [minterAddress, requireAuth, setShowTipModal]);

  const handlePPVPress = useCallback(() => {
    requireAuth?.(() => {
      setShowPPVModal(true);
    });
  }, [requireAuth, setShowPPVModal]);

  // The store re-renders every card showing this post, this one included.
  const handlePPVSuccess = useCallback(() => {
    if (!isVideo && galleryImages.length > 0 && !isActuallyLockedHoldings) {
      setRevealKind(nextUnlockRevealKind());
      return;
    }
    markTokenUnlocked(tokenId);
  }, [tokenId, isVideo, galleryImages, isActuallyLockedHoldings, setRevealKind]);
  const finishReveal = useCallback(() => {
    setRevealKind(null);
    markTokenUnlocked(tokenId);
  }, [tokenId, setRevealKind]);

  const handleBountyBadgePress = useCallback(() => {
    requireAuth?.(() => {
      setShowBountyModal(true);
    });
  }, [requireAuth, setShowBountyModal]);

  // Home feed on phones: comments open as the half-screen split right over
  // the feed, the post slid up into the top half (see feedSplitComments).
  const feedSplit = useFeedSplitComments();
  const splitComments = !!feedSplit && !desk;
  // Window y of the post's bottom while its split comments are open.
  const [splitTopY, setSplitTopY] = useState<number | undefined>(undefined);
  const handleCommentPress = useCallback(() => {
    if (onCommentPressProp) {
      onCommentPressProp();
    } else if (isLive) {
      // A live post's conversation is its chat, in the viewer — not a comment
      // sheet beside it. Same as the web feed card, which opens the room.
      handleCardPress();
    } else if (tokenId != null) {
      // Feed comment taps open the comments over the feed; the post page
      // only opens when the post itself is tapped.
      if (splitComments && feedSplit) {
        // Open once the post's landing spot is known, so the sheet starts
        // right under it and the next post never peeks through the gap.
        feedSplit.bringToTop((bottomY) => {
          setSplitTopY(bottomY);
          setShowComments(true);
        });
      } else {
        setShowComments(true);
      }
    }
  }, [tokenId, onCommentPressProp, isLive, handleCardPress, setShowComments, splitComments, feedSplit]);

  // The sheet opens on release; its reads can start on touch-down.
  const handleCommentPressIn = useCallback(() => {
    if (onCommentPressProp || isLive || tokenId == null) return;
    warmCommentThread(queryClient, tokenId, userAddress || undefined);
  }, [queryClient, tokenId, onCommentPressProp, isLive, userAddress]);

  // Open the Share sheet. Ungated so logged-out users can still copy the link /
  // screenshot the post; repost & quote gate themselves via requireAuth.
  const handleOpenShare = useCallback(() => {
    if (tokenId == null) return;
    setShowShareSheet(true);
  }, [tokenId, setShowShareSheet]);

  const handleCopyLink = useCallback(() => {
    if (tokenId == null) return;
    copyToClipboard(isLive ? withLiveShareRef(shareUrl, isPublicPost) : shareUrl);
    toastSuccess(t("feedCard.linkCopied"));
    // A copy is a share: it counts once per actor per post, next to reposts.
    trackLinkCopy(tokenId, userAddress, linkCopyCount);
  }, [tokenId, shareUrl, trackLinkCopy, userAddress, linkCopyCount, isLive, isPublicPost]);

  const handleUndoRepost = useCallback(() => {
    if (tokenId == null) return;
    const wasReposted = reposted;
    const prevCount = repostCount;
    applyEngagement(engagementKey, {
      isReposted: false,
      repostCount: Math.max(0, prevCount - 1),
    });
    const rollback = () => {
      revertEngagement(engagementKey, {
        isReposted: wasReposted,
        repostCount: prevCount,
      });
      toastError(t("feedCard.removeRepostFailed"));
    };
    toggleRepost(Number(tokenId))
      .then((res) => {
        if (isFailedResponse(res)) {
          rollback();
          return;
        }
        // Reconcile against the server's own flag. Its `repostCount` is NOT
        // used: this card displays reposts + quotes and it is unconfirmed
        // whether the server's figure includes quotes, so adopting it could
        // shift the number by the quote count.
        if (typeof res?.reposted === "boolean" && res.reposted !== false) {
          applyEngagement(engagementKey, { isReposted: true, repostCount: prevCount });
        }
      })
      .catch(rollback);
  }, [tokenId, reposted, repostCount, engagementKey]);

  const handleConfirmRepost = useCallback(() => {
    if (tokenId == null) return;
    const run = () => {
      const wasReposted = reposted;
      const prevCount = repostCount;
      applyEngagement(engagementKey, {
        isReposted: true,
        repostCount: prevCount + 1,
      });
      toastSuccess(t("toasts.reposted"));
      const rollback = () => {
        revertEngagement(engagementKey, {
          isReposted: wasReposted,
          repostCount: prevCount,
        });
        toastError(t("toasts.failed_to_repost"));
      };
      toggleRepost(Number(tokenId))
        .then((res) => {
          if (isFailedResponse(res)) {
            rollback();
            return;
          }
          // Server flag wins. If it reports not-reposted the toggle did not
          // apply, so fall back to the pre-tap count (see note in
          // handleUndoRepost about not adopting res.repostCount).
          if (typeof res?.reposted === "boolean" && res.reposted === false) {
            applyEngagement(engagementKey, { isReposted: false, repostCount: prevCount });
          }
        })
        .catch(rollback);
    };
    // Signed in, the tap flips and confirms at once. requireAuth refreshes the
    // session over the network before it runs anything, and the sheet had
    // already closed by then, so the repost looked like it did nothing. The
    // API client refreshes the token for the request itself.
    if (isSignedIn) run();
    else requireAuth?.(run);
  }, [tokenId, reposted, repostCount, engagementKey, requireAuth, isSignedIn]);

  const quoteId = quoteTargetId(tokenId, isPublicPost, edits.quotePolicy ?? item.quotePolicy, !!isOwnerPost);
  const handleQuotePress = useCallback(() => {
    if (quoteId == null) return;
    const go = () => {
      hideUserProfile();
      navigation.navigate(ScreenNames.Upload, {
        quotedTokenId: quoteId,
        quotedPost: item as any,
      });
    };
    if (isSignedIn) go();
    else requireAuth?.(go);
  }, [navigation, quoteId, item, hideUserProfile, requireAuth, isSignedIn]);

  // Post info is a page on web and here — the on-chain block inside it is
  // the only part that waits on a mint, not the whole page.
  const handleInfoPress = useCallback(() => {
    if (tokenId == null) return;
    // The card already holds the post, so the info page paints it at once
    // and only the extra reads (holders, sales, stats) fill in after.
    seedPostDetail(tokenId, item);
    warmRequest(`info:${tokenId}`, () => getNFT(tokenId));
    closeProfileSheetForLink();
    navigation.navigate(ScreenNames.PostInfo, { tokenId: String(tokenId) });
  }, [navigation, tokenId, item]);

  const savePhotoTags = useCallback(async (next: PhotoTag[]) => {
    if (tokenId == null) return;
    try {
      const res = await setPhotoTags(Number(tokenId), next);
      setTagsOverride(res?.imageTags ?? next);
      toastSuccess(t("photoTags.saved"));
    } catch (err: any) {
      toastError(err?.message || t("photoTags.saveFailed"));
      throw err;
    }
  }, [tokenId, t]);

  const handleRemoveMyTag = useCallback(() => {
    if (tokenId == null) return;
    removeMyPhotoTag(Number(tokenId))
      .then((res) => { setTagsOverride(res?.imageTags ?? []); toastSuccess(t("photoTags.removedMe")); })
      .catch((err: any) => toastError(err?.message || t("photoTags.saveFailed")));
  }, [tokenId, t]);

  const handleOpenOptions = useCallback(() => {
    perfMark("post:menu");
    setShowOptionsMenu(true);
  }, [setShowOptionsMenu]);

  // Holding somebody else's post opens the full menu: reactions, comment,
  // repost, quote, tip, copy text, then everything the ⋯ menu has. A host's
  // own hold (your text posts on your profile: pick a background) wins.
  const holdMenu = onHold ?? (!isOwnerPost && tokenId != null ? handleOpenOptions : undefined);

  const menuHostDone = useRef(menuHost?.onDone);
  menuHostDone.current = menuHost?.onDone;
  const isMenuHost = !!menuHost;
  useEffect(() => {
    if (isMenuHost) handleOpenOptions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isMenuHost]);
  // The sheets' open state lives in CardSheets, which reports it here for the
  // menu host only. (A bare `open` here compiled against the DOM's
  // window.open and threw on phones, hiding every post in the feed.)
  const [anySheetOpen, setAnySheetOpen] = useState(false);
  const sheetWasOpen = useRef(false);
  useEffect(() => {
    if (!isMenuHost) return;
    if (anySheetOpen) { sheetWasOpen.current = true; return; }
    if (!sheetWasOpen.current) return;
    // A menu row closes the menu, then opens its sheet a beat later.
    const timer = setTimeout(() => menuHostDone.current?.(), 700);
    return () => clearTimeout(timer);
  }, [isMenuHost, anySheetOpen]);

  // The menu calls these after its request resolves. Each one writes under
  // the key it was created with, so a result that arrives after the card has
  // moved on lands on the post it was for, never the one now showing.
  const handleFollowChange = useCallback((following: boolean, pending?: boolean) => {
    setFollow({ following, pending: !!pending });
  }, [setFollow]);

  const handleVisibilityChange = useCallback((hidden: boolean) => {
    setEdits((prev) => ({ ...prev, hidden }));
  }, [setEdits]);

  // Every field the menu sends is kept, and only those. That covers the
  // comments switch (without it the composer stays live until the feed
  // refetches, so the creator would still see an input on a post they just
  // closed) and the Shop links (the button has to appear, change count or
  // disappear on the card that is already on screen).
  const handleEditSuccess = useCallback((data: Omit<PostEdits, "hidden">) => {
    const defined = Object.fromEntries(
      Object.entries(data).filter(([, value]) => value !== undefined),
    ) as PostEdits;
    setEdits((prev) => ({ ...prev, ...defined }));
  }, [setEdits]);

  const handleLayoutChange = useCallback((layout: "comic" | null) => {
    setEdits((prev) => ({ ...prev, layout }));
  }, [setEdits]);

  const handleDeleteSuccess = useCallback(() => {
    setIsDeleted(true);
  }, [setIsDeleted]);

  // The gallery width is the maximum width available to each image. Portrait
  // images hug their rendered bitmap width so the next image follows directly.
  const [itemWidth, setItemWidth] = useState(IMAGE_WIDTH);

  const handleGalleryLayout = useCallback(
    (e: LayoutChangeEvent) => {
      const w = e.nativeEvent.layout.width;
      if (w > 0) setItemWidth((current) => current === w ? current : w);
    },
    [],
  );

  // Non-null only when this card sits inside a horizontal pager (Home). Lets the
  // multi-image gallery below keep its own swipes — see renderImageContent.
  const scrollGuard = useHorizontalScrollGuard();
  // A sideways drag on the photos belongs to the photos from its first points,
  // so a slightly slanted swipe no longer scrolls the feed under it.
  const galleryGuard = useHorizontalSectionGuard(scrollGuard);

  const handleAiPress = useCallback(() => {
    requireAuth?.(() => {
      setShowAISheet(true);
    });
  }, [requireAuth, setShowAISheet]);

  const aiPostContext = useMemo<AIPostContext>(() => ({
    type: isVideo ? "video" : isLive ? "live" : isAudioPost ? "post" : "image",
    author: displayName,
    authorUsername: username || undefined,
    caption: description || undefined,
    title: title || undefined,
    thumbnail: thumbnail || undefined,
    imageUrl: galleryImages[0] || thumbnail || undefined,
    categories: item.category?.length ? item.category : undefined,
    views: views || undefined,
    likes: likeCount || undefined,
    dislikes: dislikeCount || undefined,
    comments: commentCount || undefined,
    tips: totalTips || undefined,
    reposts: repostCount || undefined,
    duration: duration || undefined,
    createdAt: createdAt || undefined,
    isPayPerView: isPayPerView || undefined,
    ppvAmount: isPayPerView ? payPerViewAmount : undefined,
    ppvCurrency: isPayPerView ? payPerViewTokenSymbol : undefined,
    isLockContent: isLocked || undefined,
    lockAmount: isLocked ? lockContentAmount : undefined,
    lockCurrency: isLocked ? lockContentTokenSymbol : undefined,
    isBounty: isBounty || undefined,
    bountyAmount: isBounty ? bountyAmount : undefined,
    bountyCurrency: isBounty ? bountyTokenSymbol : undefined,
    isLive: isCurrentlyLive || undefined,
    imageCount: hasMultipleImages ? galleryImages.length : undefined,
  }), [
    isVideo, isLive, isAudioPost, displayName, username, description, title,
    thumbnail, galleryImages, item.category, views, likeCount, dislikeCount,
    commentCount, totalTips, repostCount, duration, createdAt, isPayPerView,
    payPerViewAmount, payPerViewTokenSymbol, isLocked, lockContentAmount,
    lockContentTokenSymbol, isBounty, bountyAmount, bountyTokenSymbol,
    isCurrentlyLive, hasMultipleImages,
  ]);

  // Cinematic (Immersive theme, home feed): a post with a picture or a player
  // runs it edge to edge with the author, buttons and caption over it. Posts
  // without one (text, audio, articles, a post behind the mature warning)
  // lose the bento too but keep the header above the text.
  const cinematicFeed = cinematic && theme === "immersive" && !skin && !isMinimal && !immersive && !flat;
  const cinematicMedia =
    cinematicFeed &&
    !matureGate.isGated &&
    !localArticleBody &&
    (contentType === "video" ||
      contentType === "short" ||
      contentType === "live" ||
      (contentType === "image" && hasImages));
  const overlayTitle = (isTranslated ? translatedTexts.title : localTitle) || "";
  // Immersive draws words, polls and cards in full-width looks of their own.
  const lookOn = theme === "immersive" && !skin && !isMinimal && !desk;
  const hasOwnWords = !!displayCaption.trim() || !!overlayTitle.trim();
  const look = useMemo<ImmersiveLook | null>(
    () => (lookOn ? { avatar: avatar || undefined, words: hasOwnWords, edge: cinematicFeed } : null),
    [lookOn, avatar, hasOwnWords, cinematicFeed],
  );
  const pollGlow = useMemo(() => (look ? { uri: look.avatar, edge: look.edge } : undefined), [look]);
  const [asked, setAsked] = useKeyedState(postKey, "");
  const onPollState = useCallback((_: boolean, question?: string) => setAsked(question?.trim() ?? ""), [setAsked]);
  // The poll's own question is the big line; the same words above it would say it twice.
  const wordsAsked = lookOn && !!asked && asked === (localDescription || localTitle || "").trim();
  const big = lookOn && textOnly && !localArticleBody && !overlayTitle && !asked && dehubLinks.length === 0 && assetRefs.length === 0
    && !(item as any).isQuotePost && !/https?:\/\//.test(displayCaption) ? bigWordsFor(displayCaption.trim().length) : undefined;
  // A song in the feed is one short row; the opened post keeps the big cover and player.
  const audioRow = isAudioPost && !!audioSource && tokenId != null && !postPage && !fullContent && !audioDeck
    && !immersive && !flat && !desk && !isActuallyGated;
  const tabletCandidate = isTabletPortraitFeed(SCREEN_WIDTH, SCREEN_HEIGHT, tabletColumnWidth, tabletColumnWidth < SCREEN_WIDTH - 40)
    && isVideo && !fullContent && !immersive && !flat && !stageProp && !localArticleBody;
  const storedAspect = storedVideoAspect(item.videoInfo);
  const storedAspectShown = storedVideoSizeShown(item.videoInfo);
  const tabletAspect = useMediaAspect(tabletCandidate ? thumbnail : null, tabletCandidate ? tokenId : undefined,
    undefined, storedAspect, storedAspectShown);
  const tabletPortrait = tabletCandidate && tabletAspect < 1 && !!postVideoUrl
    && !isActuallyGated && !matureGate.isGated && !rawContentWarning.hidden;
  // A Music chart pick spans the chart's width at the video's own shape, like web.
  const tabletVideoWidth = desk ? SCREEN_WIDTH - 2 * FEED_SIDE
    : tabletPortrait ? Math.min((tabletColumnWidth - 24) * 0.44, SCREEN_HEIGHT * 0.65 * tabletAspect) : undefined;
  // Keep creator actions outside phone video frames, including reposts.
  const phoneVideoRow = cinematicMedia && Math.min(SCREEN_WIDTH, SCREEN_HEIGHT) <= CINEMATIC_PHONE_MAX_WIDTH
    && (contentType === "video" || contentType === "short");
  const measuredFirstVideoAspect = useMediaAspect(cinematicMedia && topChromeInset > 0 && isVideo ? thumbnail : null,
    tokenId, undefined, storedAspect, storedAspectShown);
  const firstVideoAspect = useFeedFrameAspect(`video:${tokenId ?? thumbnail}`, measuredFirstVideoAspect, isVisible, cinematicMedia && topChromeInset > 0 && isVideo && !immersive);
  const firstVideoHeaderAbove = !phoneVideoRow && cinematicMedia && topChromeInset > 0 && isVideo && firstVideoAspect >= 1;
  const chipOverMedia = cinematicMedia && contentType !== "image" && !firstVideoHeaderAbove;
  // Match video ordering on phones, including image results and reposts.
  const firstImageHeaderBelow = cinematicMedia && contentType === "image" &&
    (topChromeInset > 0 || Math.min(SCREEN_WIDTH, SCREEN_HEIGHT) <= CINEMATIC_PHONE_MAX_WIDTH);
  // Under the capsule the first thing in the post moves down: the repost or
  // boost labels when there are any, the author otherwise. A video still runs
  // to the top of the screen; only its chip and buttons move.
  // Someone the viewer follows reposted a post by a person they do not
  // follow: the feed sends who, and the card says "Name reposted" on top.
  // A profile's own reposts tab sends a bare address there and keeps its
  // plain "Reposted" label.
  const repostedBy = (item as any).repostedBy as { username?: string; displayName?: string } | string | null | undefined;
  const reposterName = repostedBy && typeof repostedBy === "object" ? (repostedBy.displayName || repostedBy.username || "").trim() : "";
  const repostLabel = reposterName
    ? t("feedRepost.byName", { name: reposterName })
    : showRepostLabel ? t("feedCard.reposted") : null;
  const hasLabels = !!repostLabel;
  // A revealed landing photo and videos stay flush; warnings retain clearance.
  const chromeInset = cinematicFeed ? topChromeInset + (topChromeInset > 0 && contentType === "image" && !firstImageHeaderBelow ? 3 : 0) : 0;
  // Text, audio, articles and warnings clear the capsule as a whole card.
  // Reserve the space once, before labels, author and any quoted media.
  const textTopInset = cinematicMedia ? 0 : chromeInset;
  const leadInset = hasLabels ? 0 : chromeInset - textTopInset;
  // The first post keeps the top of its picture clear under the capsule: its
  // author and buttons move to the bottom of the media instead, and badges
  // sit just under the capsule.
  const videoHeaderBelow = chipOverMedia && (phoneVideoRow || leadInset > 0) && (contentType === "video" || contentType === "short");
  const chipAtBottom = chipOverMedia && leadInset > 0;
  const mediaBand = phoneVideoRow ? 0 : chipAtBottom ? leadInset + 8 : CINEMATIC_TOP_BAND;
  // The player's own buttons, folded into one tools menu on the card.
  const [mediaTools, setMediaTools] = useState<MediaTool[] | null>(null);
  const [toolsOpen, setToolsOpen] = useKeyedState(postKey, false);
  // The first post's chrome sits in the true bottom corners of the media and
  // lifts above the player bar only while that bar is on screen.
  const [mediaBarUp, setMediaBarUp] = useKeyedState(postKey, false);
  const bottomBand = mediaBarUp ? CINEMATIC_BOTTOM_BAND : CINEMATIC_BOTTOM_BAND_LOW;
  const feedBleed = useMemo<FeedBleed | null>(
    () => (cinematicMedia
      ? {
          topInset: chipOverMedia ? mediaBand : 0,
          controlsTop: videoHeaderBelow || firstVideoHeaderAbove ? 6 : undefined,
          bottomInset: chipAtBottom && !videoHeaderBelow ? bottomBand : 0,
          setTools: chipOverMedia && !videoHeaderBelow ? setMediaTools : undefined,
          setBarUp: chipAtBottom ? setMediaBarUp : undefined,
        }
      : null),
    [cinematicMedia, chipOverMedia, chipAtBottom, videoHeaderBelow, firstVideoHeaderAbove, mediaBand, bottomBand, setMediaBarUp],
  );
  // Media that already spans the screen: square, no top gap.
  const edgeMedia = immersive || cinematicMedia;
  // Badges a locked picture pins to its top-left corner start under the chip.
  const lockBadgeTop = chipOverMedia ? { top: mediaBand } : firstImageHeaderBelow ? { top: topChromeInset + 8 } : undefined;

  // --- Post page "Stage" (phones) ---
  const stage = stageProp && (immersive || flat);
  const [showRepostSheet, setShowRepostSheet] = useKeyedState(postKey, false);
  // A live post's in-page player, paused from the pinned mini player.
  const [livePaused, setLivePaused] = useKeyedState(postKey, false);
  const handleOpenRepostSheet = useCallback(() => {
    if (tokenId == null) return;
    setShowRepostSheet(true);
  }, [tokenId, setShowRepostSheet]);
  const openRepostQuoteList = useCallback((initialTab: "reposts" | "quotes") => {
    if (tokenId == null) return;
    hideUserProfile();
    navigation.navigate(ScreenNames.RepostQuoteList as never, {
      tokenId,
      initialTab,
      repostCount: (item as any).reposts ?? 0,
      quoteCount: (item as any).quotes ?? 0,
    } as never);
  }, [navigation, tokenId, item, hideUserProfile]);
  const handleStageFollow = useCallback(() => {
    requireAuth?.(async () => {
      const viewer = userAddress.toLowerCase();
      const target = (minterAddress || "").toLowerCase();
      if (!viewer || !target) return;
      const was = { following: isFollowingCreator, pending: isFollowReqPending };
      try {
        if (was.following || was.pending) {
          setFollow({ following: false, pending: false });
          await unfollowUser(viewer, target);
          toastSuccess(
            was.pending
              ? t("postOptions.followRequestCancelled")
              : t("postOptions.unfollowedUser", { name: displayName }),
          );
        } else {
          setFollow({ following: true, pending: false });
          const res = await followUser(viewer, target);
          if (res.status === "pending") {
            setFollow({ following: false, pending: true });
            toastSuccess(t("postOptions.followRequestSent"));
          } else {
            toastSuccess(t("postOptions.nowFollowing", { name: displayName }));
          }
        }
      } catch {
        setFollow(was);
        toastError(t("postOptions.followUpdateFailed"));
      }
    });
  }, [requireAuth, userAddress, minterAddress, isFollowingCreator, isFollowReqPending, setFollow, displayName, t]);
  // What the pinned mini player shows for this post, and its like.
  const stagePlayable = isVideo || isLive || isAudioPost;
  useEffect(() => {
    if (!stage || tokenId == null) return;
    patchPostStage(tokenId, {
      thumb: (isVideo || isLive ? thumbnail : "") || galleryImages[0] || avatar || undefined,
      title: (isTranslated ? translatedTexts.title : localTitle) || displayName,
      subtitle: [displayName, timeAgo].filter(Boolean).join(" · "),
      playable: stagePlayable,
      liked: liked || disliked,
      like: handleLikePress,
      openOptions: handleOpenOptions,
    });
  }, [stage, tokenId, isVideo, isLive, thumbnail, galleryImages, avatar, isTranslated, translatedTexts.title, localTitle, displayName, timeAgo, stagePlayable, liked, disliked, handleLikePress, handleOpenOptions]);
  useEffect(() => {
    if (!stage || !isLive || tokenId == null) return;
    patchPostStage(tokenId, { playing: !livePaused, toggle: () => setLivePaused((p) => !p) });
  }, [stage, isLive, tokenId, livePaused, setLivePaused]);
  useEffect(() => {
    if (!stage || tokenId == null) return;
    return () => clearPostStage(tokenId);
  }, [stage, tokenId]);

  if (isDeleted) return null;

  // --- Content renderers ---
  const renderImageContent = () => {
    // A paywall belongs to the post, even when audio has no cover.
    if (!hasImages && !isActuallyGated) return null;

    // Combo-locked image (PPV + holdings): dual icon overlay (matches web ImageCard behaviour)
    if (isActuallyComboLocked) {
      return (
        <Pressable
          onPress={handlePPVPress}
          className={edgeMedia ? "overflow-hidden" : "rounded-xl overflow-hidden"}
          style={{ height: (edgeMedia ? SCREEN_WIDTH : IMAGE_WIDTH) * 0.75 }}
        >
          <FeedGatePreview uri={lockedPreviewUri} priority={prioritizeMedia ? "high" : "normal"} />
          <View className="absolute inset-0 dark-surface bg-black/30 items-center justify-center">
            <View className="absolute top-3 left-3 flex-row gap-2" style={lockBadgeTop}>
              <View className="flex-row items-center gap-1 dark-surface bg-black/60 rounded-full px-2.5 py-1">
                <Icon name="Ticket" size={12} color="#fff" />
                <Text className="text-white text-xs font-medium">
                  {formatCompactNumber(payPerViewAmount)} <TokenWord symbol={payPerViewTokenSymbol} size={12} />
                </Text>
              </View>
              <View className="flex-row items-center gap-1 dark-surface bg-black/60 rounded-full px-2.5 py-1">
                <Icon name="Lock" size={12} color="#fff" />
                <Text className="text-white text-xs font-medium">
                  {formatCompactNumber(lockContentAmount)} <TokenWord symbol={lockContentTokenSymbol} size={12} />
                </Text>
              </View>
            </View>
            <View className="flex-row gap-3 mb-3">
              <View className="w-14 h-14 rounded-xl dark-surface bg-black/40 border border-white/10 items-center justify-center">
                <Icon name="Ticket" size={24} color="#fff" />
              </View>
              <View className="w-14 h-14 rounded-xl dark-surface bg-black/40 border border-white/10 items-center justify-center">
                <Icon name="Lock" size={24} color="#fff" />
              </View>
            </View>
            <Text className="text-white font-semibold text-sm mb-1">{t("ppv.title")}</Text>
            <Text className="text-white/70 text-xs">
              <TokenText size={12} text={t("feedCard.unlockForAndHold", { price: formatCompactNumber(payPerViewAmount), symbol: tokenSlot(payPerViewTokenSymbol), hold: formatCompactNumber(lockContentAmount), holdSymbol: tokenSlot(lockContentTokenSymbol) })} />
            </Text>
          </View>
        </Pressable>
      );
    }

    // PPV-only locked image: blurred preview with unlock overlay (matches web ImageCard behaviour)
    if (isActuallyLockedPPV && revealKind) {
      const revealW = edgeMedia ? SCREEN_WIDTH : IMAGE_WIDTH;
      const revealH = revealW * 0.75;
      return (
        <View className={edgeMedia ? "overflow-hidden" : "rounded-xl overflow-hidden"} style={{ height: revealH }}>
          <SmartImage source={{ uri: galleryImages[0] }} recyclingKey={galleryImages[0]} style={{ width: "100%", height: "100%" }} contentFit="cover" priority="high" />
          <UnlockReveal
            kind={revealKind}
            width={revealW}
            height={revealH}
            cover={<FeedGatePreview uri={lockedPreviewUri} priority="high" />}
            onDone={finishReveal}
          />
        </View>
      );
    }
    if (isActuallyLockedPPV) {
      return (
        <Pressable
          onPress={handlePPVPress}
          className={edgeMedia ? "overflow-hidden" : "rounded-xl overflow-hidden"}
          style={{ height: (edgeMedia ? SCREEN_WIDTH : IMAGE_WIDTH) * 0.75 }}
        >
          <FeedGatePreview uri={lockedPreviewUri} priority={prioritizeMedia ? "high" : "normal"} />
          <View className="absolute inset-0 dark-surface bg-black/30 items-center justify-center">
            <View className="absolute top-3 left-3 flex-row items-center gap-1 dark-surface bg-black/60 rounded-full px-2.5 py-1" style={lockBadgeTop}>
              <Icon name="Ticket" size={12} color="#fff" />
              <Text className="text-white text-xs font-medium">
                {formatCompactNumber(payPerViewAmount)} <TokenWord symbol={payPerViewTokenSymbol} size={12} />
              </Text>
            </View>
            <View className="w-16 h-16 rounded-xl dark-surface bg-black/40 border border-white/10 items-center justify-center mb-3">
              <Icon name="Ticket" size={28} color="#fff" />
            </View>
            <Text className="text-white font-semibold text-sm mb-1">{t("ppv.title")}</Text>
            <Text className="text-white/70 text-xs">
              <TokenText size={12} text={t("feedCard.unlockFor", { price: formatCompactNumber(payPerViewAmount), symbol: tokenSlot(payPerViewTokenSymbol) })} />
            </Text>
          </View>
        </Pressable>
      );
    }

    // Subscriber-gated image: same blur, different ask. Tapping opens the
    // creator profile, where the Subscriptions tab sells the plan for real.
    if (isActuallySubGated) {
      return (
        <Pressable
          onPress={handleSubscribePress}
          className={edgeMedia ? "overflow-hidden" : "rounded-xl overflow-hidden"}
          style={{ height: (edgeMedia ? SCREEN_WIDTH : IMAGE_WIDTH) * 0.75 }}
        >
          <FeedGatePreview uri={lockedPreviewUri} priority={prioritizeMedia ? "high" : "normal"} />
          <View className="absolute inset-0 dark-surface bg-black/30 items-center justify-center">
            <View className="w-14 h-14 rounded-2xl dark-surface bg-black/50 items-center justify-center mb-2">
              <Icon name="Star" size={24} color="#fff" />
            </View>
            <Text className="text-white text-sm font-semibold">{t("feedCard.subscribersOnly")}</Text>
            {subQuote ? (
              <>
                <View className="flex-row items-center mt-0.5" style={{ gap: 4 }}>
                  <Text className="text-white/70 text-xs">{t("feedCard.subscribeFrom")} {formatSubscriberTokens(subQuote.tokens)}</Text>
                  <DhbCoin size={13} />
                </View>
                {!!formatSubscriberUsd(subQuote.usd) && (
                  <Text className="text-white/60 text-[11px] mt-0.5">{formatSubscriberUsd(subQuote.usd)}</Text>
                )}
              </>
            ) : (
              <Text className="text-white/70 text-xs mt-0.5">{username ? t("feedCard.subscribeTo", { name: username }) : t("feedCard.subscribeToCreator")}</Text>
            )}
          </View>
        </Pressable>
      );
    }

    // Holdings-only locked image: blurred preview with lock overlay
    if (isActuallyLockedHoldings) {
      return (
        <Pressable
          onPress={openHoldGate}
          className={edgeMedia ? "overflow-hidden" : "rounded-xl overflow-hidden"}
          style={{ height: (edgeMedia ? SCREEN_WIDTH : IMAGE_WIDTH) * 0.75 }}
        >
          <FeedGatePreview uri={lockedPreviewUri} priority={prioritizeMedia ? "high" : "normal"} />
          <View className="absolute inset-0 dark-surface bg-black/30 items-center justify-center">
            <View className="absolute top-3 left-3 flex-row items-center gap-1 dark-surface bg-black/60 rounded-full px-2.5 py-1" style={lockBadgeTop}>
              <Icon name="Lock" size={12} color="#fff" />
              <Text className="text-white text-xs font-medium">
                {formatCompactNumber(lockContentAmount)} <TokenWord symbol={lockContentTokenSymbol} size={12} />
              </Text>
            </View>
            <View className="w-16 h-16 rounded-xl dark-surface bg-black/40 border border-white/10 items-center justify-center mb-3">
              <Icon name="Lock" size={28} color="#fff" />
            </View>
            <Text className="text-white font-semibold text-sm mb-1">{t("feedCard.holdingsRequired")}</Text>
            <Text className="text-white/70 text-xs">
              <TokenText size={12} text={t("feedCard.mustHold", { amount: formatCompactNumber(lockContentAmount), symbol: tokenSlot(lockContentTokenSymbol) })} />
            </Text>
          </View>
        </Pressable>
      );
    }

    if (postLayout === "comic" && galleryImages.length > 0) {
      return (
        <View>
          <ComicDeck
            galleryKey={String(tokenId)}
            images={galleryImages}
            captions={item.mediaCaptions}
            border={item.comicBorder}
            active={isVisible}
            descriptions={item.mediaDescriptions}
            title={localTitle}
            width={edgeMedia || isMinimal ? SCREEN_WIDTH : itemWidth}
            // The post page draws its card with presses off: there the comic
            // is the full one (page hand, tap to flip), not a feed teaser.
            full={immersive || disablePress}
            onOpen={immersive || disablePress ? undefined : handleCardPress}
          />
        </View>
      );
    }

    if (!hasMultipleImages) {
      return (
        <PostTapSurface
          resetKey={postKey}
          onPress={() => handleImagePress(0)}
          onReaction={handleVideoTapReaction}
          style={{ alignSelf: "stretch" }}
        >
          <ContainedFeedImage
            active={isVisible}
            uri={galleryImages[0]}
            description={item.mediaDescriptions?.[0]}
            width={isMinimal || edgeMedia ? SCREEN_WIDTH : undefined}
            fallbackWidth={isMinimal || edgeMedia ? SCREEN_WIDTH : SINGLE_IMAGE_WIDTH}
            priority={prioritizeMedia ? "high" : "normal"}
            postPage={immersive}
          />
        </PostTapSurface>
      );
    }
    const gallery = (
      <FeedImageGallery
        postId={String(tokenId)}
        key={galleryImages.join('|')}
        images={galleryImages}
        descriptions={item.mediaDescriptions}
        width={itemWidth}
        fallbackWidth={IMAGE_WIDTH}
        active={isVisible}
        prioritizeMedia={prioritizeMedia}
        onLayout={handleGalleryLayout}
        onImagePress={handleImagePress}
        onReaction={handleVideoTapReaction}
        postPage={immersive}
        scrollGesture={scrollGuard}
      />
    );

    return (
      <View>
        {/* Inside Home's swipe pager the gallery wraps its own ScrollView in
            the scroll guard, so paging through photos wins over the page turn.
            Elsewhere (profile, search) the hook returns null. */}
        {galleryGuard ? <GestureDetector gesture={galleryGuard}><View collapsable={false}>{gallery}</View></GestureDetector> : gallery}
      </View>
    );
  };

  const renderSingleVideo = () => (
    <FeedScrubContext.Provider value={stage ? null : scrubBoundary.controller}>
    <FeedVideoPlayer
      // A recycled Home cell keeps the card but gets a fresh player per post.
      key={postKey}
      pictureRef={cardPicture}
      thumbnail={thumbnail}
      listen={musicVideoListen}
      songMode={songMode}
      inlineWidth={tabletVideoWidth}
      postPage={fullContent}
      inlinePostCard={inlinePostCard}
      onBack={postVideo && !retainFeedNav ? onBack : undefined}
      videoUrl={isActuallyGated ? undefined : (postVideoUrl || undefined)}
      mp4Url={isActuallyGated ? undefined : (postFileUrl || undefined)}
      onPlaybackFailed={requiresVideoAccess ? onVideoPlaybackFailed : undefined}
      transcodingStatus={item.transcodingStatus}
      storyboard={isActuallyGated ? undefined : item.storyboard}
      soundtrackUrl={isActuallyGated || matureGate.isGated ? undefined : soundtrack?.url}
      soundtrackTitle={soundtrack?.title}
      soundtrackCreator={soundtrack?.creator}
      onSoundtrackPress={openSoundtrackComposer}
      isOwner={!!isOwnerPost}
      duration={duration}
      tokenId={tokenId}
      storedAspect={storedAspect}
      storedAspectShown={storedAspectShown}
      creator={minterAddress}
      creatorUsername={minterUser?.username || item.minterUsername}
      downloadTitle={localTitle || "video"}
      isContentGated={isActuallyGated}
      isPPVLocked={isActuallyLockedPPV}
      ppvPreviewReady={TOKEN_SPENDING_ENABLED && item.ppvPreview?.ready === true}
      isHoldingsLocked={isActuallyLockedHoldings}
      isBountyLocked={false}
      isSubLocked={isActuallySubGated}
      subLine={subQuote
        ? `${t("feedCard.subscribeFrom")} ${formatSubscriberTokens(subQuote.tokens)} ${tokenLabel()}`
        : username ? t("feedCard.subscribeTo", { name: username }) : t("feedCard.subscribeToCreator")}
      onSubscribePress={handleSubscribePress}
      isComboLocked={isActuallyComboLocked}
      isBounty={isBounty}
      ppvAmount={payPerViewAmount}
      ppvCurrency={payPerViewTokenSymbol}
      lockAmount={lockContentAmount}
      lockCurrency={lockContentTokenSymbol}
      bountyAmount={bountyAmount}
      bountyCurrency={bountyTokenSymbol}
      isVisible={isVisible}
      isAutoplayActive={isAutoplayActive}
      isSignedIn={isSignedIn}
      onPress={handleCardPress}
      onOpenViewer={!videoViewerReady || (watchPage && postPage) ? undefined : watchPage ? handleCardPress : handleVideoViewerPress}
      onTapReaction={handleVideoTapReaction}
      onPPVPress={TOKEN_SPENDING_ENABLED ? handlePPVPress : undefined}
      onLockPress={openHoldGate}
      onBountyPress={handleBountyBadgePress}
    />
    </FeedScrubContext.Provider>
  );

  // Several videos in one post: swipe the video, dots right under it.
  const renderVideoThumbnail = () => videoSet ? (
    <>
      <VideoSetSwipe onStep={videoSet.go}>{renderSingleVideo()}</VideoSetSwipe>
      <VideoSetControls index={videoSet.index} total={videoSet.total} onPick={videoSet.setIndex} onStep={videoSet.go} overlay={false} />
    </>
  ) : renderSingleVideo();

  // What a live card says when there is no picture to show — behind the player
  // while it opens, and alone when there is nothing to play. The stream's own
  // title where it has one, otherwise what the card is.
  const liveFallbackLabel =
    title || (isCurrentlyLive ? t("stages.liveNow") : t("feedCard.stream"));

  const liveCoverId = stream?._id || stream?.streamId || stream?.id;
  const liveMediaHeight = cinematicMedia ? Math.round((SCREEN_WIDTH * 9) / 16) : 192;
  const renderLiveThumbnail = () => (
    <Pressable
      ref={livePictureRef}
      onPress={handleCardPress}
      // The grey backing is a plain view inside: as the pressable's own fill,
      // the theme pass that styles neutral pressables as buttons gave the
      // whole screen the theme's control frame, a border around the picture.
      className={cinematicMedia ? "relative w-full overflow-hidden" : "relative w-full rounded-xl overflow-hidden"}
      style={replayKey || (isCurrentlyLive && streamAspect < 1) ? { aspectRatio: streamAspect } : { height: liveMediaHeight }}
    >
      <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: "#27272a" }]} />
      {livePlayableUrl && !isActuallyGated ? (
        /* On air: play the stream in the card; once it has ended, its replay.
           The feed used to show a poster (often none at all, since the
           self-hosted ingest renders none) and the stream only appeared after
           opening the post. */
        <LiveFeedPreview
          streamId={isCurrentlyLive ? liveReactionStreamId : undefined}
          streamStatus={status}
          isOwner={!!isOwnerPost}
          paused={livePaused}
          onViewerCount={onLiveViewerCount}
          replay={!!replayKey}
          measureCover={!!replayKey && (isVisible || fullContent) && measuredStreamAspect == null}
          onStreamAspect={onStreamAspect}
          url={livePlayableUrl}
          thumbnail={hasThumb ? thumbnail : undefined}
          active={isVisible && isAutoplayActive && !livePaused}
          label={liveFallbackLabel}
          coverId={liveCoverId}
          onPress={handleLivePicturePress}
          onEnded={isCurrentlyLive ? onLiveEnded : undefined}
        />
      ) : hasThumb ? (
        <SmartImage
          source={{ uri: thumbnail }}
          // A STYLE, not a className. SmartImage renders expo-image, which
          // NativeWind does not know: className reaches it as an unrecognised
          // prop and is dropped, so this poster had no size, no position, and
          // never even issued a request — a live post with a perfectly good
          // cover on the CDN rendered as an empty slab, and the whole Live tab
          // was a wall of them. Every other SmartImage in the app is styled
          // this way; this one call site was the exception.
          style={StyleSheet.absoluteFill}
          recyclingKey={thumbnail}
          priority={prioritizeMedia ? "high" : "normal"}
          onError={() => setFailedLiveThumbnail(thumbnail)}
        />
      ) : (
        /* No cover, no provider poster, nothing on the post: the live's own
           drawn banner, never an empty slab. */
        <EntityCover kind="live" source={{ id: liveCoverId, title: liveFallbackLabel }} style={StyleSheet.absoluteFill} />
      )}
      {/* Gifts play on the picture: the room's, and one sent from this card. */}
      {isCurrentlyLive && livePlayableUrl && !isActuallyGated && liveReactionStreamId ? (
        <LiveVideoGifts
          key={String(liveReactionStreamId)}
          streamId={String(liveReactionStreamId)}
          creator={minterAddress}
          inView={!!isVisible}
          watching={!!isVisible && isAutoplayActive && !livePaused}
        />
      ) : null}
      {cinematicFeed && isCurrentlyLive && livePlayableUrl && !isActuallyGated ? (
        <LiveChatLines streamId={liveReactionStreamId ? String(liveReactionStreamId) : undefined} on={!!isVisible} lines={streamAspect < 1 ? 3 : 2} bottom={chipAtBottom ? bottomBand + 8 : 12} />
      ) : null}
      {/* An ended stream with no replay yet says where the replay
          stands instead of looking like a broken player. */}
      {!livePlayableUrl && !!replayStateLabel && (
        <View pointerEvents="none" accessibilityLabel={replayStateLabel} style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
          <Text style={{ color: "#FFFFFF", backgroundColor: "rgba(0,0,0,0.75)", borderRadius: 12, paddingHorizontal: 16, paddingVertical: 10, fontSize: 14 }}>
            {replayStateLabel}
          </Text>
        </View>
      )}
      {isPrivateLiveShut((stream as any)?.privateLive) && (
        <PrivateLiveCover view={(stream as any).privateLive} cover={hasThumb ? thumbnail : undefined} ended={!isCurrentlyLive} />
      )}
      {status && (chipOverMedia ? (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { top: mediaBand - 8, left: CINEMATIC_EDGE - 8 }]}>
          <StatusBadge status={status} />
        </View>
      ) : <StatusBadge status={status} />)}
      {isHidden && !chipOverMedia && (
        <View className="absolute top-2 right-2 flex-row items-center dark-surface bg-black/60 rounded-full px-2 py-1 z-20">
          <Icon name="EyeOff" size={12} color="#6F7174" />
          <Text style={{ color: "#8B8D90", fontSize: 10, marginLeft: 4 }}>{t("settings.hiddenOption")}</Text>
        </View>
      )}
      {isBounty && (
        <View
          className="absolute z-10 bg-pink-600"
          style={{
            left: -64,
            top: 48,
            width: 240,
            transform: [{ rotate: "-45deg" }],
            paddingVertical: 2,
          }}
        >
          <Text className="text-white text-[10px] font-bold text-center">{_copy("copy.90e98b380307", { defaultValue: "Watch2Earn: " })}{formatCompactNumber(bountyAmount)} <TokenWord symbol={bountyTokenSymbol} size={10} count={bountyAmount} />
          </Text>
        </View>
      )}
      {TOKEN_SPENDING_ENABLED && isPayPerView && (
        <View
          className="absolute z-10 bg-blue-600"
          style={{
            right: -80,
            top: 32,
            width: 240,
            transform: [{ rotate: "45deg" }],
            paddingVertical: 2,
          }}
        >
          <Text className="text-white text-[10px] font-bold text-center">{_copy("copy.2f51108189d2", { defaultValue: "PPV: " })}{payPerViewAmount} <TokenWord symbol={payPerViewTokenSymbol} size={10} />
            {isOwnerPost && ppvSalesCount != null ? _copy("copy.2e15e7cebe72", { defaultValue: "  ·  {{value1}} sold", value1: ppvSalesCount }) : ""}
          </Text>
        </View>
      )}
      {isLocked && (
        <View
          className="absolute z-10 bg-violet-600"
          style={{
            right: -80,
            bottom: 32,
            width: 240,
            transform: [{ rotate: "-45deg" }],
            paddingVertical: 2,
          }}
        >
          <Text className="text-white text-[10px] font-bold text-center">{_copy("copy.f35fec044f76", { defaultValue: "Lock: " })}{lockContentAmount} <TokenWord symbol={lockContentTokenSymbol} size={10} />
          </Text>
        </View>
      )}
      {/* The rounded media frame clips the flight, including during a scroll. */}
      {isCurrentlyLive && isVisible && (
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { zIndex: 30, elevation: 30 }]}>
          <LiveFeedReactionFlow
            streamId={liveReactionStreamId}
            self={selfLiveReaction}
            laneHeight={Math.round(liveMediaHeight * 0.6)}
          />
        </View>
      )}
    </Pressable>
  );

  // Minimal: media runs edge to edge while the text keeps its inset. Only the
  // picture bleeds — an audio post's player stays in the column with the text.
  const bleed = (node: React.ReactNode) =>
    isMinimal && !immersive && !flat && !desk && node ? (
      <View style={{ marginHorizontal: -MINIMAL_TEXT_INSET }}>{node}</View>
    ) : node;

  const renderContent = () => {
    switch (contentType) {
      case "live":
        return bleed(renderLiveThumbnail());
      // Shorts render identically to normal videos in the feed — same player
      // with full controls, no special "short" badge — to match the web app.
      case "short":
      case "video":
        return bleed(renderVideoThumbnail());
      case "audio": {
        // The song row sits on the card itself, the big player on its dark cover.
        const bountyInk = audioRow && isLight ? "#111114" : "#ffffff";
        const bountyChip = (
          <TouchableOpacity
            accessibilityLabel={t("drawers.bountyTitle")}
            onPress={handleBountyBadgePress}
            hitSlop={8}
            className={`flex-row items-center gap-1 ${audioRow ? "" : "rounded-xl bg-white/10 px-2 py-1"}`}
          >
            <Icon name="Gift" size={12} color={bountyInk} />
            <Text className="text-xs font-medium" style={{ color: bountyInk }}>{formatCompactNumber(bountyAmount)} <TokenWord symbol={bountyTokenSymbol} size={12} count={bountyAmount} /></Text>
          </TouchableOpacity>
        );
        const audio = (
          <FeedAudioContent gated={isActuallyGated} cover={audioRow || (audioDeck && !isActuallyGated) ? null : bleed(renderImageContent())}>
            {tokenId != null && !!audioSource && (
              // Keyed on the post: a fresh player per post rather than a
              // reset of its progress, duration, style, mute, lock-screen
              // claim, pending seek and recorded listen one by one.
              <AudioPostPlayer
                requiresAccess={!!isPayPerView || isLocked || !!(item as any).plansDetails?.length || item.visibility === "followers" || item.visibility === "direct"}
                key={postKey}
                audioUrl={getAudioUrl(audioSource)}
                duration={item.audioDuration || 0}
                tokenId={tokenId}
                isVisible={isVisible}
                isSignedIn={isSignedIn}
                title={audioRow ? overlayTitle || title : title}
                row={audioRow ? { onOpen: disablePress ? undefined : handleCaptionPress, big: cinematicFeed, badge: isBounty ? bountyChip : undefined } : undefined}
                artist={displayName}
                artworkUrl={item.imageUrl || item.thumbnailUrl ? getImageUrl(item.imageUrl || item.thumbnailUrl || '', FETCH_WIDTH) : undefined}
                topLeftAction={isBounty && !audioRow ? bountyChip : undefined}
                firstFeedPost={cinematicFeed && topChromeInset > 0}
                edgeToEdge={cinematicFeed}
                postPage={stage}
                // No cover above it: the player is the media, so it starts at the
                // same gap under the name row as photos and videos.
                flushTop={desk || !!audioDeck || !hasImages}
                labelUrl={avatar && avatar !== "default-avatar" ? avatar : undefined}
                deck={audioDeck && { ...audioDeck, liked, onLike: handleLikePress }}
              />
            )}
          </FeedAudioContent>
        );
        // The cinematic feed runs the player edge to edge like other media;
        // the rest of the post keeps its text inset.
        return audioRow ? <View style={{ marginTop: 12, marginHorizontal: cinematicFeed ? -CINEMATIC_TEXT_INSET : 0 }}>{audio}</View> : cinematicFeed ? <View style={{ marginHorizontal: -CINEMATIC_TEXT_INSET }}>{audio}</View> : audio;
      }
      case "image":
      default: {
        const rawMedia = renderImageContent();
        const media = rawMedia && photoTags.length > 0 && !isActuallyGated ? (
          <View>
            {rawMedia}
            <PhotoTagsOverlay tags={photoTags} onPressUser={showUserProfile} />
          </View>
        ) : rawMedia;
        const framedMedia = !soundtrackOnMedia || !media ? media : (
          <View>
            <View style={[{ overflow: "hidden" }, !edgeMedia && !immersive && { borderRadius: FEED_BENTO_RADIUS }]}>
              <SoundDrift playing={soundPlaying}>{media}</SoundDrift>
            </View>
            <SoundtrackBadge
              key={`sound-${postKey}`}
              variant="overlay"
              title={soundtrack!.title}
              creator={soundtrack!.creator}
              url={soundtrack!.url}
              isVisible={isVisible}
              onPlayingChange={setSoundPlaying}
              isLight={isLight}
            />
          </View>
        );
        // Keep the indicator outside the photo so tags and audio stay anchored to it.
        const showPosition = Platform.OS === "ios" && hasMultipleImages && !postPage && !immersive &&
          !isActuallyGated && !contentWarning.hidden && !matureGate.isGated && postLayout !== "comic";
        if (!showPosition) return bleed(framedMedia);
        return (
          <>
            {bleed(framedMedia)}
            <PhotoPosition galleryKey={String(tokenId)} total={galleryImages.length} isLight={isLight} />
          </>
        );
      }
    }
  };

  // A live post is a post: the same reaction bar as every other card, not a
  // stream-only heart. The heart posted to a counter on the stream document
  // that nothing else read, so a like on the feed never reached the post.
  const showActionBar = true;

  // Owners and already-entitled viewers can still read their PPV content.
  // Only unavailable purchases and reward entries are omitted on iOS.
  if (hiddenByStorefront) {
    return null;
  }

  // The song's own words, on the opened post only.
  const ownLyrics = fullContent && (isAudioPost || isVideo) && tokenId != null && !isHidden && !requiresVideoAccess
    && !isActuallyGated && !matureGate.isGated && !rawContentWarning.hidden ? (
    <OwnLyrics key={`lyrics-${postKey}`} tokenId={tokenId} kind={isAudioPost ? "audio" : "video"} has={!!(item as any).hasLyrics} />
  ) : null;

  // Duet / stitch / reaction credit and counts, as on web's video card.
  const lyricSongs = textOnly && streamInfo?.allowLyricSongs === true && tokenId != null && isPublicPost
    && !isHidden && !isActuallyGated && !matureGate.isGated && !rawContentWarning.hidden
    && (edits.quotePolicy ?? item.quotePolicy ?? "public") === "public" ? (
    <LyricSongs key={`songs-${postKey}`} tokenId={tokenId} viewer={userAddress}
      onMakeSong={() => requireAuth(() => navigation.navigate(ScreenNames.Root, {
        screen: ScreenNames.AIChat, params: { lyricsPostId: Number(tokenId) },
      }))} />
  ) : null;
  const remixCredits = isVideo && !isLive && tokenId != null ? <RemixCredits tokenId={tokenId} /> : null;
  photoViewerPostRef.current = () =>
    tokenId == null
      ? null
      : {
          tokenId,
          avatarUrl: avatar && avatar !== "default-avatar" ? avatar : undefined,
          displayName,
          username,
          address: minterAddress,
          isOwnPost: !!isOwnerPost,
          caption: [overlayTitle, displayCaption].filter((part) => part && part.trim()).join("\n"),
          liked,
          disliked,
          saved,
          reposted,
          likeCount,
          dislikeCount,
          commentCount,
          repostCount,
          shareCount,
          tipCount: totalTips,
          myReaction,
          reactionCounts,
          viewerAddress: userAddress,
          onLike: handleLikePress,
          onReact: handleReaction,
          onSave: handleSavePress,
          onInfo: handleInfoPress,
          onComment: handleCommentPress,
          onShare: handleOpenShare,
          onTip: canTip ? handleTipPress : undefined,
          onShowReactionInfo: isOwnerPost ? handleShowReactionInfo : undefined,
          onUserPress: handleUserPress,
        };

  const actionBar = showActionBar ? (
    <FeedActionBar
      liked={liked}
      disliked={disliked}
      saved={saved}
      reposted={reposted}
      likeCount={likeCount}
      dislikeCount={dislikeCount}
      commentCount={commentCount}
      repostCount={repostCount}
      shareCount={shareCount}
      tipCount={totalTips}
      onLike={handleLikePress}
      onReact={handleReaction}
      myReaction={myReaction}
      reactionCounts={reactionCounts}
      onComment={handleCommentPress}
      onCommentPressIn={handleCommentPressIn}
      onShare={handleOpenShare}
      onTip={canTip ? handleTipPress : undefined}
      tokenId={tokenId}
      viewerAddress={userAddress}
      onSave={handleSavePress}
      onInfo={handleInfoPress}
      onShowReactionInfo={
        isOwnerPost && tokenId != null ? handleShowReactionInfo : undefined
      }
      isVisible={isVisible}
    />
  ) : null;

  // Every sheet a card can open. They float over the screen, so where they
  // sit in the card's tree does not matter; both layouts mount the same set.
  // Drawn by CardSheets, which re-renders on its own when one opens or closes.
  const renderSheets = (open: CardSheetsOpen) => {
    const showComments = !!open.comments;
    const showStats = !!open.stats;
    const showReactionInfo = !!open.reactionInfo;
    const showTipModal = !!open.tip;
    const showAISheet = !!open.ai;
    const showAddToFolder = !!open.addToFolder;
    const showOptionsMenu = !!open.options;
    const showShareToDm = !!open.shareToDm;
    const showBoost = !!open.boost;
    const showShareSheet = !!open.share;
    return (
    <>
      {showComments && tokenId != null && (
        <CommentBottomSheet
          visible={showComments}
          onClose={() => setShowComments(false)}
          tokenId={tokenId}
          commentsDisabled={localCommentsDisabled}
          replyPolicy={edits.replyPolicy ?? item.replyPolicy}
          forKids={localForKids}
          postCreator={{ address: minterAddress, displayName, username }}
          split={splitComments}
          splitTopY={splitComments ? splitTopY : undefined}
        />
      )}

      {showStats && tokenId != null && (
        <PostStatsSheet visible={showStats} onClose={() => setShowStats(false)} tokenId={tokenId} />
      )}

      {showReactionInfo && tokenId != null && (
        <ReactionInfoSheet
          visible={showReactionInfo}
          onClose={() => setShowReactionInfo(false)}
          tokenId={tokenId}
        />
      )}

      {(TOKEN_SPENDING_ENABLED || RIFT_TIP_PURCHASES_AVAILABLE) && showTipModal && minterAddress && !minterUser?.hideBadgeAndBalance ? (
        <GlassTipSheet
          visible={showTipModal}
          onClose={() => setShowTipModal(false)}
          toAddress={minterAddress}
          tokenId={Number(tokenId) || 0}
          recipientName={displayName}
          recipientAvatar={avatar}
          tipContext="content"
          paymentChainId={chainId}
          giftTiers={isLive && isCurrentlyLive}
          giftOnStage
          onSuccess={(amount, _txHash, paid) => {
            if (isLive && isCurrentlyLive) playSentGift({ amount: paid?.giftAmount ?? amount, message: paid?.message }, minterAddress);
          }}
        />
      ) : null}

      {TOKEN_SPENDING_ENABLED && showPPVModal && isPayPerView && tokenId != null && minterAddress ? (
        <PPVSheet
          visible={showPPVModal}
          onClose={() => setShowPPVModal(false)}
          tokenId={tokenId}
          toAddress={minterAddress}
          amount={payPerViewAmount}
          tokenSymbol={payPerViewTokenSymbol}
          contentType={isVideo ? "video" : "image"}
          paymentChainId={payPerViewChainId}
          onSuccess={handlePPVSuccess}
        />
      ) : null}

      {TOKEN_SPENDING_ENABLED && showBountyModal && isBounty && tokenId != null && (
        <BountyInfoSheet
          chainId={(item as any).chainId || streamInfo?.addBountyChainId || 56}
          visible={showBountyModal}
          onClose={() => setShowBountyModal(false)}
          tokenId={tokenId}
          minter={minterAddress}
          bountyAmount={bountyAmount}
          bountyTokenSymbol={bountyTokenSymbol}
          firstXViewers={streamInfo?.addBountyFirstXViewers || 0}
          firstXComments={streamInfo?.addBountyFirstXComments || 0}
        />
      )}

      {showAISheet && tokenId != null && (
        <AskAISheet
          visible={showAISheet}
          onClose={() => setShowAISheet(false)}
          postId={tokenId}
          postContext={aiPostContext}
        />
      )}

      {showAddToFolder && tokenId != null && (
        <AddToFolderSheet
          visible={showAddToFolder}
          onClose={() => setShowAddToFolder(false)}
          tokenId={tokenId}
        />
      )}

      {showOptionsMenu && (
        <PostOptionsMenu
          visible={showOptionsMenu}
          onClose={() => setShowOptionsMenu(false)}
          tokenId={tokenId}
          isOwner={!!isOwnerPost}
          post={item}
          liveSharePublic={isLive ? isPublicPost : undefined}
          canReplaceVideo={
            !!isOwnerPost && !isLive && (contentType === "video" || contentType === "short")
          }
          // rawStatus doubles as the live-stream status on live posts, but a
          // live post is never 'signed', so the Mint post row cannot show up
          // on one by accident.
          postStatus={rawStatus}
          postChainId={(item as any).chainId}
          isHidden={isHidden}
          creatorDisplayName={displayName}
          creatorIdentifier={minterAddress || username || ""}
          isFollowing={isFollowingCreator}
          isFollowRequestPending={isFollowReqPending}
          currentTitle={localTitle}
          currentDescription={localDescription}
          currentArticleBody={localArticleBody}
          canListen={!isActuallyGated && !matureGate.isGated && !rawContentWarning.hidden && !isHidden &&
            (!!isOwnerPost || (!isLocked && !isBounty && (!streamInfo?.isPayPerView || ppvUnlocked)))}
          linkText={captionText}
          currentCategories={localCategories}
          currentCommentsDisabled={localCommentsDisabled}
          currentShopLinks={localShopLinks ?? (item as any).shopLinks}
          currentContentRating={localContentRating}
          currentForKids={localForKids}
          currentSpoilerText={edits.spoilerText ?? item.spoilerText}
          currentQuotePolicy={edits.quotePolicy ?? item.quotePolicy}
          currentLicense={edits.license ?? item.license}
          currentReplyPolicy={edits.replyPolicy ?? item.replyPolicy}
          currentVisibility={edits.visibility ?? shownVisibility(item)}
          currentLayout={postLayout === "comic" ? "comic" : null}
          photoCount={galleryImages.length}
          onLayoutChange={isOwnerPost ? handleLayoutChange : undefined}
          // A live post keeps "Report content" whenever it carries its post
          // id, which is all the content report needs.
          hideReportContent={isLive && !/^\d+$/.test(String(tokenId))}
          hideEdit={isLive && !/^\d+$/.test(String(tokenId))}
          isAudio={isAudioPost}
          onFollowChange={handleFollowChange}
          onVisibilityChange={handleVisibilityChange}
          onEditSuccess={handleEditSuccess}
          onDeleteSuccess={handleDeleteSuccess}
          onSendToDm={isSignedIn ? () => setShowShareToDm(true) : undefined}
          onTagPeople={isOwnerPost && tokenId != null && galleryImages.length > 0 && !isVideo && !isLive ? () => setShowPhotoTagger(true) : undefined}
          onRemoveMyTag={!isOwnerPost && iAmTagged && tokenId != null ? handleRemoveMyTag : undefined}
          onAddQuiz={isOwnerPost && !hasQuiz && tokenId != null && /^\d+$/.test(String(tokenId)) && !isLive ? () => setShowQuizEditor(true) : undefined}
          quick={tokenId != null && !isLive ? {
            myReaction,
            onReact: handleReaction,
            onComment: handleCommentPress,
            reposted,
            onRepost: isPublicPost ? handleConfirmRepost : undefined,
            onUndoRepost: handleUndoRepost,
            onQuote: quoteId != null ? handleQuotePress : undefined,
            onTip: !isOwnerPost && canTip ? handleTipPress : undefined,
            text: [localTitle, captionText].filter(Boolean).join("\n\n"),
            look: menuHost?.look,
          } : undefined}
          copyMedia={copyMediaRow}
          // The sheet is mounted below rather than inside the menu: the menu is
          // conditionally rendered, so onClose unmounts it and any state set in
          // the same handler goes with it.
          // Boosts spend badge allowances, which come from holding tokens, so
          // the iPhone app leaves them out (App Store 3.1.1).
          onBoostPress={
            TOKEN_SPENDING_ENABLED && isOwnerPost && isSignedIn ? () => setShowBoost(true) : undefined
          }
          onGiftBoostPress={
            TOKEN_SPENDING_ENABLED && !isOwnerPost && isSignedIn && canGiftBoost
              ? () => setShowBoost(true)
              : undefined
          }
          onTranslatePress={handleTranslate}
          onTranslateImagePress={hasImages ? handleTranslateImage : undefined}
          canCast={isVideo && !isLive && !isActuallyGated && !matureGate.isGated}
          onDownloadImage={canDownloadImage ? () => void downloadGalleryImage(galleryImages, String(tokenId)).then((saved) => { if (saved) reportPostDownload(tokenId); }) : undefined}
          onDownloadVideo={isVideo && !isLive && !isActuallyGated && !matureGate.isGated
            ? () => { const url = postFileUrl; if (url) void downloadVideo({ url, title: localTitle || "video", username: minterUser?.username || item.minterUsername, postId: tokenId, thumbnail: thumbnail || null, avatarUrl: avatarSource ? cdnImageSource(getAvatarUrl(avatarSource, 0)) : undefined }); }
            : undefined}
          onRemix={isVideo && !isLive && isPublicPost && !isHidden && !requiresVideoAccess && !isActuallyGated && !matureGate.isGated && !rawContentWarning.hidden && !!postFileUrl && tokenId != null
            ? mode => requireAuth(() => navigation.navigate(ScreenNames.VideoRemix, { mode, tokenId, videoUrl: postFileUrl, sourceUrl: shareUrl, title: localTitle || "Remix", creator: minterUser?.username || item.minterUsername || displayName }))
            : undefined}
          canDub={isVideo && !isLive && !isActuallyGated}
          canMarkSegments={isVideo && !isLive && !isActuallyGated}
          // Also on the action bar as icons. Both are wanted: the icon is for
          // the thumb, the labelled row is for anyone who opens the menu
          // looking for the action by name.
          isSaved={saved}
          onToggleSave={handleSavePress}
          onInfoPress={handleInfoPress}
          onAskAi={handleAiPress}
        />
      )}

      {showHoldGate && <HoldGateSheet visible={showHoldGate} onClose={closeHoldGate} post={item} />}

      {showShareToDm && tokenId != null && (
        <ShareToDmSheet
          visible={showShareToDm}
          onClose={() => setShowShareToDm(false)}
          url={shareUrl}
          postTitle={localTitle || undefined}
        />
      )}

      {showBoost && tokenId != null && (
        <BoostSheet
          visible={showBoost}
          onClose={() => setShowBoost(false)}
          tokenId={tokenId}
          postTitle={localTitle || undefined}
          // Decides which HALF of the ladder the sheet offers: a gift only
          // lands on somebody else's post, everything else only on your own.
          isOwnPost={!!isOwnerPost}
        />
      )}

      {showShareSheet && tokenId != null && (
        <ShareSheet
          visible={showShareSheet}
          onClose={() => setShowShareSheet(false)}
          isReposted={reposted}
          onRepost={handleConfirmRepost}
          onUndoRepost={handleUndoRepost}
          onQuote={handleQuotePress}
          canQuote={quoteId != null}
          canRepost={isPublicPost}
          onCopyLink={handleCopyLink}
          onSendToDm={isSignedIn && isPublicPost ? () => setShowShareToDm(true) : undefined}
          onShareToPublicChat={isLive && (isCurrentlyLive || replayUrl)
            && /^[1-9]\d*$/.test(String(tokenId))
            && !videoNeedsAccess({
              visibility: edits.visibility ?? item.visibility ?? stream?.visibility,
              streamInfo,
              plansDetails: (item as any).plansDetails ?? stream?.plansDetails,
            })
            ? () => requireAuth(() => navigation.navigate(ScreenNames.LiveChat, { sharedLiveTokenId: String(tokenId) }))
            : undefined}
          screenshotTokenId={canScreenshot ? tokenId : undefined}
          // Any public post the ⋯ menu could put on a Moment, not just lives.
          onShareToMoment={isPublicPost && canShareToMoment(item) && /^\d+$/.test(String(tokenId))
            ? () => requireAuth(() => openPostMoment(Number(tokenId), item))
            : undefined}
          embedTokenId={isPublicPost ? tokenId : undefined}
          shareUrl={tokenId != null ? (isLive ? withLiveShareRef(shareUrl, isPublicPost) : shareUrl) : undefined}
        />
      )}

      {!!activeCashtag && (
        <CashtagSheet
          visible={!!activeCashtag}
          symbol={activeCashtag || ""}
          onClose={() => setActiveCashtag(null)}
        />
      )}

      {showImgTranslationSheet && (
        <ImageTranslationSheet
          visible={showImgTranslationSheet}
          onClose={() => { setShowImgTranslationSheet(false); clearImgResult(); }}
          isLoading={imgTranslating}
          error={imgTranslateError}
          result={imgTranslateResult}
          pages={imgTranslatePages}
        />
      )}
    </>
    );
  };
  const cardSheets = <CardSheets postKey={postKey} control={sheetControl} render={renderSheets} onAnyOpenChange={isMenuHost ? setAnySheetOpen : undefined} />;
  const sheets = showPhotoTagger || showQuizEditor ? (
    <>
      {cardSheets}
      {showPhotoTagger && (
        <PhotoTagSheet
          visible={showPhotoTagger}
          images={galleryImages}
          initialTags={photoTags}
          onClose={() => setShowPhotoTagger(false)}
          onDone={savePhotoTags}
        />
      )}
      {showQuizEditor && tokenId != null && (
        <QuizEditorSheet
          visible={showQuizEditor}
          tokenId={Number(tokenId)}
          onClose={() => setShowQuizEditor(false)}
          onSaved={() => setQuizAdded(true)}
        />
      )}
    </>
  ) : cardSheets;

  // Grid and list menus never need a second post renderer behind them.
  if (isMenuHost) return sheets;

  if (tabletPortrait) {
    return (
      <GestureDetector gesture={scrubBoundary.gesture}>
        <Pressable
          testID="tablet-portrait-feed-card"
          onLayout={e => { if (e.nativeEvent.layout.width > 0) setTabletColumnWidth(e.nativeEvent.layout.width); }}
          onPress={disablePress ? undefined : handleCardPress}
          onLongPress={holdMenu}
          delayLongPress={holdMenu ? 450 : undefined}
          disabled={disablePress}
          style={isMinimal || cinematicFeed ? {
            padding: 12, marginVertical: 6,
            borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: MINIMAL_HAIRLINE,
          } : lineSep ? {
            paddingVertical: 18, paddingHorizontal: 0,
            borderBottomWidth: hideDivider ? 0 : 1, borderBottomColor: isLight ? LIGHT_BENTO_LINE : 'rgba(255,255,255,0.12)',
          } : skin ? [skin.card, { padding: 12, marginVertical: 6 }, frosted && { backgroundColor: 'transparent' }] : {
            borderWidth: 1, borderColor: colourful ? '#57468d' : isLight ? LIGHT_BENTO_LINE : 'rgba(255,255,255,0.12)', borderRadius: FEED_BENTO_RADIUS,
            ...panelShadow,
            backgroundColor: colourful ? '#1d1745' : theme === 'system' ? 'transparent' : 'rgba(255,255,255,0.03)',
            padding: 12, marginVertical: 6,
          }}
        >
          {frosted && !isMinimal && !cinematicFeed && !lineSep ? <CardFrost page radius={Number(skin!.card.borderRadius ?? 0)} tint={skin!.card.backgroundColor} /> : null}
          {xmasSnow && !isMinimal && !cinematicFeed && !lineSep ? <XmasSnowCap radius={skin ? Number(skin.card.borderRadius ?? 0) : FEED_BENTO_RADIUS} /> : null}
          {repostLabel ? <View className="flex-row items-center gap-1.5 mb-2"><Icon name="Repeat2" size={14} color="#9CA3AF" /><Text numberOfLines={1} className="text-xs text-theme-neutrals-400">{repostLabel}</Text></View> : null}
          <View style={{ flexDirection: 'row', gap: SCREEN_WIDTH < 768 ? 16 : 24, alignItems: 'stretch' }}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <FeedCardHeader
                postPage={postPage}
                onFollowChange={handleFollowChange}
                coAuthors={coAuthorState.users}
                shopTokenId={tokenId}
                boosted={isBoosted}
                onBoostedPress={goToSuperPowers}
                avatarUrl={avatar} displayName={displayName} username={username} address={minterAddress}
                badgeImage={badgeImg} onUserPress={handleUserPress} onMenuPress={handleOpenOptions}
                onBoostPress={TOKEN_SPENDING_ENABLED && isOwnerPost && isSignedIn && tokenId != null ? handleBoostPress : undefined}
                isHidden={isHidden}
              />
              <PostTapSurface resetKey={postKey} immediatePress={!textOnly} onPressIntent={warmPost} onReaction={handleVideoTapReaction} onPress={disablePress ? undefined : handleCaptionPress} onHold={holdMenu}>
                <FeedCaption tapExpand={captionTapExpand} resetKey={postKey} statsTokenId={tokenId} title={overlayTitle || undefined} description={displayCaption || undefined}
                  variant="portrait" compactPortrait={SCREEN_WIDTH < 768} maxLines={4} showCategories={false} flagged={item.communityAlertStatus === "pending"}
                  onCategoryPress={onCategorySelect} onCashtagPress={setActiveCashtag} />
              </PostTapSurface>
              {hasSoundtrack && !soundtrackOnMedia && !isVideo && <View className="mt-2"><SoundtrackBadge key={`sound-${postKey}`} title={soundtrack.title} creator={soundtrack.creator} url={soundtrack.url} isVisible={isVisible} /></View>}
              {(item as any).isQuotePost && <QuotedPostEmbed key={`quote-${postKey}`} quotedPost={(item as any).quotedPost} quotedTokenId={(item as any).quotedTokenId} revoked={(item as any).quoteRevoked} quoteTokenId={tokenId ?? undefined} />}
              <ImmersiveLookContext.Provider value={look}><DehubLinkCards links={dehubLinks} small={isVideo || isLive || hasImages} /></ImmersiveLookContext.Provider>
              {lyricSongs}
              {remixCredits}
              {item?.desoArchive ? <DesoArchiveCard key={`deso-${postKey}`} archive={item.desoArchive} /> : <ImmersiveLookContext.Provider value={look}><LinkPreviewCard key={`link-${postKey}`} text={captionText} statsTokenId={tokenId} hidden={item?.hiddenLinkPreviews} small={isVideo || isLive || hasImages} /></ImmersiveLookContext.Provider>}
              <AssetRefCards refs={assetRefs} />
              {ownLyrics}
              {postFile && <PostFileCard key={`file-${postKey}`} tokenId={tokenId} file={postFile} isOwnPost={!!isOwnerPost} />}
              {tokenId != null && <PollCard key={`poll-${postKey}`} tokenId={Number(tokenId)} pollOwnerAddress={minterAddress} postTranslated={isTranslated} glow={pollGlow} onPollState={lookOn ? onPollState : undefined} />}
              {tokenId != null && hasQuiz && <QuizCard key={`quiz-${postKey}`} tokenId={Number(tokenId)} />}
              <ShopBoard key={`shop-${postKey}`} tokenId={tokenId} links={localShopLinks ?? (item as any).shopLinks} listingCount={localShopListingCount ?? (item as any).shopListingCount} />
              <View style={{ marginTop: 'auto', paddingTop: 16 }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 12 }}>
                  <PostMetaItems downloads={item.downloads} license={edits.license ?? item.license} createdAt={createdAt || undefined} boosted={isBoosted} onStatsPress={openStats} icon="Eye" count={formatCompactNumber(views)} visibility={edits.visibility ?? shownVisibility(item)} />
                  {showTranslate && <TranslateButton isTranslated={isTranslated} isLoading={translating} detectedLanguage={translationSourceLang} onTranslate={handleTranslate} onShowOriginal={handleShowOriginal} inline />}
                </View>
                {actionBar}
              </View>
            </View>
            <View style={{ width: tabletVideoWidth }}>{renderVideoThumbnail()}</View>
          </View>
          {sheets}
        </Pressable>
      </GestureDetector>
    );
  }

  if (stage) {
    const stageMedia = immersive && !matureGate.isGated && !(watchPage && contentWarning.hidden);
    const reportAnchor = (e: LayoutChangeEvent) => {
      const { y, width, height } = e.nativeEvent.layout;
      if (width === 0) return;
      onStageAnchor?.(y + height);
    };
    const stageQuotes = (item as any).quotes ?? 0;
    return (
      <View style={styles.stage} testID="post-stage">
        {stageMedia ? (
          <View style={{ marginHorizontal: -IMMERSIVE_INSET, marginBottom: 12 }} onLayout={reportAnchor}>
            {renderContent()}
            {!retainFeedNav && !postVideo && !postImage && <PostStageChrome overMedia />}
          </View>
        ) : (
          !retainFeedNav && <PostStageChrome overMedia={false} />
        )}
        <PostStageCreator
          avatarUrl={avatar}
          displayName={displayName}
          username={username}
          address={minterAddress}
          followers={!isOwnerPost && !parseFollowLists((minterUser as any)?.customs).showCounts ? undefined : minterUser?.followers ?? item.minterFollowers}
          badgeImage={badgeImg}
          onUserPress={handleUserPress}
          showFollow={!isOwnerPost && !!minterAddress}
          following={isFollowingCreator}
          pending={isFollowReqPending}
          onFollow={handleStageFollow}
          onMore={handleOpenOptions}
          shopTokenId={tokenId}
        />
        {contentWarning.hidden ? (
          <ContentWarningGate text={contentWarning.text} onReveal={openContentWarning} />
        ) : matureGate.isGated ? (
          <MatureContentGate onReveal={matureGate.reveal} />
        ) : (
          <>
            <View onLayout={stageMedia ? undefined : reportAnchor}>
              {!immersive && renderContent()}
            </View>
            {hasSoundtrack && !isActuallyGated && !isVideo && (
              <View className="mt-2">
                <SoundtrackBadge
                  key={`sound-${postKey}`}
                  title={soundtrack.title}
                  creator={soundtrack.creator}
                  url={soundtrack.url}
                  isVisible={isVisible}
                />
              </View>
            )}
            {!!localArticleBody && (
              <View className="mt-3">
                <ArticleCover
                  look={articleUi}
                  label={t("articles.label")}
                  title={(isTranslated ? translatedTexts.title : localTitle) || undefined}
                  coverUri={item.articleImageUrl ? buildFeedImageUrls([item.articleImageUrl], FETCH_WIDTH)[0] : undefined}
                  meta={[postDate ? formatArticlePostDate(postDate, i18n.language) : null, t("articles.minRead", { count: articleReadingMinutes(localArticleBody) })].filter(Boolean).join(" · ")}
                  hero
                />
              </View>
            )}
            <FeedCaption
              big={big}
              resetKey={postKey}
              statsTokenId={tokenId}
              title={localArticleBody ? undefined : (isTranslated ? translatedTexts.title : localTitle) || undefined}
              description={displayCaption || undefined}
              categories={localCategories}
              onCategoryPress={onCategorySelect}
              onCashtagPress={setActiveCashtag}
              maxLines={3}
              showCategories={false}
              flagged={item.communityAlertStatus === "pending"}
            />
            {!!localArticleBody && (canReadArticle ? (
              <View className="mt-4"><ArticleReaderBody body={articleBody || localArticleBody} look={articleUi} /></View>
            ) : (
              <View className="mt-3 flex-row">
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: articleUi.line, borderRadius: articleUi.radius ? 999 : 0, paddingHorizontal: 12, paddingVertical: 6 }}>
                  <Icon name="BookOpen" size={15} color={articleUi.ink2} />
                  <Text style={{ color: articleUi.ink2, fontSize: 13 }}>{t("articles.read")}</Text>
                </View>
              </View>
            ))}
            {(item as any).isQuotePost && (
              <QuotedPostEmbed
                key={`quote-${postKey}`}
                quotedPost={(item as any).quotedPost}
                quotedTokenId={(item as any).quotedTokenId}
                revoked={(item as any).quoteRevoked}
                quoteTokenId={tokenId ?? undefined}
              />
            )}
            <ImmersiveLookContext.Provider value={look}><DehubLinkCards links={dehubLinks} small={isVideo || isLive || hasImages} /></ImmersiveLookContext.Provider>
            {lyricSongs}
            {remixCredits}
            {item?.desoArchive ? <DesoArchiveCard key={`deso-${postKey}`} archive={item.desoArchive} /> : <ImmersiveLookContext.Provider value={look}><LinkPreviewCard key={`link-${postKey}`} text={captionText} statsTokenId={tokenId} hidden={item?.hiddenLinkPreviews} small={isVideo || isLive || hasImages} /></ImmersiveLookContext.Provider>}
            <AssetRefCards refs={assetRefs} />
          </>
        )}
        {ownLyrics}
        {postFile && <PostFileCard key={`file-${postKey}`} tokenId={tokenId} file={postFile} isOwnPost={!!isOwnerPost} />}
        {tokenId != null && !isLive && (
          <PollCard key={`poll-${postKey}`} tokenId={Number(tokenId)} pollOwnerAddress={minterAddress} postTranslated={isTranslated} glow={pollGlow} onPollState={lookOn ? onPollState : undefined} />
        )}
        {tokenId != null && hasQuiz && !isLive && <QuizCard key={`quiz-${postKey}`} tokenId={Number(tokenId)} />}
        {!isLive && (
          <ShopBoard
            key={`shop-${postKey}`}
            tokenId={tokenId}
            links={localShopLinks ?? (item as any).shopLinks}
            listingCount={localShopListingCount ?? (item as any).shopListingCount}
          />
        )}
        <View className="flex-row flex-wrap items-center gap-3 pt-2" testID="post-stage-meta">
          <PostMetaItems downloads={item.downloads} license={edits.license ?? item.license} createdAt={createdAt || undefined} boosted={isBoosted} onStatsPress={openStats} icon={isAudioPost ? "Headphones" : isLive ? "Radio" : "Eye"} count={formatCompactNumber(views)} visibility={edits.visibility ?? shownVisibility(item)} />
          {showTranslate && (
            <TranslateButton
              isTranslated={isTranslated}
              isLoading={translating}
              detectedLanguage={translationSourceLang}
              onTranslate={handleTranslate}
              onShowOriginal={handleShowOriginal}
              inline
            />
          )}
        </View>
        {postVideo && <PostStageActions onBoost={isOwnerPost && isSignedIn && tokenId != null ? handleBoostPress : undefined} />}
        {/* The feed's own row, not boxed tiles: the post page reads the same
            as the card it was opened from. Share opens "Repost & share", which
            also lists the quotes and reposts. */}
        <View testID="post-stage-actions">
          <FeedActionBar
            liked={liked}
            disliked={disliked}
            saved={saved}
            reposted={reposted}
            likeCount={likeCount}
            dislikeCount={dislikeCount}
            commentCount={commentCount}
            repostCount={repostCount}
            shareCount={shareCount}
            tipCount={totalTips}
            onLike={handleLikePress}
            onReact={handleReaction}
            myReaction={myReaction}
            reactionCounts={reactionCounts}
            onComment={handleCommentPress}
            onShare={handleOpenRepostSheet}
            onTip={canTip ? handleTipPress : undefined}
            tokenId={tokenId}
            viewerAddress={userAddress}
            onSave={handleSavePress}
            onInfo={handleInfoPress}
            onShowReactionInfo={isOwnerPost && tokenId != null ? handleShowReactionInfo : undefined}
            isVisible={isVisible}
          />
        </View>
        {sheets}
        {showRepostSheet && tokenId != null && (
          <RepostShareSheet
            visible={showRepostSheet}
            onClose={() => setShowRepostSheet(false)}
            isReposted={reposted}
            onRepost={handleConfirmRepost}
            onUndoRepost={handleUndoRepost}
            onQuote={handleQuotePress}
            canQuote={quoteId != null}
            canRepost={isPublicPost}
            onCopyLink={handleCopyLink}
            shareUrl={shareUrl}
            liveShare={isLive}
            tokenId={tokenId ?? undefined}
            shareText={localTitle || undefined}
            quoteCount={stageQuotes}
            repostCount={Math.max(0, repostCount - stageQuotes)}
            onViewQuotes={() => openRepostQuoteList("quotes")}
            onViewReposts={() => openRepostQuoteList("reposts")}
            embedTokenId={isPublicPost ? tokenId : undefined}
            screenshotTokenId={canScreenshot ? tokenId : undefined}
          />
        )}
      </View>
    );
  }

  if (cinematicFeed) {
    const lightRow = isLight && videoHeaderBelow;
    const embeds = (matureGate.isGated || contentWarning.hidden) ? null : (
      <>
        {(item as any).isQuotePost && (
          <QuotedPostEmbed
            key={`quote-${postKey}`}
            quotedPost={(item as any).quotedPost}
            quotedTokenId={(item as any).quotedTokenId}
            revoked={(item as any).quoteRevoked}
            quoteTokenId={tokenId ?? undefined}
          />
        )}
        <ImmersiveLookContext.Provider value={look}><DehubLinkCards links={dehubLinks} small={isVideo || isLive || hasImages} /></ImmersiveLookContext.Provider>
        {remixCredits}
        {item?.desoArchive ? <DesoArchiveCard key={`deso-${postKey}`} archive={item.desoArchive} /> : <ImmersiveLookContext.Provider value={look}><LinkPreviewCard key={`link-${postKey}`} text={captionText} statsTokenId={tokenId} hidden={item?.hiddenLinkPreviews} small={isVideo || isLive || hasImages} /></ImmersiveLookContext.Provider>}
        <AssetRefCards refs={assetRefs} />
      </>
    );
    const translateButton = showTranslate ? (
      <TranslateButton
        isTranslated={isTranslated}
        isLoading={translating}
        detectedLanguage={translationSourceLang}
        onTranslate={handleTranslate}
        onShowOriginal={handleShowOriginal}
        inline
      />
    ) : null;
    const soundtrackBadge = hasSoundtrack && !isActuallyGated && !soundtrackOnMedia && !isVideo ? (
      <View className="mt-2">
        <SoundtrackBadge
          key={`sound-${postKey}`}
          title={soundtrack.title}
          creator={soundtrack.creator}
          url={soundtrack.url}
          isVisible={isVisible}
        />
      </View>
    ) : null;
    const photoHeader = cinematicMedia && !chipOverMedia ? (
      <View style={{ paddingHorizontal: CINEMATIC_TEXT_INSET, paddingTop: firstImageHeaderBelow ? 10 : leadInset }}>
              <FeedCardHeader
                postPage={postPage}
                onFollowChange={handleFollowChange}
                coAuthors={coAuthorState.users}
                shopTokenId={tokenId}
                boosted={isBoosted}
                onBoostedPress={goToSuperPowers}
                avatarUrl={avatar}
                displayName={displayName}
                username={username}
                address={minterAddress}
                badgeImage={badgeImg}
                onUserPress={handleUserPress}
                onMenuPress={handleOpenOptions}
                onBoostPress={
                  TOKEN_SPENDING_ENABLED && isOwnerPost && isSignedIn && tokenId != null
                    ? handleBoostPress
                    : undefined
                }
                isHidden={isHidden}
              />
            </View>
    ) : null;
    const photoMedia = cinematicMedia && !chipOverMedia ? (
      <View style={{ backgroundColor: "#000" }}>
              <FeedBleedContext.Provider value={feedBleed}>
                {renderContent()}
              </FeedBleedContext.Provider>
            </View>
    ) : null;
    const labels = hasLabels ? (
      <View style={{ paddingHorizontal: CINEMATIC_TEXT_INSET, paddingBottom: 8, paddingTop: firstImageHeaderBelow ? 10 : chromeInset - textTopInset, gap: 6 }}>
        {repostLabel ? (
          <View className="flex-row items-center gap-1.5">
            <Icon name="Repeat2" size={14} color="#9CA3AF" />
            <Text numberOfLines={1} className="text-xs text-theme-neutrals-400">{repostLabel}</Text>
          </View>
        ) : null}
      </View>
    ) : null;

    return (
      <GestureDetector gesture={scrubBoundary.gesture}>
      <Pressable
        collapsable={false}
        onPress={disablePress ? undefined : handleCardPress}
        onLongPress={holdMenu}
        delayLongPress={holdMenu ? 450 : undefined}
        disabled={disablePress}
        // No bento: the post steps out over the list's side padding so its
        // media spans the screen, and posts are split by a hairline across
        // the whole width with 12pt of room either side of it.
        onLayout={handleFeedLayout}
        // Media starts under the capsule; a leading text card clears it.
        style={[styles.cinematicPost, { marginHorizontal: -minimalGutter }, chromeInset ? { paddingTop: textTopInset } : null, hideDivider ? { borderBottomWidth: 0 } : null]}
      >
        {!firstImageHeaderBelow && labels}
        {cinematicMedia && !chipOverMedia ? (
          // Square and wide landing videos keep the same plain header as photos.
          <>
            {!firstImageHeaderBelow && photoHeader}
            {photoMedia}
            {firstImageHeaderBelow && <>{labels}{photoHeader}</>}
          </>
        ) : cinematicMedia ? (
          // Raised while the tools menu is open so it hangs over the caption.
          <View style={{ backgroundColor: "#000", paddingTop: phoneVideoRow && firstVideoAspect >= 1 ? leadInset : 0, zIndex: toolsOpen ? 10 : 0 }}>
            <FeedBleedContext.Provider value={feedBleed}>
              {renderContent()}
            </FeedBleedContext.Provider>
            {!videoHeaderBelow && !chipAtBottom && (contentType === "video" || contentType === "short") && (
              <LinearGradient pointerEvents="none" colors={["rgba(0,0,0,0.38)", "transparent"]}
                style={{ position: "absolute", top: 0, left: 0, right: 0, height: 112 }} />
            )}
            <View
              pointerEvents="box-none"
              style={[
                styles.cinematicChrome,
                !lightRow && (chipAtBottom
                  ? [styles.cinematicBottom, mediaBarUp && styles.cinematicBottomLifted]
                  : styles.cinematicTop),
                lightRow && { backgroundColor: LIGHT_PAGE_FILL },
                videoHeaderBelow && { position: "relative", left: 0, right: 0, bottom: 0, alignItems: "center", paddingHorizontal: CINEMATIC_TEXT_INSET, paddingTop: 10 },
              ]}
            >
              <CinematicAuthorChip
                lightRow={lightRow}
                avatarUrl={avatar}
                displayName={displayName}
                username={username}
                address={minterAddress}
                badgeImage={badgeImg}
                meta={username ? `@${username.replace(/^@/, "")}` : ""}
                onPress={handleUserPress}
              />
              <View pointerEvents="box-none" style={videoHeaderBelow || chipAtBottom ? styles.cinematicBareButtons : styles.cinematicButtons}>
                {isHidden && <CinematicIconButton lightRow={lightRow} icon="EyeOff" label={t("settings.hiddenOption")} bare={videoHeaderBelow || chipAtBottom} />}
                {isOwnerPost && isSignedIn && tokenId != null && (videoHeaderBelow || (contentType !== "video" && contentType !== "short")) && (
                  <CinematicIconButton lightRow={lightRow} icon="Zap" label={t("feedCard.boostPost")} onPress={handleBoostPress} bare={videoHeaderBelow || chipAtBottom} />
                )}
                {mediaTools && mediaTools.length > 0 && (
                  <CinematicIconButton
                    lightRow={lightRow}
                    icon="Plus"
                    label={t("settings.title")}
                    active={toolsOpen}
                    onPress={() => setToolsOpen(!toolsOpen)}
                    bare={videoHeaderBelow || chipAtBottom}
                  />
                )}
                {videoHeaderBelow && (
                  <PostShopButton tokenId={tokenId}>
                    {(open) => <CinematicIconButton lightRow={lightRow} icon="ShoppingCart" label={t("fractions.forSaleTab")} onPress={open} bare />}
                  </PostShopButton>
                )}
                {videoHeaderBelow && (
                  <CinematicIconButton lightRow={lightRow} icon="EllipsisVertical" label={t("player.moreOptions")} onPress={handleOpenOptions} bare alignEnd />
                )}
              </View>
            </View>
            {toolsOpen && mediaTools && mediaTools.length > 0 && (
              <CinematicToolsMenu
                tools={mediaTools}
                fromBottom={chipAtBottom ? bottomBand + 8 : undefined}
                onClose={() => setToolsOpen(false)}
              />
            )}
          </View>
        ) : (
          <View style={{ paddingHorizontal: CINEMATIC_TEXT_INSET, paddingTop: leadInset }}>
            <FeedCardHeader
              postPage={postPage}
              onFollowChange={handleFollowChange}
                coAuthors={coAuthorState.users}
              shopTokenId={tokenId}
              boosted={isBoosted}
              onBoostedPress={goToSuperPowers}
              avatarUrl={avatar}
              displayName={displayName}
              username={username}
              address={minterAddress}
              badgeImage={badgeImg}
              onUserPress={handleUserPress}
              onMenuPress={handleOpenOptions}
              onBoostPress={
                TOKEN_SPENDING_ENABLED && isOwnerPost && isSignedIn && tokenId != null
                  ? handleBoostPress
                  : undefined
              }
              isHidden={isHidden}
            />
            {contentWarning.hidden ? (
              <ContentWarningGate text={contentWarning.text} onReveal={openContentWarning} />
            ) : matureGate.isGated ? (
              // In place of the media, so edge to edge like the media.
              <View style={{ marginHorizontal: -CINEMATIC_TEXT_INSET }}>
                <MatureContentGate onReveal={matureGate.reveal} edgeToEdge />
              </View>
            ) : (
              <>
                {renderContent()}
                {soundtrackBadge}
                <PostTapSurface
                  resetKey={postKey}
                  immediatePress={!textOnly}
                  onReaction={handleVideoTapReaction}
                  onPress={disablePress ? undefined : handleCaptionPress}
                  onHold={holdMenu}
                >
                  {localArticleBody ? (
                    <ArticleLook
                      title={overlayTitle || undefined}
                      cover={item.articleImageUrl ? buildFeedImageUrls([item.articleImageUrl], FETCH_WIDTH)[0] : undefined}
                      minutes={articleReadingMinutes(localArticleBody)}
                      font={articleUi.font}
                    />
                  ) : !wordsAsked && (
                    <FeedCaption
                      tapExpand={captionTapExpand} resetKey={postKey}
                      statsTokenId={tokenId}
                      title={audioRow ? undefined : overlayTitle || undefined}
                      description={displayCaption || undefined}
                      categories={localCategories}
                      onCategoryPress={onCategorySelect}
                      onCashtagPress={setActiveCashtag}
                      showCategories={false}
                      flagged={item.communityAlertStatus === "pending"}
                      variant={isAudioPost ? "default" : "large"}
                      big={big}
                    />
                  )}
                </PostTapSurface>
              </>
            )}
          </View>
        )}
        <View style={{ paddingHorizontal: CINEMATIC_TEXT_INSET }}>
          {chipOverMedia && !videoHeaderBelow ? (
            // Options sit off the picture, at the top right of the caption,
            // inset from the edge like the text is on the left.
            <View style={[styles.captionOptions, { width: undefined, flexDirection: "row", alignItems: "center" }]}>
              {(contentType === "video" || contentType === "short") && isOwnerPost && isSignedIn && tokenId != null && (
                <CinematicIconButton icon="Zap" label={t("feedCard.boostPost")} onPress={handleBoostPress} bare />
              )}
              <PostShopButton tokenId={tokenId}>
                {(open) => <CinematicIconButton icon="ShoppingCart" label={t("fractions.forSaleTab")} onPress={open} bare />}
              </PostShopButton>
              <Pressable onPress={handleOpenOptions} hitSlop={6} accessibilityRole="button" accessibilityLabel={t("player.moreOptions")} style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center" }}>
                <View style={{ left: 20 * (10 / 24) }}>
                  <Icon name="EllipsisVertical" size={20} color="#FFFFFF" />
                </View>
              </Pressable>
            </View>
          ) : null}
          {cinematicMedia ? (
            // The caption sits under the media, then the soundtrack.
            <>
              <PostTapSurface
                resetKey={postKey}
                immediatePress={!textOnly}
                onReaction={handleVideoTapReaction}
                onPress={disablePress ? undefined : handleCaptionPress}
                onHold={holdMenu}
              >
                <View style={[{ paddingTop: 10 }, chipOverMedia && !videoHeaderBelow && [styles.captionBesideOptions, (contentType === "video" || contentType === "short") && isOwnerPost && isSignedIn && tokenId != null && { paddingRight: 64 }]]}>
                  <FeedCaption
                    tapExpand={captionTapExpand} resetKey={postKey}
                    statsTokenId={tokenId}
                    title={overlayTitle || undefined}
                    description={displayCaption || undefined}
                    variant="media"
                    flagged={item.communityAlertStatus === "pending"}
                  />
                </View>
              </PostTapSurface>
              {soundtrackBadge}
            </>
          ) : null}
          {embeds}
          {ownLyrics}
          {postFile && <PostFileCard key={`file-${postKey}`} tokenId={tokenId} file={postFile} isOwnPost={!!isOwnerPost} />}
          {tokenId != null && !isLive && (
            <PollCard key={`poll-${postKey}`} tokenId={Number(tokenId)} pollOwnerAddress={minterAddress} postTranslated={isTranslated} glow={pollGlow} onPollState={lookOn ? onPollState : undefined} />
          )}
          {tokenId != null && hasQuiz && !isLive && <QuizCard key={`quiz-${postKey}`} tokenId={Number(tokenId)} />}
          {!isLive && (
            <ShopBoard
              key={`shop-${postKey}`}
              tokenId={tokenId}
              links={localShopLinks ?? (item as any).shopLinks}
              listingCount={localShopListingCount ?? (item as any).shopListingCount}
            />
          )}
        </View>
        {(
          <View style={{ paddingHorizontal: CINEMATIC_TEXT_INSET, paddingTop: 8, flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
            <PostMetaItems downloads={item.downloads} license={edits.license ?? item.license} createdAt={createdAt || undefined} boosted={isBoosted} onStatsPress={openStats} icon="Eye" count={formatCompactNumber(views)} visibility={edits.visibility ?? shownVisibility(item)} />
            {translateButton}
          </View>
        )}
        <View style={{ paddingHorizontal: CINEMATIC_TEXT_INSET, paddingTop: 4 }}>
          {actionBar}
        </View>
        {sheets}
      </Pressable>
      </GestureDetector>
    );
  }

  if (audioDeck) {
    return (
      <View>
        {contentWarning.hidden
          ? <ContentWarningGate text={contentWarning.text} onReveal={openContentWarning} />
          : matureGate.isGated ? <MatureContentGate onReveal={matureGate.reveal} /> : renderContent()}
        {sheets}
      </View>
    );
  }

  return (
    <FeedLineContext.Provider value={lineSep}>
    <GestureDetector gesture={scrubBoundary.gesture}>
    <Pressable
      collapsable={false}
      onPress={disablePress ? undefined : handleCardPress}
      onLongPress={holdMenu}
      delayLongPress={holdMenu ? 450 : undefined}
      disabled={disablePress}
      // Matches the web feed tile (dehubweb HomeFeed.tsx:1066 + index.css:1264):
      // a hairline over the page, with no fill in System on either platform,
      // 6pt vertical margin = 12pt inter-card gap (web `space-y-3`, was 8pt),
      // and one 12pt inset on every edge. Keeping the action row's bottom
      // inset equal to its side inset makes the controls sit squarely in the
      // bento instead of looking dropped toward its lower edge.
      //
      // Minimal (web `html[data-theme="minimal"] [data-feed-item]`): no bento
      // at all. The card steps out over the list's side padding to span the
      // screen, posts are split by one full-width hairline, and media bleeds
      // past the text inset to both edges.
      onLayout={handleFeedLayout}
      // Desk: web's card ends ~10pt under its time/plays row (measured side by side).
      style={desk ? { paddingBottom: 10 } : immersive ? {
        paddingHorizontal: IMMERSIVE_INSET,
        paddingBottom: 12,
      } : flat ? {
        // Post page, no media on top: the same flat full-width sheet as an
        // immersive post, minus the media. Matches the web post page.
        paddingTop: 12,
        paddingHorizontal: IMMERSIVE_INSET,
        paddingBottom: 12,
      } : isMinimal ? {
        marginHorizontal: -minimalGutter,
        paddingTop: MINIMAL_TEXT_INSET,
        paddingHorizontal: MINIMAL_TEXT_INSET,
        paddingBottom: 18,
        borderBottomWidth: hideDivider ? 0 : 1,
        borderBottomColor: MINIMAL_HAIRLINE,
      } : lineSep ? {
        // Thin line mode: no bento in any theme. The card keeps the bento's
        // outer box (the width of the feed's top pill), drops its 12pt side
        // inset so the content reaches where the bento edge was, and draws one
        // line along its bottom. The first post needs less space above it.
        paddingTop: firstInFeed ? 10 : 18,
        paddingHorizontal: 0,
        paddingBottom: 18,
        borderBottomWidth: hideDivider ? 0 : 1,
        borderBottomColor: isLight ? LIGHT_BENTO_LINE : 'rgba(255,255,255,0.12)',
      } : skin ? [
        // A canvas theme's bento (theme/skins.ts): smoked glass, War's cyan
        // frame, Osaka's slate with a pink edge, Jungle's plank.
        skin.card,
        { paddingTop: 12, paddingHorizontal: 12, paddingBottom: 12, marginVertical: 6 },
        frosted && { backgroundColor: 'transparent' },
        // Scroller's post page: the post lies straight on the page.
        postPage && theme === 'scroller' && { backgroundColor: 'transparent', borderWidth: 0, paddingHorizontal: 4, paddingTop: 4, marginVertical: 0 },
      ] : {
        // System keeps only the thin outline; in System Light it is a thin
        // grey line (white on white made the card edge disappear).
        borderWidth: 1,
        borderColor: colourful ? '#57468d' : isLight ? LIGHT_BENTO_LINE : 'rgba(255,255,255,0.12)',
        // Transparent also keeps the
        // control-material pass from repainting this card as a grey button.
        ...panelShadow,
        backgroundColor: colourful ? '#1d1745' : theme === 'system'
          ? 'transparent'
          : 'rgba(255,255,255,0.03)',
        borderRadius: FEED_BENTO_RADIUS,
        paddingTop: 12,
        paddingHorizontal: 12,
        paddingBottom: 12,
        marginVertical: 6,
      }}
    >
      {frosted && !desk && !immersive && !flat && !isMinimal && !lineSep ? (
        <CardFrost page radius={Number(skin!.card.borderRadius ?? 0)} tint={skin!.card.backgroundColor} />
      ) : null}
      {xmasSnow && !desk && !immersive && !flat && !isMinimal && !lineSep ? (
        <XmasSnowCap radius={skin ? Number(skin.card.borderRadius ?? 0) : FEED_BENTO_RADIUS} />
      ) : null}
      {repostLabel ? (
        <View className="flex-row items-center gap-1.5 mb-2">
          <Icon name="Repeat2" size={14} color="#9CA3AF" />
          <Text numberOfLines={1} className="text-xs text-theme-neutrals-400">{repostLabel}</Text>
        </View>
      ) : null}
      {/* Immersive: the media comes first, out past the text inset to both
          screen edges. A post behind the mature warning keeps the warning in
          its usual place instead. */}
      {immersive && !matureGate.isGated && (
        <View style={{ marginHorizontal: -IMMERSIVE_INSET, marginBottom: 12 }}>
          {renderContent()}
        </View>
      )}
      {/* No wrapper row: the header is a full-width row of its own, and a
          card is ~100 native views, each one paid for at mount mid-fling. */}
      {!retainFeedNav && postVideo && matureGate.isGated && <PostStageChrome overMedia={false} />}
      {!desk && <FeedCardHeader
        postPage={postPage}
        onFollowChange={handleFollowChange}
                coAuthors={coAuthorState.users}
        shopTokenId={postVideo ? undefined : tokenId}
        boosted={isBoosted}
        onBoostedPress={goToSuperPowers}
        avatarUrl={avatar}
        displayName={displayName}
        username={username}
        address={minterAddress}
        badgeImage={badgeImg}
        onUserPress={handleUserPress}
        onMenuPress={postVideo ? undefined : handleOpenOptions}
        onBoostPress={
          TOKEN_SPENDING_ENABLED && !postVideo && isOwnerPost && isSignedIn && tokenId != null
            ? handleBoostPress
            : undefined
        }
        isHidden={isHidden}
      />}

      {/* Everything the post actually says — media, caption, embeds — sits
          behind the warning together. A text post's body is its content, so
          hiding only the media would warn about nothing. The header above and
          the timestamp/action bar below stay live, so a post can be reported
          or opened without being read first. */}
      {contentWarning.hidden ? (
        <ContentWarningGate text={contentWarning.text} onReveal={openContentWarning} />
      ) : matureGate.isGated ? (
        <MatureContentGate onReveal={matureGate.reveal} />
      ) : (
        <>
      {!immersive && renderContent()}

      {desk && (
        <View style={styles.deskAuthorRow}>
          <TouchableOpacity onPress={handleUserPress} accessibilityRole="button" accessibilityLabel={displayName || username || undefined} hitSlop={6}>
            <View style={styles.deskAvatar}>
              {avatar
                ? <Image source={{ uri: avatar }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                : <Text style={styles.deskAvatarLetter}>{(displayName || username || "?").charAt(0).toUpperCase()}</Text>}
            </View>
          </TouchableOpacity>
          <PostShopButton tokenId={tokenId}>
            {(open) => (
              <TouchableOpacity onPress={open} accessibilityRole="button" accessibilityLabel={t("fractions.forSaleTab")} hitSlop={8} style={{ marginLeft: "auto", marginRight: 16 }}>
                <Icon name="ShoppingCart" size={16} color="#a1a1aa" />
              </TouchableOpacity>
            )}
          </PostShopButton>
          <TouchableOpacity onPress={handleOpenOptions} accessibilityRole="button" accessibilityLabel={t("player.moreOptions")} hitSlop={10}>
            <Icon name="EllipsisVertical" size={16} color="#a1a1aa" />
          </TouchableOpacity>
        </View>
      )}

      {hasSoundtrack && !isActuallyGated && !soundtrackOnMedia && !isVideo && (
        <View className="mt-2">
          <SoundtrackBadge
            key={`sound-${postKey}`}
            title={soundtrack.title}
            creator={soundtrack.creator}
            url={soundtrack.url}
              isVisible={isVisible}
          />
        </View>
      )}

      {/* Without onPress this surface still stops propagation, so a single
          tap on the caption reached nobody: the card's own press never fired
          and the post did not open. */}
      <PostTapSurface
        resetKey={postKey}
        immediatePress={!textOnly}
        onPressIntent={warmPost}
        onReaction={handleVideoTapReaction}
        onPress={disablePress ? undefined : handleCaptionPress}
        onHold={holdMenu}
      >
      {!!localArticleBody && (
        <View className="mx-4 mb-3">
          <ArticleCover
            look={articleUi}
            label={fullContent ? t("articles.label") : `${t("articles.label")} · ${t("articles.minRead", { count: articleReadingMinutes(localArticleBody) })}`}
            title={(isTranslated ? translatedTexts.title : localTitle) || undefined}
            coverUri={item.articleImageUrl ? buildFeedImageUrls([item.articleImageUrl], FETCH_WIDTH)[0] : undefined}
            meta={fullContent ? [postDate ? formatArticlePostDate(postDate, i18n.language) : null, t("articles.minRead", { count: articleReadingMinutes(localArticleBody) })].filter(Boolean).join(" · ") : undefined}
            hero={fullContent}
          />
        </View>
      )}
      <FeedCaption
        tapExpand={captionTapExpand} resetKey={postKey}
        statsTokenId={tokenId}
        title={localArticleBody || audioRow ? undefined : (isTranslated ? translatedTexts.title : localTitle) || undefined}
        // A chart card is captioned by its title alone, like web's music items.
        description={desk && localTitle ? undefined : displayCaption || undefined}
        variant={desk ? "chart" : undefined}
        big={big}
        categories={localCategories}
        onCategoryPress={onCategorySelect}
        onCashtagPress={setActiveCashtag}
        fullContent={fullContent}
        showCategories={fullContent}
        flagged={item.communityAlertStatus === "pending"}
      />
      {!!localArticleBody && (fullContent && canReadArticle ? (
        <View className="mx-4 mt-4"><ArticleReaderBody body={articleBody || localArticleBody} look={articleUi} /></View>
      ) : (
        <View className="mx-4 mt-3 flex-row">
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, borderWidth: 1, borderColor: articleUi.line, borderRadius: articleUi.radius ? 999 : 0, paddingHorizontal: 12, paddingVertical: 6 }}>
            <Icon name="BookOpen" size={15} color={articleUi.ink2} />
            <Text style={{ color: articleUi.ink2, fontSize: 13 }}>{t("articles.read")}</Text>
          </View>
        </View>
      ))}
      </PostTapSurface>

      {(item as any).isQuotePost && (
        <QuotedPostEmbed
          key={`quote-${postKey}`}
          quotedPost={(item as any).quotedPost}
          quotedTokenId={(item as any).quotedTokenId}
          revoked={(item as any).quoteRevoked}
          quoteTokenId={tokenId ?? undefined}
        />
      )}

      {/* Riftn entity cards — stage, post, profile, community, invite, store,
          item, event, bounty. Placed after the quote embed to match web's PostCard. */}
      <ImmersiveLookContext.Provider value={look}><DehubLinkCards links={dehubLinks} small={isVideo || isLive || hasImages} /></ImmersiveLookContext.Provider>
      {lyricSongs}
      {remixCredits}

      {/* OG-style preview for the first outside link, when the caption didn't
          already earn one of the entity cards above. */}
      {item?.desoArchive ? <DesoArchiveCard key={`deso-${postKey}`} archive={item.desoArchive} /> : <ImmersiveLookContext.Provider value={look}><LinkPreviewCard key={`link-${postKey}`} text={captionText} statsTokenId={tokenId} hidden={item?.hiddenLinkPreviews} small={isVideo || isLive || hasImages} /></ImmersiveLookContext.Provider>}

      {/* Market cards — a contract address somebody pasted, or a $TICKER */}
      <AssetRefCards refs={assetRefs} />
        </>
      )}


      {/* The poll, quote, link preview, soundtrack and shop pieces are keyed
          on the post. Each holds per-post state of its own (a vote, a fetched
          preview, an open board), and they are small enough that a fresh one
          per post is simpler than resetting each. */}
      {!desk && ownLyrics}
      {postFile && !desk && <PostFileCard key={`file-${postKey}`} tokenId={tokenId} file={postFile} isOwnPost={!!isOwnerPost} />}
      {tokenId != null && !isLive && !desk && (
        <PollCard key={`poll-${postKey}`} tokenId={Number(tokenId)} pollOwnerAddress={minterAddress} postTranslated={isTranslated} glow={pollGlow} onPollState={lookOn ? onPollState : undefined} />
      )}
      {tokenId != null && hasQuiz && !isLive && !desk && <QuizCard key={`quiz-${postKey}`} tokenId={Number(tokenId)} />}

      {/* The creator's Shop board — affiliate links, opened in a sheet. The
          live card links through to the player, which draws its own overlay
          button, so a second one here would be the same board twice. */}
      {!isLive && !desk && (
        <ShopBoard
          key={`shop-${postKey}`}
          tokenId={tokenId}
          links={localShopLinks ?? (item as any).shopLinks}
          listingCount={localShopListingCount ?? (item as any).shopListingCount}
        />
      )}

      <View className="flex-row flex-wrap items-center gap-3 pt-3">
        {/* One number for every post type, same as web: the icon says what
            kind of post it is, the count is always the post's own views. An
            audio post's listen tally lives inside the player, where it is
            labelled; printed here it read as the view count and undercounted
            by an order of magnitude. */}
        <PostMetaItems
          downloads={item.downloads}
          license={edits.license ?? item.license}
          createdAt={createdAt || undefined} boosted={isBoosted} onStatsPress={openStats}
          visibility={edits.visibility ?? shownVisibility(item)}
          icon={isAudioPost ? "Headphones" : isLive ? "Radio" : "Eye"}
          count={formatCompactNumber(views)}
        />
        {isLive && peakAudience > 0 && (
          <Text style={[META_TEXT, { color: metaGrey }]}>{_copy("copy.e22a9a53a007", { defaultValue: "Peak: " })}{formatCompactNumber(peakAudience)}
          </Text>
        )}
        {showTranslate && (
          <TranslateButton
            isTranslated={isTranslated}
            isLoading={translating}
            detectedLanguage={translationSourceLang}
            onTranslate={handleTranslate}
            onShowOriginal={handleShowOriginal}
            inline
          />
        )}
      </View>

      {postVideo && <PostStageActions shopTokenId={tokenId} onMore={handleOpenOptions} onBoost={isOwnerPost && isSignedIn && tokenId != null ? handleBoostPress : undefined} />}
      {!desk && actionBar}

      {sheets}
    </Pressable>
    </GestureDetector>
    </FeedLineContext.Provider>
  );
};

const styles = StyleSheet.create({
  stage: { paddingHorizontal: IMMERSIVE_INSET, paddingBottom: 4 },
  // web `hideActions` card: `flex items-center justify-between pt-2`, a 28pt `rounded-md` avatar.
  deskAuthorRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingTop: 8 },
  deskAvatar: { width: 28, height: 28, borderRadius: 6, overflow: "hidden", backgroundColor: "#3f3f46", alignItems: "center", justifyContent: "center" },
  deskAvatarLetter: { color: "#fff", fontSize: 12, fontWeight: "500" },
  cinematicPost: {
    paddingVertical: 20,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255,255,255,0.12)",
  },
  cinematicChrome: {
    position: "absolute",
    left: CINEMATIC_EDGE,
    right: CINEMATIC_EDGE,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  cinematicTop: { top: CINEMATIC_EDGE },
  // The first post: the true bottom corners, the bare buttons' tap area
  // reaching nearer the right edge so their icons line up with the name's.
  cinematicBottom: { bottom: CINEMATIC_EDGE, right: 6, alignItems: "flex-end" },
  cinematicBottomLifted: { bottom: CINEMATIC_BOTTOM_LIFT },
  cinematicButtons: { flexDirection: "row", alignItems: "center", gap: 8, marginLeft: 8 },
  // 32pt tap area around a 20pt glyph: right -6 puts the glyph's edge on the
  // text inset.
  captionOptions: {
    position: "absolute",
    top: 4,
    right: CINEMATIC_TEXT_INSET - 6,
    zIndex: 2,
    width: 32,
    height: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  // The caption stops short of the options button, and leaves it room when
  // there is no caption at all.
  captionBesideOptions: { paddingRight: 28, minHeight: 36 },
  cinematicBareButtons: { flexDirection: "row", alignItems: "center", gap: 2, marginLeft: 8 },
});

/**
 * A post that throws while drawing hides itself instead of taking the feed
 * with it. Without this the fault reached the screen's boundary, which swapped
 * Home or Explore for the error page and restarted the app on the next one, so
 * a single bad post (an audio style the binary could not draw, on 2026-09-30)
 * made the whole feed unusable.
 */
/**
 * A post with more than one video (libs/video-set): the card stays the post's
 * own, and only the video and its picture swap to the one picked.
 */
function VideoSetFeedCard(props: FeedCardProps) {
  const set = useVideoSetIndex(props.item);
  const item = useMemo(() => withVideoSlide(props.item as any, set.slide), [props.item, set.slide]);
  return (
    <View testID="video-set-card">
      <FeedCardComponent key={set.index} {...props} item={item} videoSet={set} />
    </View>
  );
}

const FeedCard = memo(function GuardedFeedCard(props: FeedCardProps) {
  const item = useUnlockedItem(props.item as any);
  // Someone the viewer blocked: gone at once, and back if they unblock.
  const authorBlocked = useIsAuthorBlocked(item?.minterUser?.address || item?.minter || item?.owner);
  // Marked "Not interested" from its menu: gone at once.
  const notInterested = useIsNotInterested(item?.tokenId);
  if (authorBlocked || notInterested) return null;
  return (
    <RowWall item={item} scope="feed-card">
      {/* The viewer's muted words — see KeywordFilterGate. */}
      <KeywordFilterGate
        texts={[item?.name, item?.description, item?.articleBody, item?.spoilerText, ...(item?.mediaDescriptions ?? [])]}
        authorAddress={item?.minter || item?.owner}
      >
        {/* What sits in the post is on its glass already. */}
        <OnPaneContext.Provider value>
          {item?.videoSet?.length && !item?.stream ? <VideoSetFeedCard {...props} item={item} /> : <FeedCardComponent {...props} item={item} />}
        </OnPaneContext.Provider>
      </KeywordFilterGate>
    </RowWall>
  );
}, perfPropsEqual("FeedCard"));

export default FeedCard;
