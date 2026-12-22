/**
 * PostOptionsMenu - Liquid glass action sheet for post/video options
 *
 * Shows contextual actions:
 * - Everyone: Follow/Unfollow, Report
 * - Owner only: Edit, Hide/Show, Delete
 *
 * Uses GlassModal for the blurred glass aesthetic.
 */
import { MomentAdd } from "../Stories/MomentIcons";
import { canShareToMoment } from "../Stories/post-moment";
import { openPostMoment } from "../../store/stories.store";
import { usePerfProbe } from "../../libs/perfTrace";
import SegmentMarkerSheet from "./SegmentMarkerSheet";
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  Share,
} from "react-native";
import { shareWithRef, withLiveShareRef } from "../../libs/shareRef";
import { reportPostEvent } from "../../services/post-stats.service";
import { useTranslation } from "react-i18next";
import Icon, { type IconName } from "../ui/Icon";
import { useAppTheme } from "../../context/ThemeContext";
import AssistantNavIcon from "../ui/AssistantNavIcon";
import CastToTvRow from "./CastToTvRow";
import GlassModal from "../ui/GlassModal";
import ConfirmModal from "./ConfirmModal";
import ConfirmBlockModal from "./ConfirmBlockModal";
import EditPostModal from "./EditPostModal";
import CreatePollSheet from "../DM/CreatePollSheet";
import type { ShopLink } from "../../services/nft.service";
import ReportModal from "./ReportModal";
import {
  editPost,
  togglePostVisibility,
  deletePost,
  modDeletePost,
} from "../../services/nft.service";
import { followUser, unfollowUser } from "../../services/user.service";
import { blockUser, unblockUser } from "../../services/block.service";
import { muteUser, unmuteUser } from "../../services/mute.service";
import { setNotInterested } from "../../services/user.service";
import { markNotInterested } from "../../libs/not-interested-store";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { followTag, getFollowedTags, unfollowTag } from "../../services/followed-tags.service";
import { createKeywordFilter, deleteKeywordFilter } from "../../services/keyword-filter.service";
import { KEYWORD_FILTERS_QUERY_KEY } from "../../hooks/useKeywordFilters";
import { postTopics, whyReasons, type WhyReason, type WhyReasonKey } from "../../libs/why-seeing";

const FOLLOWED_TAGS_KEY = ["followed-tags"] as const;
const WHY_ICONS: Record<WhyReasonKey, IconName> = {
  boosted: "Zap",
  following: "UserCheck",
  followedTag: "Hash",
  topic: "Hash",
  popular: "TrendingUp",
  newCreator: "Rocket",
  recent: "Clock",
  discover: "Compass",
};

/**
 * Who this phone muted or blocked from a post menu since the app opened.
 * Cards don't fetch mute state (a request per post), so without this the
 * menu offered "Mute" again right after muting, with no way back.
 */
const mutedFromMenu = new Set<string>();
const blockedFromMenu = new Map<string, boolean>();
const followActionsInFlight = new Set<string>();
import { useUser, useAuthActions } from "../../context/AuthContext";
import { isContentModerator } from "../../libs/content-moderator";
import { toastSuccess, toastError, toastInfo, toastWithAction } from "../../libs";
import { WEBSITE_LINK } from "../../config";
import { markPostDeleted } from "../../libs/deleted-posts-store";
import { useMintExistingPost } from "../../hooks/useMintExistingPost";
import MintChainSheet from "./MintChainSheet";
import { DIGITAL_PURCHASES_ENABLED, TOKEN_SPENDING_ENABLED, usePurchaseOfferVisible } from "../../config/storefront";
import { openWebPurchase } from "./WebPurchaseLink";
import { useIsPostPinned, useTogglePin } from "../../hooks/usePinnedPosts";
import { openCoAuthorSheet, useCoAuthorState } from "../../libs/coAuthors";
import { useDubSettings, setDubSettings, checkDubbable } from "../../hooks/useVideoDub";
import { baseLang, speechAvailable } from "../../hooks/useVoiceDub";
import { defaultChainId } from "../../config/constants";
import { refreshLinkPreview } from "../../libs/link-preview";
import { firstExternalUrl } from "./LinkPreviewCard";
import { REACTION_LIST, type PostReaction } from "../../libs/reactions";
import { copyToClipboard } from "../../libs/clipboard.utils";
import { copyMessageMedia, type CopyMediaKind } from "../../libs/copyMessageMedia";

import { listenToPost } from '../../libs/post-listen';

export interface PostOptionsMenuProps {
  canListen?: boolean;
  visible: boolean;
  onClose: () => void;
  /** Token ID of the post */
  tokenId: number | string | undefined;
  /** Whether the current viewer owns this post */
  isOwner: boolean;
  /** The post itself, so pinning it can show it on the profile at once. */
  post?: any;
  /** For a live post, whether its share link is public. */
  liveSharePublic?: boolean;
  /**
   * The post's mint status. 'signed' means it was published off-chain and can
   * still be minted; anything else (or absent) hides the Mint post row, so a
   * caller that does not know simply does not offer it.
   */
  postStatus?: string;
  /** Chain the post was created on — needed to mint one published off-chain. */
  postChainId?: number;
  /**
   * Whether this post has a video file that can be swapped. The creator only,
   * and only a post whose media is a video — the endpoint refuses anything
   * else, and offering the row would be a promise the server does not keep.
   */
  canReplaceVideo?: boolean;
  /** Whether the post is currently hidden */
  isHidden: boolean;
  /** Creator's display name */
  creatorDisplayName: string;
  /** Creator's username or address for follow actions */
  creatorIdentifier: string;
  /** Whether the viewer already follows the creator */
  isFollowing: boolean;
  /** Whether a follow request is pending */
  isFollowRequestPending?: boolean;
  /** Current title (for edit) */
  currentTitle?: string;
  /** Current description (for edit) */
  currentDescription?: string;
  currentArticleBody?: string;
  /** Current categories (for edit) */
  currentCategories?: string[];
  /** Current state of the creator's comments toggle for this post. */
  currentCommentsDisabled?: boolean;
  /** The Shop board already on the post, so the edit sheet opens on it. */
  currentShopLinks?: ShopLink[];
  /** Absent means safe — the API stores nothing for the default. */
  currentContentRating?: string;
  /** Whether this post is published for children — the Kids Mode allowlist. */
  currentForKids?: boolean;
  /** The post's content warning, for the edit sheet. */
  currentSpoilerText?: string;
  /** Who may quote the post, for the edit sheet. */
  currentQuotePolicy?: "public" | "followers" | "nobody";
  /** The post's license id; absent means all rights reserved. */
  currentLicense?: string;
  /** Who may reply to the post, for the edit sheet. */
  currentReplyPolicy?: "public" | "followers" | "following" | "mentioned";
  /** Who may see the post; the edit sheet can open a narrower one up to everyone. */
  currentVisibility?: "public" | "followers" | "direct" | "self" | null;
  /** Photo posts: 'comic' when it shows as collector cards. Drives the comic/carousel switch. */
  currentLayout?: "comic" | null;
  /** How many photos the post has; the switch shows for 2+ or for a comic. */
  photoCount?: number;
  /** The author switched the layout from the menu. */
  onLayoutChange?: (layout: "comic" | null) => void;
  /** Called after a successful follow/unfollow to update parent state */
  onFollowChange?: (following: boolean, pending?: boolean) => void;
  /** Called after visibility toggle to update parent state */
  onVisibilityChange?: (isHidden: boolean) => void;
  /** Called after edit success to update parent state */
  onEditSuccess?: (data: { name?: string; description?: string; category?: string[]; commentsDisabled?: boolean; contentRating?: string; forKids?: boolean; shopLinks?: ShopLink[]; shopListingCount?: number }) => void;
  /** Called after delete success */
  onDeleteSuccess?: () => void;
  /** Called when user taps Send to DM */
  onSendToDm?: () => void;
  /** Owner, photo posts: open the tagger. Same caller-owned sheet rule as onSendToDm. */
  onTagPeople?: () => void;
  /** Someone tagged on this post's photos: take their own tag off. */
  onRemoveMyTag?: () => void;
  /** Owner: add a quiz to the post. */
  onAddQuiz?: () => void;
  /**
   * Called when the owner taps Boost.
   *
   * The sheet is owned by the CALLER, not by this menu. Every call site renders
   * this component as `{showOptionsMenu && <PostOptionsMenu …>}`, so `onClose()`
   * unmounts it — state set in the same handler goes with the fiber and nothing
   * opens. That is why `onSendToDm` is a callback too, and the Boost row was
   * dead until it became one.
   */
  onBoostPress?: () => void;
  /**
   * Deep Current — spending one of your own boosts on somebody ELSE's post.
   *
   * Its own prop rather than reusing `onBoostPress`, because the two land in
   * opposite halves of this menu and say opposite things. The caller passes it
   * only when the account actually holds the power: unlike Boost, this row
   * appears on other people's posts, which is every post in the feed, so
   * showing it to everybody is noise on every card rather than an invitation
   * on their own.
   */
  onGiftBoostPress?: () => void;
  /** Called when user taps Translate Post */
  onTranslatePress?: () => void;
  /** Called when user taps Translate Image (image posts only) */
  onTranslateImagePress?: () => void;
  /**
   * Offer the Dub row — video posts only, and only where the player runs the
   * captions overlay that speaks it. Toggles the same switch as the Audio row
   * in the captions sheet.
   */
  canDub?: boolean;
  /** Whether the viewer has blocked the creator */
  isBlocked?: boolean;
  /** Called after block/unblock to update parent state */
  onBlockChange?: (blocked: boolean) => void;
  /**
   * Called after a successful mute, so the caller can drop the post from its
   * list. There is no `isMuted` counterpart and no unmute here: a mute is
   * private and reversible from Settings, and fetching mute state per card
   * would cost a request per post to render one menu row.
   */
  onMuteChange?: (muted: boolean) => void;
  /** Whether the viewer has bookmarked this post. Only read when `onToggleSave` is set. */
  isSaved?: boolean;
  /**
   * Toggle the bookmark from inside this menu. Every host passes this now: a
   * card carrying the action on its action bar as well is the point — one
   * icon row for the thumb, one labelled row for anyone who opens the menu
   * looking for it.
   */
  onToggleSave?: () => void;
  onDownloadVideo?: () => void;
  onDownloadImage?: () => void;
  /** Video posts: offers "Cast to TV" (AirPlay on iPhone, screen cast on Android). */
  canCast?: boolean;
  /** Live streams: opens the clip editor on the last minute ("Clip this moment"). */
  onClip?: () => void;
  /** Live streams: hands the live to the phone's floating window. */
  onFloat?: () => void;
  /** Live streams: hide everything but the picture, or bring it back. */
  clearScreen?: { cleared: boolean; onToggle: () => void };
  chatPanel?: { visible: boolean; onToggle: () => void };
  chatOverlay?: { visible: boolean; onToggle: () => void };
  /** Live streams: switch between the light (about 480p) copy and the full stream. */
  lighterVideo?: {
    pick: "auto" | "source" | "light";
    select: (quality: "auto" | "source" | "light") => void;
  };
  onRemix?: (mode: 'green-screen' | 'collab' | 'sound' | 'cut') => void;
  /** Open the post's info page. Hosts that can navigate pass this. */
  onInfoPress?: () => void;
  /** Open the AI sheet for this post ("AI overview"). Posts carry no AI button of their own. */
  onAskAi?: () => void;
  /**
   * The post's caption. When it carries an outside link card, a row re-crawls
   * the link so a site's new share image, title and description show up.
   */
  linkText?: string | null;
  /** Hide the report content option (e.g., for livestreams) */
  hideReportContent?: boolean;
  /** Hide the edit option (e.g., for livestreams) */
  hideEdit?: boolean;
  /** An audio track: its title stays editable even when empty, so it can be renamed. */
  isAudio?: boolean;
  /** A playable (non-live) video: offers the skippable-sections sheet. */
  canMarkSegments?: boolean;
  /**
   * Shorts: the player's own buttons at the top of the menu (loop, speed,
   * picture in picture, full screen, sound), as a video in the feed has them.
   */
  shortsLayout?: { side: boolean; toggle: () => void };
  player?: PlayerRows;
  /** Scroller keeps feed filters and the active post in one native sheet. */
  scroller?: {
    header: React.ReactNode;
    filters?: React.ReactNode;
    controls: (run: (action: () => void) => void) => React.ReactNode;
  };
  /**
   * What the post's action bar does, at the top of the menu: the ten
   * reactions, then comment, repost, quote, tip and copy text. A hold on a
   * post opens this menu, so everything you can do to a post is in one place.
   */
  quick?: QuickActions;
  copyMedia?: CopyMediaRow;
}

export interface QuickActions {
  myReaction?: PostReaction | null;
  onReact?: (reaction: PostReaction) => void;
  onComment?: () => void;
  reposted?: boolean;
  onRepost?: () => void;
  onUndoRepost?: () => void;
  onQuote?: () => void;
  onTip?: () => void;
  /** The post's words, for Copy text. */
  text?: string | null;
  /** Your own text post or article on your profile: its look picker. */
  look?: PostLookRow;
}

/**
 * Copy image / GIF / video. Open posts only: a paid, locked or hidden one
 * leaves it out. `url` runs on the press, so a gallery copies the photo on
 * screen right then.
 */
export interface CopyMediaRow {
  kind: CopyMediaKind;
  url: () => string | null | undefined;
}

export interface PostLookRow {
  label: string;
  onPress: () => void;
}

export interface PlayerRows {
  looping: boolean;
  onToggleLoop: () => void;
  speedLabel: string;
  onCycleSpeed: () => void;
  muted: boolean;
  onToggleMute: () => void;
  onPictureInPicture?: () => void;
  onSubtitles?: () => void;
  onFullscreen?: () => void;
}

interface OptionRowProps {
  icon: IconName | "assistant-slim" | "moment-add";
  label: string;
  sublabel?: string;
  color?: string;
  filled?: boolean;
  loading?: boolean;
  expanded?: boolean;
  checked?: boolean;
  onPress: () => void;
}

const OptionRow: React.FC<OptionRowProps> = memo(
  ({ icon, label, sublabel, color = "#E5E7EB", filled, loading, expanded, checked, onPress }) => (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole={checked !== undefined ? "radio" : expanded !== undefined ? "button" : undefined}
      accessibilityState={expanded !== undefined || checked !== undefined ? { expanded, checked } : undefined}
      disabled={loading}
      activeOpacity={0.7}
      className="mx-3 flex-row items-center rounded-xl px-3 py-3.5 active:bg-white/10"
    >
      <View className="w-5 h-5 items-center justify-center mr-3">
        {loading ? (
          <ActivityIndicator size="small" color={color} />
        ) : (
          icon === "assistant-slim" ? <AssistantNavIcon size={20} color={color} /> : icon === "moment-add" ? <MomentAdd size={20} color={color} /> : <Icon name={icon} size={20} color={color} fill={filled ? color : undefined} />
        )}
      </View>
      <View className="flex-1">
        <Text style={{ color }} className="text-[15px] font-medium">
          {label}
        </Text>
        {sublabel ? (
          <Text className="text-theme-neutrals-500 text-xs mt-0.5">{sublabel}</Text>
        ) : null}
      </View>
    </TouchableOpacity>
  )
);

function LiveQualityRow({ pick, select }: NonNullable<PostOptionsMenuProps["lighterVideo"]>) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const labels = {
    auto: t("liveQuality.auto", { defaultValue: "Auto" }),
    light: t("liveQuality.saver", { defaultValue: "Data saver" }),
    source: t("liveQuality.source", { defaultValue: "Highest quality" }),
  };

  return (
    <>
      <OptionRow
        icon="Gauge"
        label={t("music.quality", { defaultValue: "Quality" })}
        sublabel={labels[pick]}
        expanded={expanded}
        onPress={() => setExpanded(value => !value)}
      />
      {expanded && (["auto", "light", "source"] as const).map(quality => (
        <OptionRow
          key={quality}
          icon={pick === quality ? "Check" : "Circle"}
          label={labels[quality]}
          checked={pick === quality}
          onPress={() => {
            select(quality);
            setExpanded(false);
          }}
        />
      ))}
    </>
  );
}

/** The action bar's actions, at the top of the menu. Each one closes it. */
const QuickBlock: React.FC<{ quick: QuickActions; onClose: () => void }> = memo(({ quick, onClose }) => {
  const { t } = useTranslation();
  const { isLight } = useAppTheme();
  const run = (fn?: () => void) => () => { onClose(); if (fn) setTimeout(fn, 250); };
  const words = (quick.text || "").trim();
  return (
    <View className="border-b border-white/10 pb-1 mb-1">
      {!!quick.onReact && (
        <View style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 }}>
          {REACTION_LIST.map((r) => {
            const mine = quick.myReaction === r.key;
            return (
              <TouchableOpacity
                key={r.key}
                accessibilityRole="button"
                accessibilityLabel={r.label}
                accessibilityState={{ selected: mine }}
                onPress={() => { onClose(); quick.onReact?.(r.key); }}
                activeOpacity={0.6}
                hitSlop={4}
                style={{
                  width: 32, height: 32, borderRadius: 16, alignItems: "center", justifyContent: "center",
                  backgroundColor: mine ? (isLight ? "hsla(0,0%,0%,0.12)" : "hsla(0,0%,100%,0.18)") : "transparent",
                }}
              >
                <Text style={{ fontSize: 21 }}>{r.emoji}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      )}
      {/* Comment, repost, quote and tip sit on the post's action bar right
          under the post, so the menu leaves them out (Requests 7399dd7d). */}
      {!!quick.look && <OptionRow icon="Palette" label={quick.look.label} onPress={run(quick.look.onPress)} />}
      {!!words && (
        <OptionRow
          icon="Copy"
          label={t("communities.chatPanel.copyText")}
          onPress={() => { onClose(); copyToClipboard(words); toastSuccess(t("toasts.copied_to_clipboard")); }}
        />
      )}
    </View>
  );
});

const OptionSwitchRow: React.FC<{
  icon: IconName;
  label: string;
  checked: boolean;
  onPress: () => void;
}> = memo(({ icon, label, checked, onPress }) => {
  const { isLight } = useAppTheme();
  // hsla so the light-theme pass leaves the switch as drawn here.
  const track = checked ? (isLight ? "hsla(240,6%,10%,1)" : "hsla(0,0%,100%,1)") : (isLight ? "hsla(0,0%,0%,0.15)" : "hsla(0,0%,100%,0.2)");
  const knob = checked ? (isLight ? "hsla(0,0%,100%,1)" : "hsla(0,0%,0%,1)") : "hsla(0,0%,100%,1)";
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="switch"
      accessibilityLabel={label}
      accessibilityState={{ checked }}
      className="mx-3 flex-row items-center rounded-xl px-3 py-3.5"
    >
      <View className="w-5 h-5 items-center justify-center mr-3"><Icon name={icon} size={20} color="#E5E7EB" /></View>
      <Text style={{ color: "#E5E7EB", flex: 1 }} className="text-[15px] font-medium">{label}</Text>
      <View style={{ width: 36, height: 20, borderRadius: 10, backgroundColor: track, justifyContent: "center" }}>
        <View style={{ width: 16, height: 16, borderRadius: 8, marginLeft: checked ? 18 : 2, backgroundColor: knob }} />
      </View>
    </TouchableOpacity>
  );
});

/** Loop, speed, picture in picture, full screen and sound. The toggles keep the menu open. */
const PlayerRowsBlock: React.FC<{ player: PlayerRows; onClose: () => void }> = memo(({ player, onClose }) => {
  const { t } = useTranslation();
  return (
    <View className="border-b border-white/10 pb-1 mb-1">
      <OptionSwitchRow icon="Repeat" label={t("player.toggleLoop")} checked={player.looping} onPress={player.onToggleLoop} />
      <TouchableOpacity onPress={player.onCycleSpeed} activeOpacity={0.7} className="mx-3 flex-row items-center rounded-xl px-3 py-3.5">
        <View className="w-5 h-5 items-center justify-center mr-3"><Icon name="Gauge" size={20} color="#E5E7EB" /></View>
        <Text style={{ color: "#E5E7EB", flex: 1 }} className="text-[15px] font-medium">{t("player.playbackSpeed")}</Text>
        <Text style={{ color: "#E5E7EB", opacity: 0.6, fontVariant: ["tabular-nums"] }} className="text-sm">{player.speedLabel}</Text>
      </TouchableOpacity>
      {player.onSubtitles ? (
        <OptionRow icon="Captions" label={t("subtitles.title")} onPress={() => { onClose(); player.onSubtitles?.(); }} />
      ) : null}
      {player.onPictureInPicture ? (
        <OptionRow icon="PictureInPicture2" label={t("player.pictureInPicture")} onPress={() => { onClose(); player.onPictureInPicture?.(); }} />
      ) : null}
      {player.onFullscreen ? (
        <OptionRow icon="Maximize2" label={t("player.enterFullscreen")} onPress={() => { onClose(); player.onFullscreen?.(); }} />
      ) : null}
      <OptionRow icon={player.muted ? "VolumeX" : "Volume2"} label={player.muted ? t("common.unmute") : t("common.mute")} onPress={player.onToggleMute} />
    </View>
  );
});

const PostOptionsMenuComponent: React.FC<PostOptionsMenuProps> = ({
  visible,
  onClose,
  tokenId,
  isOwner,
  post,
  liveSharePublic,
  canReplaceVideo = false,
  postStatus,
  postChainId,
  isHidden,
  creatorDisplayName,
  creatorIdentifier,
  isFollowing,
  isFollowRequestPending = false,
  currentTitle,
  currentDescription,
  currentArticleBody,
  canListen,
  currentCategories,
  currentCommentsDisabled,
  currentShopLinks,
  currentContentRating,
  currentForKids,
  currentSpoilerText,
  currentQuotePolicy,
  currentLicense,
  currentReplyPolicy,
  currentVisibility,
  currentLayout,
  photoCount = 0,
  onLayoutChange,
  onFollowChange,
  onVisibilityChange,
  onEditSuccess,
  onDeleteSuccess,
  onSendToDm,
  onTagPeople,
  onRemoveMyTag,
  onAddQuiz,
  onBoostPress,
  onGiftBoostPress,
  onTranslatePress,
  onTranslateImagePress,
  canDub = false,
  isBlocked: isBlockedProp = false,
  onBlockChange,
  onMuteChange,
  isSaved = false,
  onToggleSave,
  onDownloadVideo,
  onDownloadImage,
  canCast = false,
  onClip,
  onFloat,
  clearScreen,
  chatPanel,
  chatOverlay,
  lighterVideo,
  onRemix,
  onInfoPress,
  onAskAi,
  linkText,
  hideReportContent = false,  hideEdit = false,  isAudio = false,  canMarkSegments = false,  player,  shortsLayout,  scroller,  quick,  copyMedia,}) => {
  const showPurchaseOffer = usePurchaseOfferVisible();
  usePerfProbe("PostOptionsMenu");
  const user = useUser();
  const canModerate = !isOwner && Number(tokenId) > 0 && isContentModerator(user?.walletAddress || user?.address);
  const coAuthors = useCoAuthorState(tokenId, post);
  const viewerAddress = String((user as any)?.walletAddress || (user as any)?.address || "").toLowerCase();
  const isCoAuthor = !!viewerAddress && coAuthors.users.some(u => u.address === viewerAddress);
  // The creator invites and manages; a co-author or an invited person
  // answers or steps off. Nobody else has anything to do here.
  const showCoAuthors = tokenId != null && (isOwner || isCoAuthor || !!coAuthors.invited);
  const { requireAuth } = useAuthActions();
  const { t, i18n } = useTranslation();
  // The URL scan is a wide unicode pattern over the whole caption: once per
  // caption, not on each render of the open menu.
  const linkUrl = useMemo(() => firstExternalUrl(linkText), [linkText]);
  const [showRemix, setShowRemix] = useState(false);
  const { mint: mintExisting, isMinting } = useMintExistingPost();
  const { on: dubOn } = useDubSettings();
  const creatorKey = (creatorIdentifier || "").toLowerCase();
  const [isMuted, setIsMuted] = useState(() => mutedFromMenu.has(creatorKey));
  const [blockedLocal, setBlockedLocal] = useState(() => blockedFromMenu.get(creatorKey));
  useEffect(() => {
    setIsMuted(mutedFromMenu.has(creatorKey));
    setBlockedLocal(blockedFromMenu.get(creatorKey));
  }, [creatorKey, visible]);
  const isBlocked = blockedLocal ?? isBlockedProp;

  // Dub in the app's language. Switching on checks first, because the menu is
  // gone by the time anything would play: a video with no transcript or a
  // phone with no voice for the language would otherwise switch on to silence.
  const handleDubToggle = useCallback(async () => {
    onClose();
    if (dubOn) {
      setDubSettings({ on: false });
      return;
    }
    const lang = baseLang(i18n.language);
    const check = await checkDubbable(tokenId, lang);
    if (check === "no-transcript") {
      toastInfo(t("dub.noTranscript"));
      return;
    }
    if (check === "no-voice") {
      toastInfo(t("dub.noVoice"));
      return;
    }
    setDubSettings({ on: true, lang });
  }, [onClose, dubOn, i18n.language, tokenId, t]);

  // Pin state is shared across every card on screen, so this row opens on the
  // right label rather than assuming the post is unpinned.
  const numericTokenId = typeof tokenId === "string" ? parseInt(tokenId, 10) : tokenId;
  const isPinned = useIsPostPinned(numericTokenId);
  const togglePinMutation = useTogglePin();

  // Sub-modal states
  const [showEdit, setShowEdit] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [showReportContent, setShowReportContent] = useState(false);
  const [showReportUser, setShowReportUser] = useState(false);
  const [showBlockConfirm, setShowBlockConfirm] = useState(false);
  const [showSegments, setShowSegments] = useState(false);
  const [showPoll, setShowPoll] = useState(false);
  const [showMintSheet, setShowMintSheet] = useState(false);

  // The menu's own sheets are built the first time they open rather than with
  // the menu: six hidden sheets, the whole edit form among them, were built
  // every time the menu came up. Once built, each stays for its exit animation.
  const segmentsOpened = useOpenedOnce(showSegments);
  const deleteOpened = useOpenedOnce(showDeleteConfirm);
  const editOpened = useOpenedOnce(showEdit);
  const reportContentOpened = useOpenedOnce(showReportContent);
  const reportUserOpened = useOpenedOnce(showReportUser);
  const blockOpened = useOpenedOnce(showBlockConfirm);

  /**
   * The sheet hides itself for a sub-modal instead of calling onClose().
   *
   * Every call site renders this component as `{showOptionsMenu && <PostOptionsMenu …>}`,
   * so onClose() unmounts the whole subtree — and the sub-modals below live in
   * that subtree. Closing the sheet first and then opening Edit meant setting
   * state on a fiber that no longer existed, so Edit (and Delete, Report,
   * Block) simply never appeared. Only the sheets the CALLER owns — Boost,
   * Send to DM, Translate image — may close on the way out.
   */
  const [sheetHidden, setSheetHidden] = useState(false);
  const pendingSubModal = useRef<(() => void) | null>(null);
  const subModalTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (subModalTimer.current) clearTimeout(subModalTimer.current);
    pendingSubModal.current = null;
  }, []);
  const openPendingSubModal = useCallback(() => {
    const open = pendingSubModal.current;
    pendingSubModal.current = null;
    open?.();
  }, []);

  /** Hide the sheet, then open the sub-modal once its dismiss animation is done. */
  const openSubModal = useCallback((open: () => void) => {
    pendingSubModal.current = open;
    setSheetHidden(true);
    // iOS cannot present another native modal until dismissal finishes.
    if (Platform.OS !== "ios") {
      subModalTimer.current = setTimeout(openPendingSubModal, 220);
    }
  }, [openPendingSubModal]);

  /** A sub-modal finished: unmount the menu for real. */
  const closeAll = useCallback(() => {
    setSheetHidden(false);
    onClose();
  }, [onClose]);

  // Loading states
  const [visibilityLoading, setVisibilityLoading] = useState(false);

  // Comic or carousel: same pages, only the layout flag changes. The card
  // switches straight away and goes back if the save fails.
  const handleLayoutToggle = useCallback(async () => {
    if (tokenId == null) return;
    const next = currentLayout === "comic" ? null : "comic";
    onClose();
    onLayoutChange?.(next);
    try {
      await editPost(tokenId, { layout: next ?? "" });
      toastSuccess(next
        ? t("comic.converted", { defaultValue: "Now showing as a comic" })
        : t("comic.unconverted", { defaultValue: "Now showing as a carousel" }));
    } catch {
      onLayoutChange?.(currentLayout ?? null);
      toastError(t("comic.convertFailed", { defaultValue: "Couldn't change the layout" }));
    }
  }, [tokenId, currentLayout, onLayoutChange, onClose]);
  const [deleteLoading, setDeleteLoading] = useState(false);
  const [blockLoading, setBlockLoading] = useState(false);

  const handleFollowToggle = useCallback(() => {
    if (!requireAuth) return;
    // Release the modal backdrop while sign-in and the follow request run.
    onClose();
    requireAuth(async () => {
      const viewer = (user?.walletAddress || user?.address || "").toLowerCase();
      const target = (creatorIdentifier || "").toLowerCase();
      if (!viewer || !target) return;

      const key = `${viewer}:${target}`;
      if (followActionsInFlight.has(key)) return;
      followActionsInFlight.add(key);
      try {
        if (isFollowing || isFollowRequestPending) {
          await unfollowUser(viewer, target);
          onFollowChange?.(false, false);
          toastSuccess(
            isFollowRequestPending
              ? t("postOptions.followRequestCancelled")
              : t("postOptions.unfollowedUser", { name: creatorDisplayName })
          );
        } else {
          const res = await followUser(viewer, target);
          if (res.status === "pending") {
            onFollowChange?.(false, true);
            toastSuccess(t("postOptions.followRequestSent"));
          } else {
            onFollowChange?.(true, false);
            toastSuccess(t("postOptions.nowFollowing", { name: creatorDisplayName }));
          }
        }
      } catch (e) {
        console.error("[PostOptionsMenu] follow toggle error", e);
        toastError(t("postOptions.followUpdateFailed"));
      } finally {
        followActionsInFlight.delete(key);
      }
    });
  }, [
    user,
    creatorIdentifier,
    creatorDisplayName,
    isFollowing,
    isFollowRequestPending,
    requireAuth,
    onFollowChange,
    onClose,
  ]);

  const handleVisibilityToggle = useCallback(async () => {
    if (tokenId == null) return;
    setVisibilityLoading(true);
    try {
      await togglePostVisibility(tokenId, !isHidden);
      onVisibilityChange?.(!isHidden);
      toastSuccess(isHidden ? t("postOptions.postNowVisible") : t("postOptions.postHiddenFromFeeds"));
    } catch (e) {
      console.error("[PostOptionsMenu] visibility toggle error", e);
      toastError(t("postOptions.postVisibilityFailed"));
    } finally {
      setVisibilityLoading(false);
      onClose();
    }
  }, [tokenId, isHidden, onVisibilityChange, onClose]);

  const queryClient = useQueryClient();
  const handleDeleteConfirm = useCallback(async () => {
    if (tokenId == null) return;
    setDeleteLoading(true);
    try {
      await (canModerate ? modDeletePost(tokenId) : deletePost(tokenId));
      await markPostDeleted(tokenId);
      void queryClient.invalidateQueries({ queryKey: ["fraction-portfolio"] });
      toastSuccess(t("postOptions.postDeleted"));
      setShowDeleteConfirm(false);
      onDeleteSuccess?.();
      onClose();
    } catch (e) {
      console.error("[PostOptionsMenu] delete error", e);
      // People who bought fractions earn from the post for as long as they hold.
      toastError((e as { code?: string })?.code === "FRACTION_HOLDERS"
        ? t("postOptions.deleteBlockedHolders")
        : t("postOptions.postDeleteFailed"));
    } finally {
      setDeleteLoading(false);
    }
  }, [tokenId, canModerate, onDeleteSuccess, onClose, queryClient]);

  const handleOpenEdit = useCallback(() => {
    openSubModal(() => setShowEdit(true));
  }, [openSubModal]);

  const handleEditDone = useCallback(
    (data: { name?: string; description?: string; category?: string[]; commentsDisabled?: boolean; contentRating?: string; forKids?: boolean; shopLinks?: ShopLink[]; shopListingCount?: number; visibility?: "public" | "followers" | "self" }) => {
      setShowEdit(false);
      onEditSuccess?.(data);
    },
    [onEditSuccess]
  );

  const handleOpenReportContent = useCallback(() => {
    requireAuth?.(() => openSubModal(() => setShowReportContent(true)));
  }, [openSubModal, requireAuth]);

  const handleOpenReportUser = useCallback(() => {
    requireAuth?.(() => openSubModal(() => setShowReportUser(true)));
  }, [openSubModal, requireAuth]);

  const handleOpenBlock = useCallback(() => {
    requireAuth?.(() => openSubModal(() => setShowBlockConfirm(true)));
  }, [openSubModal, requireAuth]);

  /**
   * Muting takes no confirmation sheet, where blocking does.
   *
   * Blocking is bidirectional, cuts DMs and shows on their profile, so it is
   * worth stopping to ask. A mute is one-way, private and reversible — nothing
   * is severed and the other account never learns of it — so a confirmation
   * step would be friction protecting against nothing.
   */
  const handleMute = useCallback(() => {
    requireAuth?.(async () => {
      if (!creatorIdentifier) return;
      onClose();
      const unmute = isMuted;
      try {
        if (unmute) await unmuteUser(creatorIdentifier);
        else await muteUser(creatorIdentifier);
        if (unmute) mutedFromMenu.delete(creatorKey); else mutedFromMenu.add(creatorKey);
        setIsMuted(!unmute);
        onMuteChange?.(!unmute);
        toastSuccess(unmute
          ? t("postOptions.unmutedUser", { name: creatorDisplayName, defaultValue: "Unmuted {{name}}" })
          : t("postOptions.mutedUser", { name: creatorDisplayName }));
      } catch (e) {
        console.error("[PostOptionsMenu] mute error", e);
        toastError(t("postOptions.muteFailed"));
      }
    });
  }, [requireAuth, onClose, creatorIdentifier, creatorKey, isMuted, creatorDisplayName, onMuteChange, t]);

  /**
   * "Not interested": saved at once, then the sheet turns into the follow-up
   * choices in place (just this post, fewer from @name, fewer about #topic).
   * The card leaves when one is picked, or when the sheet is closed (= just
   * this post).
   */
  const [niLoading, setNiLoading] = useState(false);
  const [niTopics, setNiTopics] = useState<string[] | null>(null);
  const niDone = useRef(false);
  const handleNotInterested = useCallback(() => {
    requireAuth?.(async () => {
      const id = Number(tokenId);
      if (!Number.isFinite(id) || id <= 0) return;
      setNiLoading(true);
      try {
        const { topics } = await setNotInterested(id);
        niDone.current = false;
        setNiTopics(topics);
      } catch (e) {
        console.error("[PostOptionsMenu] not interested error", e);
        onClose();
        toastError(t("common.tryAgain"));
      } finally {
        setNiLoading(false);
      }
    });
  }, [requireAuth, onClose, tokenId, t]);

  const finishNotInterested = useCallback((choice: { scope: "post" } | { scope: "creator" } | { scope: "topic"; topic: string }) => {
    if (niDone.current) return;
    niDone.current = true;
    const id = Number(tokenId);
    onClose();
    markNotInterested(id);
    const done = () => toastSuccess(choice.scope === "creator"
      ? t("postOptions.notInterestedCreatorDone", { name: creatorDisplayName })
      : choice.scope === "topic"
        ? t("postOptions.notInterestedTopicDone", { topic: `#${choice.topic}` })
        : t("postOptions.notInterestedDone"));
    if (choice.scope === "post") { done(); return; }
    setNotInterested(id, false, choice)
      .then(done)
      .catch(() => toastError(t("common.tryAgain")));
  }, [tokenId, onClose, creatorDisplayName, t]);

  /**
   * "Why am I seeing this?": the sheet turns into the main reasons in place
   * (libs/why-seeing), with quick controls under them that reuse the signals
   * the app already sends: tag follows, Not interested, muted words.
   */
  const [whyOpen, setWhyOpen] = useState(false);
  useEffect(() => { if (!visible) setWhyOpen(false); }, [visible]);
  const { data: followedTags = [] } = useQuery({
    queryKey: FOLLOWED_TAGS_KEY,
    queryFn: getFollowedTags,
    enabled: whyOpen && !!user,
    staleTime: 5 * 60 * 1000,
  });
  const whyTopics = useMemo(
    () => (whyOpen ? postTopics([post?.name, post?.description].filter(Boolean).join("\n"), Array.isArray(post?.category) ? post.category : null) : []),
    [whyOpen, post?.name, post?.description, post?.category],
  );
  const whyList = useMemo(() => (whyOpen ? whyReasons({
    signals: {
      boosted: !!post?.__boosted,
      createdAt: post?.createdAt,
      likes: post?.likes ?? post?.totalVotes?.for,
      comments: post?.commentCount,
      views: post?.views,
      authorFollowers: typeof post?.minterFollowers === "number" ? post.minterFollowers : null,
    },
    topics: whyTopics,
    followedTags,
    followingAuthor: isFollowing,
    authorName: creatorDisplayName,
  }) : []), [whyOpen, post, whyTopics, followedTags, isFollowing, creatorDisplayName]);
  const whyNewTopic = whyTopics.find((topic) => !followedTags.includes(topic));
  const whyTopic = whyTopics[0];
  const whyText = (r: WhyReason) => {
    switch (r.key) {
      case "boosted": return t("whySeeing.reasonBoosted");
      case "following": return t("whySeeing.reasonFollowing", { name: r.value ?? "" });
      case "followedTag": return t("whySeeing.reasonFollowedTag", { topic: r.value });
      case "topic": return t("whySeeing.reasonTopic", { topic: r.value });
      case "popular": return t("whySeeing.reasonPopular");
      case "newCreator": return t("whySeeing.reasonNewCreator");
      case "recent": return t("whySeeing.reasonRecent");
      default: return t("whySeeing.reasonDiscover");
    }
  };

  const whyMore = useCallback(() => {
    const topic = whyNewTopic;
    if (!topic) { handleFollowToggle(); return; }
    onClose();
    requireAuth?.(async () => {
      try {
        await followTag(topic);
        queryClient.setQueryData<string[]>(FOLLOWED_TAGS_KEY, (old) => [...(old ?? []), topic]);
        toastWithAction("success", t("whySeeing.moreDone", { topic: `#${topic}` }), t("common.undo"), () => {
          unfollowTag(topic)
            .then(() => queryClient.setQueryData<string[]>(FOLLOWED_TAGS_KEY, (old) => (old ?? []).filter((x) => x !== topic)))
            .catch(() => toastError(t("common.tryAgain")));
        });
      } catch {
        toastError(t("common.tryAgain"));
      }
    });
  }, [whyNewTopic, handleFollowToggle, onClose, requireAuth, queryClient, t]);

  const whyFewer = useCallback(() => {
    const id = Number(tokenId);
    if (!Number.isFinite(id) || id <= 0) return;
    onClose();
    requireAuth?.(async () => {
      try {
        await setNotInterested(id);
        markNotInterested(id);
        toastWithAction("success", t("postOptions.notInterestedDone"), t("common.undo"), () => {
          markNotInterested(id, false);
          setNotInterested(id, true).catch(() => toastError(t("common.tryAgain")));
        });
      } catch {
        toastError(t("common.tryAgain"));
      }
    });
  }, [tokenId, onClose, requireAuth, t]);

  const whyMute = useCallback(() => {
    const id = Number(tokenId);
    const topic = whyTopic;
    if (!Number.isFinite(id) || id <= 0 || !topic) return;
    onClose();
    requireAuth?.(async () => {
      let filterId: string | null = null;
      try {
        await setNotInterested(id);
        markNotInterested(id);
        await setNotInterested(id, false, { scope: "topic", topic });
        const filter = await createKeywordFilter({ phrase: `#${topic}`, wholeWord: true, action: "hide", contexts: ["home", "public"], expiresIn: null });
        filterId = filter?.id ?? null;
        queryClient.invalidateQueries({ queryKey: KEYWORD_FILTERS_QUERY_KEY });
      } catch {
        toastError(t("common.tryAgain"));
        return;
      }
      toastWithAction("success", t("whySeeing.muteDone", { topic: `#${topic}` }), t("common.undo"), () => {
        markNotInterested(id, false);
        Promise.all([filterId ? deleteKeywordFilter(filterId) : Promise.resolve(), setNotInterested(id, true)])
          .then(() => queryClient.invalidateQueries({ queryKey: KEYWORD_FILTERS_QUERY_KEY }))
          .catch(() => toastError(t("common.tryAgain")));
      });
    });
  }, [tokenId, whyTopic, onClose, requireAuth, queryClient, t]);

  const handleConfirmBlock = useCallback(async () => {
    if (!creatorIdentifier) return;
    setBlockLoading(true);
    try {
      if (isBlocked) {
        await unblockUser(creatorIdentifier);
        blockedFromMenu.set(creatorKey, false);
        setBlockedLocal(false);
        onBlockChange?.(false);
        toastSuccess(t("postOptions.unblockedUser", { name: creatorDisplayName }));
      } else {
        await blockUser(creatorIdentifier);
        blockedFromMenu.set(creatorKey, true);
        setBlockedLocal(true);
        onBlockChange?.(true);
        toastSuccess(t("postOptions.blockedUser", { name: creatorDisplayName }));
      }
    } catch (e) {
      console.error("[PostOptionsMenu] block toggle error", e);
      toastError(isBlocked ? t("postOptions.unblockFailed") : t("postOptions.blockFailed"));
    } finally {
      setBlockLoading(false);
      setShowBlockConfirm(false);
      closeAll();
    }
  }, [creatorIdentifier, creatorKey, creatorDisplayName, isBlocked, onBlockChange, closeAll]);

  const handleOpenDelete = useCallback(() => {
    openSubModal(() => setShowDeleteConfirm(true));
  }, [openSubModal]);

  const handleShare = useCallback(async () => {
    if (tokenId == null) return;
    // An article shares as its readable title link.
    const articleSlug = typeof post?.articleSlug === "string" ? post.articleSlug : "";
    const link = `${WEBSITE_LINK || ""}/app/post/${articleSlug || tokenId}`;
    const url = liveSharePublic === undefined ? link : withLiveShareRef(link, liveSharePublic);
    try {
      const result = await shareWithRef({
        message: t("copy.7cbcbe364e76", { defaultValue: "Check out this post {{value1}}", value1: url }),
        url,
      }, undefined, liveSharePublic === undefined ? "post" : "live");
      if (result.action === Share.sharedAction) reportPostEvent(tokenId, "share");
    } catch {}
    onClose();
  }, [tokenId, post?.articleSlug, liveSharePublic, onClose, t]);

  const followLabel = isFollowRequestPending
    ? t("postOptions.cancelRequest")
    : isFollowing
    ? t("postOptions.unfollow", { name: creatorDisplayName })
    : t("postOptions.follow", { name: creatorDisplayName });

  const followIcon: IconName = isFollowRequestPending
    ? "X"
    : isFollowing
    ? "UserMinus"
    : "UserPlus";

  return (
    <>
      {/* Main options sheet */}
      <GlassModal
        visible={visible && !sheetHidden}
        onClose={() => (niTopics ? finishNotInterested({ scope: "post" }) : openSubModal(closeAll))}
        onDismiss={openPendingSubModal}
        presentation="bottom"
        scrollable
        maxHeight={scroller ? "82%" : "70%"}
        blurIntensity={50}
      >
        {/* Grab handle */}
        <View className="items-center pt-3 pb-1">
          <View className="w-10 h-1 rounded-full bg-white/20" />
        </View>

        {whyOpen && !niTopics ? (
          <View className="pb-6">
            <Text style={{ color: "#F4F4F5" }} className="mx-6 mt-1 text-[17px] font-semibold">
              {t("whySeeing.title")}
            </Text>
            <Text style={{ color: "#A1A1AA" }} className="mx-6 mt-1 mb-2 text-[13px]">
              {t("whySeeing.subtitle")}
            </Text>
            {whyList.map((r) => (
              <View key={r.key} className="mx-3 flex-row items-center px-3 py-2.5">
                <View className="w-5 h-5 items-center justify-center mr-3">
                  <Icon name={WHY_ICONS[r.key]} size={20} color="#E5E7EB" />
                </View>
                <Text style={{ color: "#E5E7EB" }} className="flex-1 text-[14px] leading-5">
                  {whyText(r)}
                </Text>
              </View>
            ))}
            <View className="mx-5 my-1 h-px bg-white/10" />
            <Text style={{ color: "#A1A1AA" }} className="mx-6 mb-1 mt-1 text-[13px] font-semibold">
              {t("whySeeing.tuneTitle")}
            </Text>
            {(!!whyNewTopic || (!isFollowing && !isFollowRequestPending && !!creatorIdentifier)) && (
              <OptionRow
                icon="Plus"
                label={t("whySeeing.more")}
                sublabel={whyNewTopic
                  ? t("whySeeing.moreTopicHint", { topic: `#${whyNewTopic}` })
                  : t("whySeeing.moreCreatorHint", { name: creatorDisplayName })}
                onPress={whyMore}
              />
            )}
            {Number(tokenId) > 0 && (
              <OptionRow icon="Minus" label={t("whySeeing.fewer")} sublabel={t("whySeeing.fewerHint")} onPress={whyFewer} />
            )}
            {Number(tokenId) > 0 && !!whyTopic && (
              <OptionRow
                icon="VolumeX"
                label={t("whySeeing.mute", { topic: `#${whyTopic}` })}
                sublabel={t("whySeeing.muteHint")}
                onPress={whyMute}
              />
            )}
          </View>
        ) : niTopics ? (
          <View className="pb-6">
            <Text style={{ color: "#A1A1AA" }} className="mx-6 mb-1 mt-1 text-[13px] font-semibold">
              {t("postOptions.notInterestedAsk")}
            </Text>
            <OptionRow icon="Check" label={t("postOptions.notInterestedJustPost")} onPress={() => finishNotInterested({ scope: "post" })} />
            {!isOwner && !!creatorDisplayName && (
              <OptionRow
                icon="User"
                label={t("postOptions.notInterestedFewerFrom", { name: creatorDisplayName })}
                onPress={() => finishNotInterested({ scope: "creator" })}
              />
            )}
            {niTopics.map((topic) => (
              <OptionRow
                key={topic}
                icon="Hash"
                label={t("postOptions.notInterestedFewerAbout", { topic: `#${topic}` })}
                onPress={() => finishNotInterested({ scope: "topic", topic })}
              />
            ))}
          </View>
        ) : (
        <View className="pb-6">
          {scroller?.header}
          {scroller?.filters ?? <>
          {scroller?.controls(action => openSubModal(() => { closeAll(); action(); }))}
          {shortsLayout && (
            <OptionSwitchRow icon="Ellipsis" label={t("shortsLayout.side")}
              checked={shortsLayout.side} onPress={shortsLayout.toggle} />
          )}
          {scroller && player ? <PlayerRowsBlock player={player} onClose={onClose} /> : null}
          {/* First row: any public post can go on a Moment straight from its card; the server refuses private accounts' posts. */}
          {numericTokenId != null && !Number.isNaN(numericTokenId) && canShareToMoment(post) && (
            <OptionRow
              icon="moment-add"
              label={t("stories.shareToMoment", "Share to Moment")}
              onPress={() => openSubModal(() => {
                onClose();
                const open = () => openPostMoment(numericTokenId);
                if (requireAuth) requireAuth(open);
                else open();
              })}
            />
          )}

          {clearScreen && (
            <OptionRow
              icon={clearScreen.cleared ? "Eye" : "EyeOff"}
              label={clearScreen.cleared
                ? t("liveViewer.showControls", { defaultValue: "Show controls" })
                : t("liveViewer.clearScreen", { defaultValue: "Clear screen" })}
              onPress={() => { onClose(); clearScreen.onToggle(); }}
            />
          )}
          {chatPanel && (
            <OptionSwitchRow
              icon="MessageSquare"
              label={t("liveViewer.showChat")}
              checked={chatPanel.visible}
              onPress={chatPanel.onToggle}
            />
          )}
          {chatOverlay ? (
            <OptionSwitchRow
              icon="MessageSquare"
              label={t("liveOverlay.showCreatorChat", { defaultValue: "Show creator’s chat overlay" })}
              checked={chatOverlay.visible}
              onPress={chatOverlay.onToggle}
            />
          ) : null}
          {lighterVideo && <LiveQualityRow {...lighterVideo} />}
          {!scroller && player ? <PlayerRowsBlock player={player} onClose={onClose} /> : null}
          {quick ? <QuickBlock quick={quick} onClose={onClose} /> : null}
          {/* Bookmark / pin / post info — first, as in the web drawer. A host
              that also shows these on its action bar still passes them: the
              menu is where people look for an action by name. */}
          {!!onFloat && (
            <OptionRow icon="PictureInPicture2" label={t("player.pictureInPicture")}
              onPress={() => { onClose(); onFloat(); }} />
          )}
          {!!onClip && (
            <OptionRow icon="Scissors" label={t("liveClips.button", { defaultValue: "Clip this moment" })}
              onPress={() => { onClose(); onClip(); }} />
          )}
          {!!copyMedia && (
            <OptionRow
              icon={copyMedia.kind === "video" ? "Video" : "Images"}
              label={copyMedia.kind === "video"
                ? t("postOptions.copyVideo", { defaultValue: "Copy video" })
                : copyMedia.kind === "gif"
                  ? t("postOptions.copyGif", { defaultValue: "Copy GIF" })
                  : t("postOptions.copyImage", { defaultValue: "Copy image" })}
              onPress={() => {
                onClose();
                const url = copyMedia.url();
                if (url) void copyMessageMedia(url, copyMedia.kind);
              }}
            />
          )}
          {!!onDownloadImage && (
            <OptionRow icon="Download" label={t("player.downloadImage")}
              onPress={() => { onClose(); onDownloadImage(); }} />
          )}
          {!!onDownloadVideo && (
            <OptionRow icon="Download" label={t("postOptions.download")}
              onPress={() => { onClose(); onDownloadVideo(); }} />
          )}
          {canCast && <CastToTvRow onClose={onClose} />}
          {!!onRemix && <OptionRow icon="Film" label={t("remix.title", { defaultValue: "Remix" })} onPress={() => setShowRemix(value => !value)} />}
          {!!onRemix && showRemix && <>
            <OptionRow icon="Camera" label={t("remix.greenScreen", { defaultValue: "Green screen" })} onPress={() => { onClose(); onRemix('green-screen'); }} />
            <OptionRow icon="Film" label={t("remix.collab", { defaultValue: "Collab" })} onPress={() => { onClose(); onRemix('collab'); }} />
            <OptionRow icon="Music" label={t("remix.sound", { defaultValue: "Use sound" })} onPress={() => { onClose(); onRemix('sound'); }} />
            <OptionRow icon="Scissors" label={t("remix.cut", { defaultValue: "Cut" })} onPress={() => { onClose(); onRemix('cut'); }} />
          </>}
          {!!onToggleSave && !quick && (
            <OptionRow
              icon="Bookmark"
              filled={isSaved}
              label={
                isSaved
                  ? t("postOptions.removeBookmark", "Remove bookmark")
                  : t("postOptions.bookmark", "Bookmark")
              }
              onPress={() => { onToggleSave(); onClose(); }}
            />
          )}

          {/* Pin — the creator's own posts only, and only once we have a token
              id to send. It lands on their profile's Pinned tab. */}
          {isOwner && numericTokenId != null && !Number.isNaN(numericTokenId) && (
            <OptionRow
              icon="Pin"
              filled={isPinned}
              label={
                isPinned
                  ? t("postOptions.unpinPost", "Unpin from your profile")
                  : t("postOptions.pinPost", "Pin to your profile")
              }
              loading={togglePinMutation.isPending}
              onPress={() => {
                if (togglePinMutation.isPending) return;
                togglePinMutation.mutate({ tokenId: numericTokenId, post });
              }}
            />
          )}

          {showCoAuthors && (
            <OptionRow
              icon="UserPlus"
              label={isOwner
                ? (coAuthors.users.length ? t("coAuthors.manage", "Co-authors") : t("coAuthors.invite", "Invite a co-author"))
                : coAuthors.invited
                  ? t("coAuthors.answerInvite", "Co-author invite")
                  : t("coAuthors.manage", "Co-authors")}
              onPress={() => { onClose(); setTimeout(() => openCoAuthorSheet(tokenId!), 300); }}
            />
          )}

          {canListen && speechAvailable && !!(currentTitle?.trim() || currentDescription?.trim() || currentArticleBody?.trim()) && (
            <OptionRow
              icon="Headphones"
              label={t("postOptions.listen", "Listen")}
              onPress={() => {
                onClose();
                listenToPost([currentTitle, currentArticleBody || currentDescription].filter(Boolean).join("\n"));
              }}
            />
          )}

          {!!onAskAi && (
            <OptionRow
              icon="assistant-slim"
              label={t("postOptions.aiOverview", "AI overview")}
              onPress={() => { onClose(); onAskAi(); }}
            />
          )}

          {!!linkUrl && (
            <OptionRow
              icon="RefreshCw"
              label={t("postOptions.refreshLinkPreview", "Refresh link preview")}
              onPress={() => {
                // The menu unmounts on close; the refresh carries on and the
                // card underneath repaints itself when it lands.
                onClose();
                void refreshLinkPreview(linkUrl).then((ok) => {
                  if (ok) toastSuccess(t("postOptions.linkPreviewRefreshed", "Link preview refreshed"));
                  else toastError(t("postOptions.linkPreviewRefreshFailed", "Couldn't reach that site. Try again later."));
                });
              }}
            />
          )}

          {!!onInfoPress && !quick && (
            <OptionRow
              icon="Info"
              label={t("postInfo.title", "Post info")}
              onPress={() => { onClose(); onInfoPress(); }}
            />
          )}

          {/* Share: a feed card has it on its action bar already. */}
          {!quick && (
            <OptionRow
              icon="Share2"
              label={t("postOptions.share")}
              sublabel={t("postOptions.shareDesc")}
              onPress={handleShare}
            />
          )}

          {/* Send to DM */}
          {!!onSendToDm && (
            <OptionRow
              icon="Send"
              label={t("postOptions.sendToDm")}
              sublabel={t("postOptions.sendToDmDesc")}
              onPress={() => { onClose(); setTimeout(() => onSendToDm(), 300); }}
            />
          )}

          {!!onTagPeople && (
            <OptionRow
              icon="UserRound"
              label={t("photoTags.title")}
              sublabel={t("photoTags.hint")}
              onPress={() => { onClose(); setTimeout(() => onTagPeople(), 300); }}
            />
          )}

          {!!onAddQuiz && (
            <OptionRow
              icon="Trophy"
              label={t("quiz.add")}
              sublabel={t("quiz.editorHint")}
              onPress={() => { onClose(); setTimeout(() => onAddQuiz(), 300); }}
            />
          )}

          {!!onRemoveMyTag && (
            <OptionRow
              icon="UserMinus"
              label={t("photoTags.removeMe")}
              onPress={() => { onClose(); onRemoveMyTag(); }}
            />
          )}

          {/* Translate text */}
          {!!onTranslatePress && (
            <OptionRow
              icon="Languages"
              label={t("postOptions.translatePost")}
              sublabel={t("postOptions.translateDesc")}
              onPress={() => { onTranslatePress(); onClose(); }}
            />
          )}

          {/* Translate image (image posts only) */}
          {!!onTranslateImagePress && (
            <OptionRow
              icon="Image"
              label={t("postOptions.translateImage")}
              sublabel={t("postOptions.translateImageDesc")}
              onPress={() => { onClose(); setTimeout(() => onTranslateImagePress(), 300); }}
            />
          )}

          {/* Dub — speak the video in the viewer's language */}
          {canDub && (
            <OptionRow
              icon="Mic"
              label={t("dub.menuLabel")}
              sublabel={dubOn ? t("dub.menuOn") : t("dub.menuDesc")}
              color={dubOn ? "#FFFFFF" : undefined}
              onPress={() => { void handleDubToggle(); }}
            />
          )}

          {/* Skippable sections — mark sponsor reads and intros, vote on
              other people's marks (web: VideoCard options). */}
          {canMarkSegments && tokenId != null && (
            <OptionRow
              icon="FastForward"
              label={t("postOptions.skippableSections")}
              sublabel={t("postOptions.skippableSectionsDesc")}
              onPress={() => openSubModal(() => setShowSegments(true))}
            />
          )}

          {/* Follow / Unfollow — only for non-owners */}
          {!isOwner && (
            <OptionRow
              icon={followIcon}
              label={followLabel}
              onPress={handleFollowToggle}
            />
          )}

          {/* Owner-only actions */}
          {isOwner && (
            <>
              {numericTokenId != null && !Number.isNaN(numericTokenId) && numericTokenId > 0 && (
                <OptionRow
                  icon="ChartNoAxesColumn"
                  label={t("copy.b8e082c979d9", { defaultValue: " Create Poll" }).trim()}
                  onPress={() => openSubModal(() => setShowPoll(true))}
                />
              )}
              {!hideEdit && (
                <OptionRow
                  icon="Pencil"
                  label={t("postOptions.editPost")}
                  sublabel={t("postOptions.editPostDesc")}
                  onPress={handleOpenEdit}
                />
              )}
              {!!onLayoutChange && tokenId != null && (photoCount > 1 || currentLayout === "comic") && (
                <OptionRow
                  icon="BookOpen"
                  label={currentLayout === "comic"
                    ? t("comic.toCarousel", { defaultValue: "Show as carousel" })
                    : t("comic.toComic", { defaultValue: "Make it a comic" })}
                  onPress={handleLayoutToggle}
                />
              )}
              {/* Boost. Offered to every owner rather than only to badge
                  holders: the sheet explains what a badge buys and links to
                  staking, which is worth more than hiding the row from the
                  people who have not staked yet. */}
              {TOKEN_SPENDING_ENABLED && !!onBoostPress && tokenId != null && (
                <OptionRow
                  icon="Zap"
                  label={t("feedCard.boostPost")}
                  sublabel={t("postOptions.boostPostDesc")}
                  onPress={() => { onClose(); setTimeout(() => onBoostPress(), 300); }}
                />
              )}
              {/* Only for posts published off-chain — 'signed' is the status
                  the backend keeps them at for life. */}
              {postStatus === "signed" && tokenId != null && showPurchaseOffer && (
                <OptionRow
                  icon="Gem"
                  label={t("upload.mintPost")}
                  sublabel={t("postOptions.mintPostDesc")}
                  loading={isMinting}
                  onPress={() => (DIGITAL_PURCHASES_ENABLED ? openSubModal(() => setShowMintSheet(true)) : (onClose(), openWebPurchase(`/app/post/${tokenId}/info`)))}
                />
              )}
              <OptionRow
                icon={isHidden ? "Eye" : "EyeOff"}
                label={isHidden ? t("postOptions.showPost") : t("postOptions.hidePost")}
                sublabel={
                  isHidden
                    ? t("postOptions.showPostDesc")
                    : t("postOptions.hidePostDesc")
                }
                loading={visibilityLoading}
                onPress={handleVisibilityToggle}
              />
            </>
          )}

          {/* Separator */}
          <View className="mx-5 my-1 h-px bg-white/10" />

          {/* Report — for non-owners */}
          {!isOwner && (
            <>
              {TOKEN_SPENDING_ENABLED && !!onGiftBoostPress && tokenId != null && (
                <OptionRow
                  icon="Gift"
                  label={t("postOptions.giftBoost")}
                  sublabel={t("postOptions.giftBoostDesc")}
                  onPress={() => { onClose(); setTimeout(() => onGiftBoostPress(), 300); }}
                />
              )}
              {!hideReportContent && (
                <OptionRow
                  icon="Flag"
                  label={t("postOptions.reportVideo")}
                  sublabel={t("postOptions.reportVideoDesc")}
                  color="#D4D4D8"
                  onPress={handleOpenReportContent}
                />
              )}
              <OptionRow
                icon="UserMinus"
                label={t("postOptions.reportUser")}
                sublabel={t("postOptions.reportUserDesc", { name: creatorDisplayName })}
                color="#D4D4D8"
                onPress={handleOpenReportUser}
              />

              {/* Separator */}
              <View className="mx-5 my-1 h-px bg-white/10" />

              {/* Mute above Block, and in the neutral colour rather than the
                  destructive red: it is the one most people actually want, and
                  it severs nothing. Only shown when not already blocked —
                  muting someone you have blocked would change nothing. */}
              <OptionRow
                icon="Info"
                label={t("whySeeing.menu")}
                onPress={() => setWhyOpen(true)}
              />

              {Number(tokenId) > 0 && (
                <OptionRow
                  icon="EyeOff"
                  label={t("postOptions.notInterested")}
                  sublabel={t("postOptions.notInterestedHint")}
                  loading={niLoading}
                  onPress={handleNotInterested}
                />
              )}

              {!isBlocked && (
                <OptionRow
                  icon={isMuted ? "Volume2" : "VolumeX"}
                  label={isMuted
                    ? t("postOptions.unmuteUser", { name: creatorDisplayName, defaultValue: "Unmute {{name}}" })
                    : t("postOptions.muteUser", { name: creatorDisplayName })}
                  sublabel={isMuted
                    ? t("postOptions.unmuteDesc", { defaultValue: "See their posts again" })
                    : t("postOptions.muteDesc")}
                  onPress={handleMute}
                />
              )}

              <OptionRow
                icon={isBlocked ? "LockOpen" : "Ban"}
                label={isBlocked ? t("postOptions.unblockUser", { name: creatorDisplayName }) : t("postOptions.blockUser", { name: creatorDisplayName })}
                sublabel={isBlocked ? t("postOptions.unblockDesc") : t("postOptions.blockDesc")}
                color="#F4F4F5"
                onPress={handleOpenBlock}
              />
            </>
          )}

          {/* Delete — the owner, or a moderator on somebody else's post */}
          {(isOwner || canModerate) && (
            <OptionRow
              icon="Trash2"
              label={t("postOptions.deletePost")}
              sublabel={t("postOptions.deletePostDesc")}
              color="#F4F4F5"
              onPress={handleOpenDelete}
            />
          )}
          </>}
        </View>
        )}
      </GlassModal>

      {canMarkSegments && tokenId != null && segmentsOpened && (
        <SegmentMarkerSheet
          visible={showSegments}
          tokenId={tokenId}
          onClose={() => { setShowSegments(false); closeAll(); }}
        />
      )}

      {showMintSheet && tokenId != null && (
        <MintChainSheet
          visible={showMintSheet}
          defaultChainId={postChainId ?? defaultChainId}
          isMinting={isMinting}
          // A post mints its 1,000 fractions. Copies and royalties are for
          // NFTs made in the market's Create tab.
          hideEdition
          onClose={() => { setShowMintSheet(false); closeAll(); }}
          onConfirm={(chainId, edition) => {
            mintExisting(Number(tokenId), postChainId ?? defaultChainId, chainId, edition).then((ok) => {
              if (ok) { setShowMintSheet(false); closeAll(); }
            });
          }}
        />
      )}

      {showPoll && numericTokenId != null && (
        <CreatePollSheet
          visible={showPoll}
          tokenId={numericTokenId}
          onClose={() => { setShowPoll(false); closeAll(); }}
          onCreated={() => { setShowPoll(false); closeAll(); }}
        />
      )}

      {/* Delete confirmation */}
      {deleteOpened && <ConfirmModal
        visible={showDeleteConfirm}
        title={t("postOptions.deleteConfirmTitle")}
        description={canModerate ? t("modDelete.postBody") : t("postOptions.deleteConfirmDesc")}
        confirmText={t("common.delete")}
        cancelText={t("common.cancel")}
        confirmKind="danger"
        loading={deleteLoading}
        onConfirm={handleDeleteConfirm}
        onCancel={() => { setShowDeleteConfirm(false); closeAll(); }}
      />}

      {/* Edit modal */}
      {editOpened && <EditPostModal
        visible={showEdit}
        onClose={() => { setShowEdit(false); closeAll(); }}
        tokenId={tokenId}
        initialTitle={currentTitle}
        initialDescription={currentDescription}
        initialArticleBody={currentArticleBody}
        initialCategories={currentCategories}
        initialCommentsDisabled={currentCommentsDisabled}
        initialShopLinks={currentShopLinks}
        initialContentRating={currentContentRating}
        initialForKids={currentForKids}
        initialSpoilerText={currentSpoilerText}
        initialQuotePolicy={currentQuotePolicy}
        initialLicense={currentLicense}
        initialReplyPolicy={currentReplyPolicy}
        initialVisibility={currentVisibility}
        canReplaceVideo={canReplaceVideo}
        alwaysShowTitle={isAudio}
        onSuccess={handleEditDone}
      />}

      {/* Report content modal */}
      {reportContentOpened && <ReportModal
        visible={showReportContent}
        onClose={() => { setShowReportContent(false); closeAll(); }}
        type="content"
        tokenId={tokenId}
      />}

      {/* Report user modal */}
      {reportUserOpened && <ReportModal
        visible={showReportUser}
        onClose={() => { setShowReportUser(false); closeAll(); }}
        type="user"
        userId={creatorIdentifier}
        userName={creatorDisplayName}
      />}

      {/* Block/Unblock confirmation */}
      {blockOpened && <ConfirmBlockModal
        visible={showBlockConfirm}
        mode={isBlocked ? "unblock" : "block"}
        targetLabel={creatorDisplayName}
        onConfirm={handleConfirmBlock}
        onCancel={() => { setShowBlockConfirm(false); closeAll(); }}
        loading={blockLoading}
      />}

    </>
  );
};

/** True from the first time `open` is set: a sheet is built when it is first used, then kept. */
function useOpenedOnce(open: boolean): boolean {
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  return opened;
}

const PostOptionsMenu = memo(PostOptionsMenuComponent);
export default PostOptionsMenu;
