import ReplyThreadSettings from "../components/Notifications/ReplyThreadSettings";
import NotificationMuteSheet, { canOpenNotificationMute } from "../components/Notifications/NotificationMuteSheet";
import { ReminderNote } from "../components/Notifications/NotificationKeepOptions";
import { isInForLater, useNotificationKeeps, type KeptNotification, type NotificationKeepActions } from "../hooks/useNotificationKeeps";
import LoadErrorState from "../components/ui/LoadErrorState";
import PrimaryButton from "../components/ui/PrimaryButton";
import { endMenuTrip } from "../libs/returnTrip";
import { createSteadyTap } from "../libs/steady-tap";
import SwipeableRow, { type SwipeAction } from "../components/common/SwipeableRow";
import { deleteNotificationIds } from "../libs/delete-notifications";
import { formatCount } from "../libs/format-count";
import { haptic } from "../libs/haptics";
import { FEED_PAGE_LEAD, growingPage, pagesHolding } from "../libs/pageLead";
import SkeletonBlock from '../components/Feed/SkeletonBlock';
import { RouteBusyMark } from '../context/RouteBusyContext';
import { openChatMention } from "../libs/openChatMention";
import React, { useState, useCallback, useMemo, useEffect, useLayoutEffect, useRef } from "react";
import { useOnDemandTranslate } from "../hooks/useOnDemandTranslate";
import { ensureAiConsent } from "../libs/ai-consent";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  Platform,
  UIManager,
  InteractionManager,
  AppState,
  StyleSheet,
} from "react-native";
import PageContentSkeleton from "../components/common/PageContentSkeleton";

import { DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import { FlashList } from "@shopify/flash-list";
import Animated, {
  Easing,
  runOnJS,
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  FadeIn,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import { PageEmpty, PageTabs } from "../components/page/PageKit";
import { useOpenPage } from "../components/page/openPage";
import { 
  getNotifications, 
  markNotificationAsRead, 
  markAllNotificationsAsRead,
  clearAllNotifications,
  acceptFollowRequest,
  rejectFollowRequest,
  followUser,
  type NotificationItem,
  type NotificationCategory,
} from "../services/user.service";
import { approveMember, getCommunityBySlug, rejectMember } from "../services/communities.service";
import { reportActionError } from "../libs/error-feedback";
import {
  fetchCustomNotifications,
  fetchRequestNotificationPage,
  isCustomNotificationId,
  markCustomNotificationRead,
  markAllCustomNotificationsRead,
  type CustomNotificationItem,
} from "../libs/custom-notifications";
import { supabase } from "../services/supabase";
import { useUser, useAuthState, useAuthActions } from "../context/AuthContext";
import { useGateToHome } from "../hooks/useGateToHome";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import { dismissSeenNotifications } from "../services/push/push.service";
import { fractionOfferTarget } from "../libs/fraction-offer-target";
import { ScreenNames } from "../navigation/ScreenNames";
import { acceptedFollowRows, recordAcceptedFollow, useAcceptedFollows } from '../libs/accepted-follow-requests';
import { groupedAmount, localizedNotificationContent } from "../libs/notification-content";
import { formatShortAgo } from "../libs/date.util";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import { seedUserProfileCache } from "../hooks/useUserProfileData";
import { SongRecord } from "../components/Home/SongRecord";
import { buildCdnPath, getAvatarUrl, getBadgeUrlFor, getShortsThumbnailUrl } from "../libs";
import { clearCutoff } from "../libs/notification-cutoff";
import { toastError, toastInfo, toastSuccess } from "../libs/toast";
import { cdnImage } from "../libs/cdnImage";
import { addDismissedIds, getDismissedIds } from "../libs/notifications.dismissed";
import { openInApp } from "../libs/links.utils";
import { APP_TOKENS_QUERY_KEY } from "../hooks/useAppTokens";
import { emitStageDeepLink } from "../libs/deeplink.events";
import { stageDeepLinkFor } from "../libs/stage-notifications";
import { socialAvatarKey, useSocialAvatar } from "../hooks/useSocialAvatar";
import Avatar from "../components/common/Avatar";
import SmartImage from "../components/common/SmartImage";
import { reactionMeta } from "../libs/reactions";
import AppealSheet from "../components/Notifications/AppealSheet";
import NotificationCommentCard, { notificationHasComment } from "../components/Notifications/NotificationCommentCard";
import NotificationRequestCard from "../components/Notifications/NotificationRequestCard";
import { notificationHasRequestCard } from "../libs/notification-request";
import QuickSettingsSheet from "../components/Notifications/QuickSettingsSheet";
import ThumbReadButton from "../components/Notifications/ThumbReadButton";
import ConfirmModal from "../components/common/ConfirmModal";
import { useOpenedOnce } from "../components/ui/WhenOpened";
import { MOTION } from "../theme/motion";
import NotificationSearchLine, { notificationMatches } from "../components/Notifications/NotificationSearchLine";
import CreatorTipCard from "../components/Notifications/CreatorTipCard";
import NotificationCatchUp from "../components/Notifications/NotificationCatchUp";
import PageDrawer, { PageDrawerScrollView } from "../components/common/PageDrawer";

// The drawer's scroll view, so the drawer can share the finger with the list.
const renderDrawerScroll = (props: React.ComponentProps<typeof PageDrawerScrollView>) => <PageDrawerScrollView {...props} />;
import { postWarmKey, warmRequest } from "../libs/navPrefetch";
import { getNFT } from "../services/nft.service";
import { nftToReplyPost, resolveReplyPostThumbnail } from "../libs/replyPostDisplay";
import { createLogger } from "../libs/logger";
import {
  applyMarkedAllRead,
  invalidateNotificationSnapshot,
  markAllReadSettled,
  unreadTotal,
  mergeFirstPage,
  noteMarkedAllRead,
  readNotificationSnapshot,
  takeInflightFirstPage,
  writeNotificationSnapshot,
} from "../libs/notifications-cache";
import { useWebSocketApi } from "../context/WebSocketContext";
import { orderNotificationTabKeys } from "../libs/notification-tab-order";
import {
  NotificationType,
  getNotificationIconConfig,
  NON_CLICKABLE_TYPES,
  BADGE_DELEGATION_TYPES,
  BADGE_LADDER_TYPES,
} from "../services/enums/notification.enums";
import { useAppTheme } from "../context/ThemeContext";
import { notificationAccentFill } from "../components/Notifications/notificationAccent";
import { DhbCoin } from "../components/common/DhbCoin";
import { DIGITAL_PURCHASES_ENABLED, IS_APP_STORE_BUILD } from "../config/storefront";
import {
  MINIMAL_HAIRLINE,
} from "../theme/minimal";
import { Collapsible, CollapsibleChevron } from "../components/ui/Collapsible";
import { openMomentById } from '../libs/open-moment';
import { avatarRadius } from "../libs/avatar-shape";
import InviteCodeClaimCard from "../components/Affiliate/InviteCodeClaimCard";
import NameBadge from "../components/common/NameBadge";
import { wallRows } from "../components/common/RowWall";
import { errorLine } from "../libs/friendly-error";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

type NotificationTypeFilter = 'all' | 'likes' | 'follows' | 'comments' | 'reposts' | 'features' | 'communities' | 'nfts' | 'stores' | 'subscriptions' | 'tips' | 'payments' | 'livestreams';

function hideDuplicateReplyMentions(items: NotificationItem[]): NotificationItem[] {
  const replies = new Set(
    items
      .filter((item) => (item.type === NotificationType.COMMENT_REPLY || item.type === NotificationType.CREATOR_COMMENT_REPLY) && item.commentId && item.actorAddress)
      .map((item) => `${item.commentId}:${item.actorAddress!.toLowerCase()}`),
  );
  return items.filter((item) =>
    item.type !== NotificationType.MENTION ||
    !item.commentId ||
    !item.actorAddress ||
    !replies.has(`${item.commentId}:${item.actorAddress.toLowerCase()}`),
  );
}

// `label` is an i18n key: the screen is wired to i18next, and hardcoded tab
// names left 109 locales reading English here.
const TYPE_TABS: { key: NotificationTypeFilter; icon: string; label: string }[] = [
  { key: 'all', icon: 'Bell', label: "notifications.all" },
  { key: 'likes', icon: 'Heart', label: "notifications.likes" },
  { key: 'follows', icon: 'UserPlus', label: "notifications.follows" },
  { key: 'comments', icon: 'MessageSquareText', label: "notifications.comments" },
  { key: 'reposts', icon: 'Repeat2', label: "notifications.reposts" },
  { key: 'features', icon: 'Lightbulb', label: "notifications.features" },
  { key: 'communities', icon: 'UsersRound', label: "nav.communities" },
  { key: 'subscriptions', icon: 'Star', label: "notifications.subs" },
  { key: 'tips', icon: 'Gem', label: "notifications.tips" },
  { key: 'payments', icon: 'CreditCard', label: "notifications.payments" },
  { key: 'livestreams', icon: 'Zap', label: "notifications.live" },
  { key: 'nfts', icon: 'PieChart', label: "nav.nfts" },
  { key: 'stores', icon: 'Store', label: "notifications.stores" },
];

/**
 * Newest first by the time the day headings read (a grouped row's updatedAt).
 * Unread rows keep their place in time and only carry the unread dot: an
 * unread reaction from 22m ago sat above a read one from 4m ago when unread
 * rows were lifted to the top, which read as a random order.
 */
function byFeedGroup(items: NotificationItem[]): NotificationItem[] {
  const at = (n: NotificationItem) => new Date(n.updatedAt || n.createdAt).getTime() || 0;
  return [...items].sort((a, b) => at(b) - at(a));
}

const FILTER_TYPE_MAP: Record<NotificationTypeFilter, NotificationType[]> = {
  all: [],
  likes: [
    NotificationType.LIKE,
    NotificationType.COMMENT_LIKE,
    NotificationType.STORY_LIKE,
    ...(['generation_like', 'generation_comment_like', 'feature_request_like', 'governance_vote', 'feature_request_comment_like', 'governance_comment_like'] as unknown as NotificationType[]),
  ],
  follows: [NotificationType.FOLLOWING, NotificationType.FOLLOW_REQUEST, NotificationType.FOLLOW_REQUEST_ACCEPTED, ...(['affiliate_joined'] as unknown as NotificationType[])],
  comments: [
    NotificationType.COMMENT,
    NotificationType.COMMENT_REPLY,
    NotificationType.CREATOR_COMMENT_REPLY,
    NotificationType.MENTION,
    NotificationType.STORY_MENTION,
    NotificationType.STORY_COMMENT,
    ...([
      'community_mention',
      'feature_request_comment',
      'feature_request_reply',
      'feature_request_mention',
      'feature_request_activity',
      'generation_comment', 'generation_reply',
      'governance_comment',
      'governance_reply',
      'work_application_reply',
    ] as unknown as NotificationType[]),
  ],
  reposts: [NotificationType.REPOST, NotificationType.QUOTE, 'remix' as NotificationType],
  // Same split as web's filterTypeMap: feature request and store/trade rows
  // get their own tabs instead of only showing under All.
  features: [
    ...(['feature_request_like', 'feature_request_comment', 'feature_request_reply', 'feature_request_mention', 'feature_request_activity', 'feature_request_new', 'feature_request_comment_like', 'feature_request_status'] as unknown as NotificationType[]),
  ],
  communities: [
    ...(['community_chat', 'community_join', 'community_mention', 'community_here'] as unknown as NotificationType[]),
  ],
  nfts: [
    ...([
      'fraction_offer', 'fraction_offer_accepted', 'fraction_offer_rejected',
      'fraction_purchased', 'fraction_gift', 'fraction_sold', 'fraction_delivered', 'fraction_settled',
      'card_trade', 'card_set',
    ] as unknown as NotificationType[]),
  ],
  stores: [
    ...([
      'store_order',
      'username_offer', 'username_offer_accepted', 'username_offer_declined',
    ] as unknown as NotificationType[]),
  ],
  subscriptions: [NotificationType.SUBSCRIPTION, NotificationType.PPV_PURCHASE],
  // work_application / work_submission are Supabase-side rows with no entry in
  // this enum — cast in rather than invented as enum members, so nothing else
  // can start believing the API knows about them.
  tips: [
    NotificationType.TIP,
    NotificationType.BOUNTY_AVAILABLE,
    NotificationType.BOUNTY_CLAIMED,
    ...(['work_application', 'work_submission'] as unknown as NotificationType[]),
  ],
  payments: [NotificationType.FIAT_PAYMENT_COMPLETED],
  livestreams: [
    NotificationType.LIVESTREAM_START,
    ...(['stage_live', 'stage_reminder', 'debate_challenge', 'debate_accepted'] as unknown as NotificationType[]),
  ],
};

/**
 * Types the API does not store, so it cannot filter on them. Sending one makes
 * the API drop the whole filter and answer with an unfiltered page, so they are
 * stripped before the request and matched client-side only.
 *
 * fiat_payment_completed exists in this app's enum but has no counterpart
 * server-side and nothing emits it, so the Payments tab stays empty until
 * something does.
 */
const CLIENT_ONLY_TYPES = new Set<string>([
  NotificationType.FIAT_PAYMENT_COMPLETED,
  'remix',
  // Supabase-side. Sending either to the API drops the whole filter and returns
  // an unfiltered page, which is exactly the bug this set exists to prevent.
  'work_application',
  'work_submission',
  'work_application_reply',
  'affiliate_joined',
  'community_join',
  'community_mention',
  'community_here',
  'feature_request_like',
  'feature_request_comment',
  'feature_request_reply',
  'feature_request_mention',
  'feature_request_activity',
  'feature_request_new',
  'generation_like', 'generation_comment', 'generation_reply', 'generation_comment_like',
  'governance_vote',
  'governance_comment',
  'governance_reply',
  'feature_request_comment_like',
  'feature_request_status',
  'governance_comment_like',
  'governance_result',
  'store_order',
  'fraction_sold',
  'fraction_delivered',
  'fraction_settled',
  'stage_live',
  'stage_reminder',
  'debate_challenge',
  'debate_accepted',
]);

/** The subset of a tab's types the API can filter on, or undefined for no server filter. */
function apiTypesForFilter(filter: NotificationTypeFilter): string[] | undefined {
  const types = FILTER_TYPE_MAP[filter].filter((t) => !CLIENT_ONLY_TYPES.has(t));
  return types.length ? types : undefined;
}

// Minimal swaps every filled chip and small button in a row for a 1px
// outline, so the only fill left on a row is the unread wash.
const MINIMAL_OUTLINE = {
  backgroundColor: 'transparent',
  borderWidth: 1,
  borderColor: MINIMAL_HAIRLINE,
} as const;

interface TypeTabsProps {
  selected: NotificationTypeFilter;
  onSelect: (filter: NotificationTypeFilter) => void;
  counts: Record<NotificationTypeFilter, number>;
  activityCounts: Record<NotificationTypeFilter, number>;
  actions?: React.ReactNode;
  /** Tabs as words instead of icons. */
  words?: boolean;
}

const toolbarButton = { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' } as const;

const TypeTabs: React.FC<TypeTabsProps> = React.memo(({ selected, onSelect, counts, activityCounts, actions, words }) => {
  const { t } = useTranslation();
  const { skin } = useAppTheme();
  const [tabWidth, setTabWidth] = useState(0);
  const orderedTabKeys = useMemo(
    () => orderNotificationTabKeys(TYPE_TABS.map(({ key }) => key), activityCounts, 'all', 'stores'),
    [activityCounts],
  );

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center' }}>
      {actions}
      <View style={{ flex: 1, minWidth: 0 }} onLayout={event => setTabWidth(event.nativeEvent.layout.width)}>
        <PageTabs
          iconOnly={!words}
          value={selected}
          onChange={onSelect}
          tabs={orderedTabKeys.map((tabKey) => {
            const tab = TYPE_TABS.find(({ key }) => key === tabKey)!;
            const isActive = selected === tab.key;
            const count = counts[tab.key];
            const label = t(tab.label);
            return {
              id: tab.key,
              label,
              count: count > 0 ? count : undefined,
              icon: words ? undefined : (ink: string) => (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <Icon name={tab.icon as any} size={tab.key === 'reposts' ? 22 : 20}
                    color={isActive && !skin ? '#ff697d' : ink} strokeWidth={isActive ? 2 : 1.8} />
                  {isActive ? (
                    <Text numberOfLines={1} style={{ maxWidth: Math.min(110, Math.max(28, tabWidth - 80)), color: ink, fontSize: 12, fontWeight: '600' }}>
                      {label}
                    </Text>
                  ) : null}
                </View>
              ),
            };
          })}
        />
      </View>
    </View>
  );
});

// Monochrome constraint over the shared icon config: the per-type saturated
// tints bypass the monochrome system. Semantic color survives only where it
// means something — red for warnings/removals, green for money received.
const MONEY_RECEIVED_TYPES = new Set<string>([
  NotificationType.TIP,
  NotificationType.BOUNTY_CLAIMED,
  NotificationType.PPV_PURCHASE,
  NotificationType.FIAT_PAYMENT_COMPLETED,
]);
const WARNING_TYPES = new Set<string>([
  NotificationType.VIDEO_REMOVAL,
  NotificationType.ACCOUNT_WARNING,
]);
const MONO_ICON_COLORS = new Set(['#F4F4F5', '#D4D4D8']);

const getMonoIconConfig = (type: NotificationType | string): { name: string; color: string } => {
  const cfg = getNotificationIconConfig(type);
  if (WARNING_TYPES.has(type as string)) return { ...cfg, color: '#F4F4F5' };
  if (MONEY_RECEIVED_TYPES.has(type as string)) return { ...cfg, color: '#F4F4F5' };
  return MONO_ICON_COLORS.has(cfg.color) ? cfg : { ...cfg, color: '#D4D4D8' };
};

/**
 * Check if notification is clickable based on type and available data
 */
/**
 * Supabase-backed rows this screen knows how to open, beyond the bounty and
 * community ones handled just below. Each carries its destination in
 * `customReferenceId`: a feature request uuid, a proposal uuid, a stage's
 * short id or uuid, a post's token id.
 */
const SUPABASE_ROUTED_TYPES = new Set([
  'trench_price_alert',
  'feature_request_like',
  'feature_request_comment',
  'feature_request_reply',
  'feature_request_mention',
  'feature_request_activity',
  'feature_request_new',
  'generation_like', 'generation_comment', 'generation_reply', 'generation_comment_like',
  'governance_vote',
  'governance_comment',
  'governance_reply',
  'feature_request_comment_like',
  'feature_request_status',
  'governance_comment_like',
  'governance_result',
  'stage_live',
  'stage_reminder',
  'debate_challenge',
  'debate_accepted',
  'fraction_settled',
  'miniapp',
]);

const isNotificationClickable = (notification: NotificationItem): boolean => {
  const type = notification.type as NotificationType;

  if (type === NotificationType.FRACTION_OFFER) return !!fractionOfferTarget(notification.tokenId, notification);

  // Bounty rows carry job_number in customReferenceId, which is enough to open
  // the bounty — the uuid the detail screen wants is looked up on tap.
  const typeStr = notification.type as string;
  if (typeStr === 'game_turn') return notification.metadata?.game === 'sillycoin' || notification.metadata?.game === 'streamwich';
  if (['work_application', 'work_submission', 'work_application_reply'].includes(typeStr)) {
    return !!(notification as CustomNotificationItem).customReferenceId;
  }

  // Community rows carry the community slug, which is all CommunityDetail
  // needs. Without this they fell through to the default below, counted as
  // clickable on the strength of the actor alone, and then did nothing.
  if (typeStr === 'community_join' || typeStr === 'community_mention' || typeStr === 'community_here') {
    return !!(notification as CustomNotificationItem).customReferenceId;
  }
  // Grouped chat rows come from the API and carry the community in metadata.
  if (typeStr === 'community_chat') return !!(notification as any).metadata?.communitySlug;

  // DAO rows open the DAO screen with their proposal leading the list.
  if (String(typeStr).startsWith('dao_')) return true;

  // Every other Supabase-backed row. They carry no tokenId, so the default at
  // the bottom of this function passed them on the strength of having an actor
  // — the row looked tappable and the switch below then navigated to a post
  // that does not exist. What they all do carry is the id of the thing they
  // are about, so that is the test.
  if (SUPABASE_ROUTED_TYPES.has(typeStr)) {
    return !!(notification as CustomNotificationItem).customReferenceId;
  }

  // Non-clickable types (dislike doesn't generate notifications but just in case)
  if (NON_CLICKABLE_TYPES.has(type)) return false;

  // A like, mention or comment on a moment opens that moment.
  if (type === NotificationType.STORY_LIKE || type === NotificationType.STORY_MENTION || type === NotificationType.STORY_COMMENT) {
    return typeof notification.metadata?.storyId === 'string';
  }

  // Badge lending rows open settings, so they carry neither a tokenId nor
  // anything the default test below would pass them on.
  if (BADGE_DELEGATION_TYPES.has(typeStr)) return true;

  // Same shape, different page: a climb opens the ladder, not settings.
  if (BADGE_LADDER_TYPES.has(typeStr)) return true;
  
  // Follow request — handled via inline accept/reject buttons, not clickable to navigate
  if (type === NotificationType.FOLLOW_REQUEST) return false;

  // Joined through the reader's invite link — opens the new member's profile.
  if (typeStr === 'affiliate_joined') return !!notification.actorAddress;

  // Follow request accepted — navigate to the requester's profile
  if (type === NotificationType.FOLLOW_REQUEST_ACCEPTED) {
    return !!(notification.actorAddress || notification.actorUsername);
  }

  // Following/Subscription - need actor info to show profile
  if (type === NotificationType.FOLLOWING || type === NotificationType.SUBSCRIPTION) {
    return !!(notification.actorAddress || notification.actorUsername);
  }
  
  // Tagged in someone's bio: opens that profile.
  if (type === NotificationType.MENTION && notification.metadata?.mentionContext === 'bio') {
    return !!(notification.actorAddress || notification.actorUsername);
  }

  // Content types - need tokenId
  if (type === NotificationType.LIKE ||
      type === NotificationType.COMMENT ||
      type === NotificationType.COMMENT_REPLY ||
      type === NotificationType.COMMENT_LIKE ||
      type === NotificationType.REPOST ||
      type === NotificationType.TIP ||
      type === NotificationType.PPV_PURCHASE ||
      type === NotificationType.BOUNTY_AVAILABLE ||
      type === NotificationType.BOUNTY_CLAIMED ||
      type === NotificationType.VIDEO_MILESTONE ||
      type === NotificationType.MENTION) {
    return !!notification.tokenId;
  }

  // Quote - clickable if has quoteTokenId or tokenId
  if (type === NotificationType.QUOTE) {
    return !!(notification.metadata?.quoteTokenId || notification.tokenId);
  }
  
  // Livestream - need tokenId
  if (type === NotificationType.LIVESTREAM_START || type === NotificationType.CREATOR_POST) {
    return !!notification.tokenId;
  }
  
  if (type === NotificationType.SYSTEM && notification.metadata?.kind === 'team_invite') return true;

  // Other system notices need a destination.
  if (type === NotificationType.SYSTEM || 
      type === NotificationType.VIDEO_REMOVAL || 
      type === NotificationType.ACCOUNT_WARNING) {
    return !!(notification.metadata?.articleUrl);
  }
  
  // Default: clickable if has tokenId or actor info
  return !!(notification.tokenId || notification.actorAddress || notification.actorUsername);
};

/** Rendered size of the row's post preview, in CSS points. */
const THUMB_PT = 44;

/**
 * The API sends `tokenThumbnail` as a CDN-relative path ("images/2008.jpg"),
 * which React Native's image loader cannot resolve — so the row painted an
 * empty tile with the play badge floating in it, which is the "sideways
 * triangle instead of a preview" this fixes. Web has always prefixed the CDN
 * origin here; this is that same rule, plus the resize every other image in
 * the app asks for.
 */
function resolveNotificationThumbnail(item: NotificationItem, width = THUMB_PT): string | undefined {
  // Moment content becomes visible only after opening the viewer.
  const type = item.type as string;
  if (type === NotificationType.STORY_LIKE || type === NotificationType.STORY_MENTION || type === NotificationType.STORY_COMMENT) {
    return undefined;
  }
  const raw = item.tokenThumbnail?.trim();
  if (raw) {
    const absolute = /^https?:\/\//i.test(raw) ? raw : buildCdnPath(raw) ?? raw;
    return cdnImage(absolute, { width });
  }
  // Shorts carry no stored thumbnail path — their poster frame is derived from
  // the tokenId, the same way the feed builds it. Long-form video posts can't
  // be derived (the extension lives in the stored path), so they stay blank.
  if (item.postType === 'short' && item.tokenId != null) {
    return getShortsThumbnailUrl(item.tokenId, width);
  }
  return undefined;
}

/** Liked-post tiles under a row that groups one person's likes. */
const LIKED_POST_PT = 40;
const LIKED_POSTS_SHOWN = 5;

function LikedThumbnail({ viewer, avatar, tokenId, uri: picture, kind, quoted }: {
  viewer: string; avatar?: string; tokenId: number; uri?: string; kind: string; quoted: boolean;
}) {
  const audio = /audio|music|song/i.test(kind);
  // A live has only its last frame to show, often an ending card: every live gets the same tile instead.
  const live = kind === 'live';
  const uri = live ? undefined : picture;
  const [failed, setFailed] = useState<string[]>([]);
  const { data: cover } = useQuery({
    queryKey: ['notification-post-thumbnail', viewer, tokenId],
    enabled: !!viewer && audio && !quoted && (!uri || failed.includes(uri)),
    queryFn: async () => {
      const { result } = await getNFT(tokenId);
      if ((result.is_locked || result.streamInfo?.isLockContent) && !result.isUnlocked && !result.isOwner) return null;
      return resolveReplyPostThumbnail(nftToReplyPost(result, tokenId), tokenId) ?? null;
    },
    staleTime: 300_000,
    retry: false,
  });
  const image = uri && !failed.includes(uri) ? uri : cover ? cdnImage(cover, { width: LIKED_POST_PT * 2 }) : undefined;
  return (
    <View pointerEvents="none" style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
      {audio ? <SongRecord size={34} label={avatar} /> : live ? (
        <>
          {!!avatar && <SmartImage source={{ uri: avatar }} style={{ position: 'absolute', width: LIKED_POST_PT, height: LIKED_POST_PT }} contentFit="cover" transition={0} />}
          <View style={[StyleSheet.absoluteFillObject, { backgroundColor: 'hsla(0, 0%, 0%, 0.6)' }]} />
          <View><Icon name="Radio" size={19} color="hsla(0, 0%, 100%, 1)" /></View>
        </>
      ) : <Icon name="FileText" size={19} color="hsla(240, 5%, 84%, 1)" />}
      {image && !failed.includes(image) && <SmartImage source={{ uri: image }} style={{ position: 'absolute', width: LIKED_POST_PT, height: LIKED_POST_PT }}
        contentFit="cover" recyclingKey={image} transition={0} onError={() => setFailed(prev => [...prev, image])} />}
    </View>
  );
}

/** Height of the post picture on a repost row. */
const BIG_PICTURE_PT = 132;

// Motion for the per-row actions: the unread dot fades out, a cleared row
// slides and collapses.
const DOT_EXIT_DURATION = 220;
const CLEAR_DURATION = 260;
const ACTION_EASING = Easing.bezier(0.4, 0, 0.2, 1);

const CLEAR_HIT_SLOP = { top: 4, bottom: 10, left: 10, right: 10 };

/**
 * What the reader's notification filters held back. Reached only from
 * Settings → Notifications → Filter notifications from, so readers who never
 * use filters never see it on this screen. Rows draw exactly like the main
 * list's.
 */
function FilteredNotificationsSection({
  renderRow,
}: {
  renderRow: (info: { item: NotificationItem; index: number }) => React.ReactElement;
}) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);
  const [items, setItems] = useState<NotificationItem[] | null>(null);

  useEffect(() => {
    if (!open || items) return;
    let live = true;
    getNotifications({ unreadOnly: false, filtered: true, page: 1, limit: 30 })
      .then((res: any) => {
        if (live) setItems(res?.data?.result || res?.result || []);
      })
      .catch(() => {
        if (live) setItems([]);
      });
    return () => {
      live = false;
    };
  }, [open, items]);

  return (
    <View className="mt-2 border-t border-white/5" testID="filtered-notifications">
      <TouchableOpacity
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        className="flex-row items-center justify-between px-4 py-4"
      >
        <View className="flex-row items-center">
          <Icon name="Funnel" size={16} color="#8B8D90" />
          <Text className="ml-2 text-theme-neutrals-400 text-sm">{t("notificationFilters.filteredTitle")}</Text>
        </View>
        <CollapsibleChevron open={open} size={16} color="#8B8D90" />
      </TouchableOpacity>
      <Collapsible open={open}>
        {items === null ? (
          <PageContentSkeleton section round count={3} style={{ paddingVertical: 12 }} />
        ) : items.length === 0 ? (
          <Text className="px-4 pb-4 text-theme-neutrals-500 text-sm">{t("notificationFilters.filteredEmpty")}</Text>
        ) : (
          items.map((item) => <View key={item._id}>{renderRow({ item, index: -1 })}</View>)
        )}
      </Collapsible>
    </View>
  );
}

interface NotificationRowProps {
  item: NotificationItem;
  onPress: (item: NotificationItem) => void;
  onMarkRead: (item: NotificationItem) => void;
  onClear: (item: NotificationItem) => void;
  onSelect?: (id: string) => void;
  selecting?: boolean;
  selected?: boolean;
  selectionDisabled?: boolean;
  onOpenProfile: (
    actorAddress?: string,
    actorUsername?: string,
    actor?: NotificationItem['actor'],
  ) => void;
  onAcceptFollowRequest: (item: NotificationItem) => void;
  onRejectFollowRequest: (item: NotificationItem) => void;
  /** Day heading drawn above this row when it starts a new group. */
  groupLabel?: string | null;
  /** The list's first row: its heading sits close under the pill. */
  groupFirst?: boolean;
  /** This row put aside: kept for later, or with a reminder. */
  keep?: KeptNotification;
  keepActions?: NotificationKeepActions;
  /** Drawn in For later, with Done and Remind me. Clearing it there is Done. */
  inForLater?: boolean;
}

/** A row that stands for more than one person (likes, comments, follows...). */
const isGrouped = (item: NotificationItem) => (item.aggregatedCount ?? 1) > 1;

/** A follow row that stands for more than one new follower. */
const isGroupedFollow = (item: NotificationItem) =>
  (item.type as string) === NotificationType.FOLLOWING && isGrouped(item);

/** One finger, one list: what the last touch on a row did. */
const rowTap = createSteadyTap();

const NotificationRow: React.FC<NotificationRowProps> = React.memo(({
  item,
  onPress: openRow,
  onMarkRead,
  onClear,
  onSelect,
  selecting = false,
  selected = false,
  selectionDisabled = false,
  onOpenProfile: openRowProfile,
  onAcceptFollowRequest,
  onRejectFollowRequest,
  groupLabel,
  groupFirst,
  keep,
  keepActions,
  inForLater = false,
}) => {
  // Sliding across a row, or stopping the list with a finger, opens nothing.
  const onPress: typeof openRow = (row) => { if (rowTap.isSteady()) openRow(row); };
  const onOpenProfile: typeof openRowProfile = (...who) => { if (rowTap.isSteady()) openRowProfile(...who); };
  const { t, i18n } = useTranslation();
  const { isMinimal, skin, accent, colors } = useAppTheme();
  // Unread dot and primary pill: the theme's own colour on the canvas skins,
  // the page ink (white on System, black on System Light) everywhere else.
  const accentFill = skin ? notificationAccentFill(accent) : undefined;
  const accentInk = '#09090B';
  // Written in dark-theme colours; System Light's tone pass turns them to ink.
  const dotColor = accentFill ?? '#F4F4F5';
  const badgeInk = '#F4F4F5';
  const icon = getMonoIconConfig(item.type);
  // The sentence can say only “reacted”. Keep the precise reaction in text
  // even when the icon set has no equivalent and we use the normal like icon.
  const reaction = item.type === 'like' && item.reaction && item.reaction !== 'like'
    ? reactionMeta(item.reaction)
    : undefined;
  const iconName = reaction?.key === 'love' ? 'Heart'
    : reaction?.key === 'hot' ? 'Flame'
    : reaction?.key === 'dislike' ? 'ThumbsDown'
    : icon.name;
  const avatarUrl = useSocialAvatar(item.actorAddress || item.actor?.address, getAvatarUrl(item.actorAvatar));
  const hasAvatar = !!avatarUrl && avatarUrl !== "default-avatar" &&
    item.type !== NotificationType.VIDEO_MILESTONE &&
    item.type !== NotificationType.VIDEO_REMOVAL &&
    item.type !== NotificationType.SYSTEM &&
    item.type !== NotificationType.ACCOUNT_WARNING;
  const sentence = localizedNotificationContent(item, t, i18n.language) ?? item.content;
  const paidInTokens = !item.currency || item.currency.toUpperCase() === 'DHB';
  // Translate shows the row and its comment or request in the reader's
  // language until Show original.
  const [threadSettingsId, setThreadSettingsId] = useState<string>();
  const threadPostId = item.tokenId ?? item.comment?.tokenId;
  const threadCommentId = item.parentCommentId ?? item.commentId ?? item.comment?.id;
  const isThreadReply = item.type === NotificationType.COMMENT_REPLY ||
    item.type === NotificationType.CREATOR_COMMENT_REPLY ||
    (item.type === NotificationType.COMMENT && item.parentCommentId != null);
  const threadTarget = isThreadReply && threadPostId != null && threadCommentId != null
    ? { tokenId: threadPostId, commentId: threadCommentId }
    : null;
  const [muteSheet, setMuteSheet] = useState<'options' | 'times' | null>(null);
  const currentUser = useUser();
  const viewer = (currentUser?.walletAddress || currentUser?.address || '').toLowerCase();
  const ownAvatar = currentUser?.avatarImageUrl ? getAvatarUrl(currentUser.avatarImageUrl) : undefined;
  const showMuteMenu = !!keepActions || !!threadTarget ||
    canOpenNotificationMute(item.type, item.actorAddress, viewer);
  const [translateOffer, setTranslateOffer] = useState(false);
  const [translateOn, setTranslateOn] = useState(false);
  useEffect(() => {
    setTranslateOffer(false);
    setTranslateOn(false);
  }, [item._id]);
  const sentenceShown = useOnDemandTranslate(sentence, translateOn);
  const toggleTranslate = useCallback(async () => {
    if (translateOn) {
      setTranslateOn(false);
      return;
    }
    if (!(await ensureAiConsent())) return;
    setTranslateOn(true);
  }, [translateOn]);
  const actorName = item.actor?.displayName || item.actor?.username || item.actorUsername;
  const actorBadge = item.actor && !item.actor.hideBadgeAndBalance && !(item.aggregatedCount && item.aggregatedCount > 1)
    ? getBadgeUrlFor(item.actor)
    : undefined;
  const actorNameAt = actorName ? sentence.indexOf(actorName) : -1;
  const showActorBadge = !!actorBadge && actorNameAt >= 0 &&
    !/\w/.test(sentence.charAt(actorNameAt - 1)) &&
    !/\w/.test(sentence.charAt(actorNameAt + (actorName?.length || 0)));

  const clickable = isNotificationClickable(item);
  const bigPicture = item.type === NotificationType.REPOST;
  const thumbnailWidth = bigPicture ? BIG_PICTURE_PT * 2 : THUMB_PT;
  const directThumbnail = resolveNotificationThumbnail(item, thumbnailWidth);
  const likedPosts = item.type === NotificationType.LIKE && Array.isArray(item.metadata?.likedPosts)
    ? item.metadata!.likedPosts!
    : [];
  const likedPostTotal = Math.max(item.aggregatedCount ?? likedPosts.length, likedPosts.length);
  const morePosts = Math.max(0, likedPostTotal - LIKED_POSTS_SHOWN);
  const postId = item.tokenId ?? item.comment?.tokenId;
  const isPostEngagement = item.type === NotificationType.LIKE ||
    item.type === NotificationType.COMMENT || item.type === NotificationType.COMMENT_REPLY ||
    item.type === NotificationType.COMMENT_LIKE;
  // Image-post notifications can omit tokenThumbnail. Use the normal signed-in
  // post endpoint and share the result across rows for this account and post.
  const { data: postThumbnail } = useQuery({
    queryKey: ['notification-post-thumbnail', viewer, postId],
    enabled: !!viewer && postId != null && !directThumbnail && isPostEngagement &&
      item.postType === 'feed-images',
    queryFn: async () => {
      if (postId == null) return null;
      const { result } = await getNFT(postId);
      const locked = result.is_locked || result.streamInfo?.isLockContent;
      if (locked && !result.isUnlocked && !result.isOwner) return null;
      return resolveReplyPostThumbnail(nftToReplyPost(result, postId), postId) ?? null;
    },
    staleTime: 5 * 60_000,
    retry: false,
  });
  const thumbnail = directThumbnail || (isPostEngagement && postThumbnail
    ? cdnImage(postThumbnail, { width: thumbnailWidth })
    : undefined);
  const [failedThumbnail, setFailedThumbnail] = useState<string>();
  const thumbFailed = failedThumbnail === thumbnail;

  // Follow back, right on the row. A follow row that names one person.
  const followActor = (item.actor?.address || item.actorAddress || '').toLowerCase();
  const [followState, setFollowState] = useState<'idle' | 'busy' | 'following' | 'requested'>('idle');
  const followsActor = followState === 'following' || (followState === 'idle' && !!item.actor?.isFollowing);
  const showFollowBack = (item.type as string) === NotificationType.FOLLOWING &&
    !isGrouped(item) && !!followActor && !!viewer && followActor !== viewer &&
    !(item.actor as { isFollowRequestPending?: boolean } | undefined)?.isFollowRequestPending;
  const boundRow = useRef(item._id);
  useLayoutEffect(() => {
    boundRow.current = item._id;
    setFollowState('idle');
    setMuteSheet(null);
    setThreadSettingsId(undefined);
  }, [item._id]);
  const handleFollowBack = useCallback(async () => {
    if (followState === 'busy' || followsActor || followState === 'requested') return;
    if (!item.read) onMarkRead(item);
    setFollowState('busy');
    try {
      const res = await followUser(viewer, followActor);
      if (boundRow.current !== item._id) return;
      setFollowState(res.status === 'pending' ? 'requested' : 'following');
    } catch (error) {
      if (boundRow.current === item._id) setFollowState('idle');
      reportActionError(error, t('follow.followBackAllFailed'));
    }
  }, [followState, followsActor, item, onMarkRead, viewer, followActor, t]);
  // A live row is a door: Watch goes straight in.
  const showWatch = item.type === NotificationType.LIVESTREAM_START && item.tokenId != null;
  const [marking, setMarking] = useState(false);

  // A decision someone can disagree with, as opposed to something that merely
  // happened. The two types notifyModerationAction sends.
  const isModerationDecision =
    (item.type as string) === NotificationType.VIDEO_REMOVAL ||
    (item.type as string) === NotificationType.ACCOUNT_WARNING;
  const [appealOpen, setAppealOpen] = useState(false);
  const [appealRef, setAppealRef] = useState<string | null>(null);

  // Clear: the row slides out and collapses, then the parent drops it. maxHeight
  // rather than height so the resting style needs no measurement — 9999 does not
  // constrain a row, and the measured value is only used once the collapse runs.
  const clearing = useSharedValue(0);
  const collapse = useSharedValue(0);
  const measuredHeight = useSharedValue(0);
  // The collapse shrinks the view it is measured from, so the last natural
  // height has to be frozen before the animation starts or each layout pass
  // feeds a smaller height back in and the row snaps shut.
  const clearingRef = useRef(false);

  const finishClear = useCallback(() => onClear(item), [onClear, item]);
  const finishMarkRead = useCallback(() => onMarkRead(item), [onMarkRead, item]);

  const rowStyle = useAnimatedStyle(() => {
    const collapsing = clearing.value === 1;
    return {
      opacity: collapsing ? 1 - collapse.value : 1,
      transform: [{ translateX: collapsing ? collapse.value * 56 : 0 }],
      // 9999 at rest constrains nothing; the measured value only takes over
      // once the collapse runs.
      maxHeight: collapsing ? measuredHeight.value * (1 - collapse.value) : 9999,
    };
  });

  const clearIconStyle = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${collapse.value * 90}deg` },
      { scale: 1 - collapse.value * 0.25 },
    ],
  }));

  const handleClear = useCallback(() => {
    if (clearingRef.current) return;
    clearingRef.current = true;
    clearing.value = 1;
    collapse.value = withTiming(
      1,
      { duration: CLEAR_DURATION, easing: ACTION_EASING },
      (finished) => {
        if (finished) runOnJS(finishClear)();
      },
    );
  }, [clearing, collapse, finishClear]);

  // Mark as read: the unread dot shrinks away, then the row takes its read
  // styling.
  const markOpacity = useSharedValue(1);
  const markScale = useSharedValue(1);

  const markButtonStyle = useAnimatedStyle(() => ({
    opacity: markOpacity.value,
    transform: [{ scale: markScale.value }],
  }));

  // The list reuses a row for another notification as it scrolls, so a row
  // that was mid-clear, marked or showing a failed thumbnail starts fresh.
  useLayoutEffect(() => {
    clearingRef.current = false;
    clearing.value = 0;
    collapse.value = 0;
    markOpacity.value = 1;
    markScale.value = 1;
    setFailedThumbnail(undefined);
    setMarking(false);
    setAppealOpen(false);
    setAppealRef(null);
  }, [item._id, clearing, collapse, markOpacity, markScale]);

  const handleMarkRead = useCallback(() => {
    if (marking) return;
    setMarking(true);
    markScale.value = withTiming(0.3, { duration: DOT_EXIT_DURATION, easing: ACTION_EASING });
    markOpacity.value = withTiming(0, { duration: DOT_EXIT_DURATION, easing: ACTION_EASING }, (finished) => {
      if (finished) runOnJS(finishMarkRead)();
    });
  }, [marking, markOpacity, markScale, finishMarkRead]);

  // Swipe an unread row right to left to mark it read (Requests d18c42bf):
  // the dot alone was a small target and a near miss opened the row.
  const swipeActions = useMemo<SwipeAction[]>(() => item.read || selecting ? [] : [{
    key: 'read',
    label: t('notifications.markAsRead'),
    icon: 'CheckCheck',
    color: 'hsla(240, 4%, 34%, 1)',
    instant: true,
    onPress: handleMarkRead,
  }], [item.read, selecting, t, handleMarkRead]);

  // A reply box is open in this row. The row takes no touches of its own then:
  // it caught the press on Send and selected itself (Requests bf813309).
  const [replying, setReplying] = useState(false);

  return (
    <>
    {!!groupLabel && (
      <Text
        className="text-theme-neutrals-500"
        style={{ paddingHorizontal: 18, paddingTop: groupFirst ? 6 : 16, paddingBottom: 4, fontSize: 12, fontWeight: '600' }}
      >
        {groupLabel}
      </Text>
    )}
    <Animated.View
      {...rowTap.touches}
      style={[{ overflow: 'hidden' }, rowStyle]}
      onLayout={(e) => {
        if (!clearingRef.current) measuredHeight.value = e.nativeEvent.layout.height;
      }}
    >
      <SwipeableRow actions={swipeActions} backgroundClassName="bg-transparent">
      <TouchableOpacity
        onPress={selecting ? () => onSelect?.(item._id) : clickable ? () => onPress(item) : undefined}
        onLongPress={() => {
          // Keep the long-press handler attached until release so Pressability
          // does not send a tap that immediately deselects the first row.
          if (selecting || replying) return;
          if (showMuteMenu) {
            haptic.press();
            setMuteSheet('options');
          } else if (onSelect) onSelect(item._id);
          else setTranslateOffer(true);
        }}
        delayLongPress={450}
        activeOpacity={selecting || clickable ? 0.7 : 1}
        disabled={selecting ? selectionDisabled : replying}
        accessible={selecting || !replying}
        accessibilityRole={selecting ? "checkbox" : undefined}
        accessibilityLabel={selecting ? (reaction ? `${sentence} · ${reaction.label}` : sentence) : undefined}
        accessibilityState={selecting ? { checked: selected, disabled: selectionDisabled } : undefined}
        className={selected ? "rounded-2xl bg-theme-neutrals-800" : undefined}
      >
        <View
          pointerEvents={selecting ? "none" : "auto"}
          accessibilityElementsHidden={selecting}
          importantForAccessibility={selecting ? "no-hide-descendants" : "auto"}
          style={{
          flexDirection: 'row',
          alignItems: 'flex-start',
          paddingVertical: 12,
          paddingLeft: 18,
          paddingRight: selecting ? 44 : 12,
        }}>
        {!item.read && (
          <TouchableOpacity
            onPress={handleMarkRead}
            accessibilityRole="button"
            accessibilityLabel={t('notifications.markAsRead')}
            // The whole strip left of the avatar, avatar height, takes the tap:
            // a near miss used to open the row instead.
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 0 }}
            style={{ position: 'absolute', left: 0, top: 8, width: 18, height: 54, zIndex: 2, alignItems: 'center', justifyContent: 'center' }}
          >
            <Animated.View style={[{ width: 8, height: 8, borderRadius: 4, backgroundColor: dotColor }, markButtonStyle]} />
          </TouchableOpacity>
        )}
        {/* Avatar or Icon — tap opens the person shown, also on a grouped
            row ("X and 4 others liked"): it used to open the post or the
            followers list there, so the face never led to its profile
            (Requests 012cbf20). The row itself still opens the group. */}
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={item.actorUsername}
          activeOpacity={0.7}
          disabled={!item.actorUsername && !item.actorAddress}
          onPress={() => onOpenProfile(item.actorAddress, item.actorUsername, item.actor)}
          style={{ position: 'relative' }}
        >
          {hasAvatar ? (
            <Avatar key={avatarUrl} uri={avatarUrl || undefined} size={46} name={item.actorUsername} />
          ) : (
            <View
              style={{
                width: 46,
                height: 46,
                borderRadius: 8,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: `${icon.color}20`,
              }}
            >
              <Icon name={iconName as any} size={22} color={icon.color} />
            </View>
          )}
          {/* Type badge overlay for avatar */}
          {hasAvatar && (
            <View
              style={{
                position: 'absolute',
                bottom: -3,
                right: -3,
                width: 20,
                height: 20,
                borderRadius: 10,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 2,
                borderColor: colors.background,
              }}
              className="bg-theme-neutrals-800"
            >
              <Icon name={iconName as any} size={10} color={badgeInk} />
            </View>
          )}
        </TouchableOpacity>

        {/* Content */}
        <View style={{ flex: 1, marginLeft: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start' }}>
          <Text
            className={!item.read ? 'text-theme-neutrals-100' : 'text-theme-neutrals-300'}
            style={{ flex: 1, fontSize: 14.5, lineHeight: 20 }}
            numberOfLines={3}
          >
            {translateOn && sentenceShown.text !== sentence ? sentenceShown.text : showActorBadge ? <>{sentence.slice(0, actorNameAt)}{actorName}<NameBadge address={item.actor?.address} badge={actorBadge} size={14.5} inline />{sentence.slice(actorNameAt + actorName!.length)}</> : sentence}
            {reaction && ` · ${reaction.label}`}
            <Text className="text-theme-neutrals-500" style={{ fontSize: 13 }}>
              {' · '}{formatShortAgo(item.updatedAt || item.createdAt)}
            </Text>
          </Text>
          {!selecting && showMuteMenu && (
            <TouchableOpacity
              onPress={() => setMuteSheet('options')}
              accessibilityRole="button"
              accessibilityLabel={t("notifications.moreOptions", "Notification options")}
              testID="notification-mute-menu"
              hitSlop={10}
              activeOpacity={0.6}
              style={{ marginLeft: 6, paddingTop: 2 }}
            >
              <Icon name="Ellipsis" size={18} color="#8B8D90" />
            </TouchableOpacity>
          )}
          </View>

          <ReminderNote keep={keep} />

          {(translateOffer || translateOn) && (
            <TouchableOpacity
              onPress={() => void toggleTranslate()}
              accessibilityRole="button"
              testID="notification-translate"
              activeOpacity={0.7}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 6,
                marginTop: 6,
                alignSelf: 'flex-start',
                paddingHorizontal: 10,
                paddingVertical: 5,
                borderRadius: 8,
                borderWidth: 1,
                borderColor: 'rgba(255,255,255,0.16)',
              }}
            >
              {sentenceShown.loading
                ? <ActivityIndicator size="small" color="#A1A1AA" />
                : <Icon name="Languages" size={14} color="#A1A1AA" />}
              <Text style={{ color: '#D4D4D8', fontSize: 13, fontWeight: '600' }}>
                {translateOn ? t('common.showOriginal') : t('common.translate')}
              </Text>
            </TouchableOpacity>
          )}


          {/* The comment itself, whole, with Reply / Like / Tip right here. */}
          {notificationHasComment(item) && (
            <NotificationCommentCard
              item={item}
              onOpen={onPress}
              onEngaged={item.read ? undefined : onMarkRead}
              onReplying={setReplying}
              translate={translateOn}
            />
          )}

          {/* A Requests-board row: the comment or the new request itself,
              with Reply / Like or Upvote. */}
          {notificationHasRequestCard(item) && (
            <NotificationRequestCard
              item={item}
              onOpen={onPress}
              onEngaged={item.read ? undefined : onMarkRead}
              onReplying={setReplying}
              translate={translateOn}
            />
          )}

          {/* One person's likes over a day, grouped: the posts they liked,
              each opening that post. */}
          {likedPosts.length > 1 && (
            <View style={{ flexDirection: 'row', gap: 6, marginTop: 8 }}>
              {likedPosts.slice(0, LIKED_POSTS_SHOWN).map((post) => {
                const uri = resolveNotificationThumbnail(
                  { ...item, tokenId: post.tokenId, tokenThumbnail: post.thumbnail, postType: post.postType as NotificationItem['postType'] },
                  LIKED_POST_PT,
                );
                return (
                  <TouchableOpacity
                    key={post.tokenId}
                    activeOpacity={0.85}
                    accessibilityRole="button"
                    accessibilityLabel={post.title}
                    onPress={() => onPress({ ...item, tokenId: post.tokenId, postType: post.postType as NotificationItem['postType'], metadata: { ...item.metadata, likedPosts: undefined } })}
                    style={{ width: LIKED_POST_PT, height: LIKED_POST_PT, borderRadius: 8, overflow: 'hidden', backgroundColor: 'hsla(240, 6%, 10%, 1)' }}
                  >
                    <LikedThumbnail viewer={viewer} tokenId={post.tokenId} uri={uri} avatar={ownAvatar} kind={post.quotedType ?? post.postType ?? ''} quoted={!!post.quotedType} />
                  </TouchableOpacity>
                );
              })}
              {!!morePosts && (
                <View style={{ height: LIKED_POST_PT, minWidth: LIKED_POST_PT, paddingHorizontal: 6, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: 'hsla(240, 4%, 16%, 1)' }}>
                  <Text style={{ color: 'hsla(240, 5%, 84%, 1)', fontSize: 13, fontWeight: '600' }}>{`+${formatCount(morePosts)}`}</Text>
                </View>
              )}
            </View>
          )}

          {bigPicture && !!thumbnail && !thumbFailed && (
            <TouchableOpacity activeOpacity={0.85} onPress={() => onPress(item)} style={{ marginTop: 8, alignSelf: 'flex-start' }}>
              <SmartImage
                source={{ uri: thumbnail }}
                style={{ width: BIG_PICTURE_PT * 1.5, height: BIG_PICTURE_PT, borderRadius: 12, backgroundColor: '#18181B' }}
                contentFit="cover"
                recyclingKey={thumbnail}
                transition={0}
                onError={() => setFailedThumbnail(thumbnail)}
              />
              {(item.postType === 'video' || item.postType === 'short') && (
                <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
                  <View style={{ backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 14, padding: 6 }}>
                    <Icon name="Play" size={14} color="white" fill="white" />
                  </View>
                </View>
              )}
            </TouchableOpacity>
          )}

          {(showFollowBack || showWatch) && (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10, gap: 8 }}>
              {showFollowBack && (followsActor || followState === 'requested' ? (
                <View
                  className="border-theme-neutrals-600"
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 30, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1 }}
                >
                  <Icon name="Check" size={13} color="#F4F4F5" />
                  <Text className="text-theme-neutrals-100" style={{ fontSize: 13, fontWeight: '600' }}>
                    {followState === 'requested' ? t('follow.requested', { defaultValue: 'Requested' }) : t('follow.following')}
                  </Text>
                </View>
              ) : (
                <TouchableOpacity accessibilityRole="button"
                  onPress={handleFollowBack}
                  disabled={followState === 'busy'}
                  activeOpacity={0.85}
                  hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                  className={accentFill ? undefined : 'bg-theme-accent'}
                  style={[{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 30, paddingHorizontal: 14, borderRadius: 10 }, accentFill ? { backgroundColor: accentFill } : null]}
                >
                  {followState === 'busy'
                    ? <ActivityIndicator size="small" color={accentInk} />
                    : <Icon name="UserPlus" size={13} color={accentInk} />}
                  <Text style={{ fontSize: 13, fontWeight: '600', color: accentInk }}>
                    {t('follow.followBack')}
                  </Text>
                </TouchableOpacity>
              ))}
              {showWatch && (
                <TouchableOpacity accessibilityRole="button"
                  onPress={() => { if (!item.read) onMarkRead(item); onPress(item); }}
                  activeOpacity={0.85}
                  hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                  className={accentFill ? undefined : 'bg-theme-accent'}
                  style={[{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 30, paddingHorizontal: 14, borderRadius: 10 }, accentFill ? { backgroundColor: accentFill } : null]}
                >
                  <Icon name="Radio" size={13} color={accentInk} />
                  <Text style={{ fontSize: 13, fontWeight: '600', color: accentInk }}>
                    {t('cinema.watchNow')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* Aggregation indicator */}
          {item.aggregatedCount && item.aggregatedCount > 1 && item.latestActorNames && (item.type as string) !== 'community_chat' && likedPosts.length === 0 && (
            <Text className="text-theme-neutrals-500" style={{ fontSize: 13, marginTop: 2 }}>
              {/* Handles, so the names read as people (Requests debc4c69). */}
              {item.latestActorNames.slice(0, 3).map((n) => (n.startsWith('@') || n.includes(' ') ? n : `@${n}`)).join(', ')}
              {item.aggregatedCount > 3 &&
                ` ${t('notifications.andNOthers', { count: item.aggregatedCount - 3 })}`}
            </Text>
          )}


          {/* Tip/Bounty amount badge. This and the bounty badge below are left
              out of the App Store build, which offers no tips, bounties or PPV
              (config/storefront); the row itself stays. */}
          {DIGITAL_PURCHASES_ENABLED && (item.type === NotificationType.TIP ||
            item.type === NotificationType.BOUNTY_CLAIMED ||
            item.type === NotificationType.PPV_PURCHASE) && item.amount && (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
              {/* The coin stands beside the words: inside them Android drops it a line. */}
              <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255,255,255,0.2)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 }, isMinimal && MINIMAL_OUTLINE]}>
                <Text style={{ color: '#F4F4F5', fontSize: 12, fontWeight: '600' }}>
                  {`+ ${groupedAmount(item.amount)}${paidInTokens ? '' : ` ${item.currency}`}`}
                </Text>
                {paidInTokens && <DhbCoin size={14} />}
              </View>
            </View>
          )}

          {/* Bounty available badge */}
          {DIGITAL_PURCHASES_ENABLED && item.type === NotificationType.BOUNTY_AVAILABLE && (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
              <View style={[{ backgroundColor: 'rgba(255,255,255, 0.2)', paddingHorizontal: 8, paddingVertical: 4, borderRadius: 12 }, isMinimal && MINIMAL_OUTLINE]}>
                <Text style={{ color: '#D4D4D8', fontSize: 12, fontWeight: '600' }}>
                  {t('notifications.claimBounty')}
                </Text>
              </View>
            </View>
          )}

          {/* A moderation decision is the one notification a reader may
              actually disagree with. It used to end by asking them to email
              support; this files an appeal against the decision itself. */}
          {isModerationDecision && (
            <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 10, gap: 8 }}>
              {appealRef ? (
                <View style={[{ backgroundColor: 'rgba(255,255,255,0.08)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 8 }, isMinimal && MINIMAL_OUTLINE]}>
                  <Text style={{ color: '#a1a1aa', fontSize: 12, fontWeight: '500' }}>
                    {t('moderation.appealSentRef', { defaultValue: 'Appeal sent · {{ref}}', ref: appealRef })}
                  </Text>
                </View>
              ) : (
                <TouchableOpacity
                  onPress={() => setAppealOpen(true)}
                  activeOpacity={0.85}
                  className="border-theme-neutrals-600"
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 6, height: 30, paddingHorizontal: 14, borderRadius: 10, borderWidth: 1 }}
                >
                  <Icon name="Scale" size={13} color="#fff" />
                  <Text style={{ color: '#fff', fontSize: 13, fontWeight: '600' }}>
                    {t('moderation.appeal', 'Appeal')}
                  </Text>
                </TouchableOpacity>
              )}
            </View>
          )}

          {/* A private community join request: answer it right here, as a follow request. */}
          {(item as CustomNotificationItem).customJoinRequest && !!viewer && (
            <CommunityRequestActions onAccepted={finishClear} item={item as CustomNotificationItem} viewer={viewer} accentFill={accentFill} accentInk={accentInk} />
          )}

          {/* Follow request accept/reject buttons */}
          {(item.type as string) === NotificationType.FOLLOW_REQUEST && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginTop: 10, gap: 8 }}>
              <TouchableOpacity accessibilityRole="button"
                onPress={() => onAcceptFollowRequest(item)}
                activeOpacity={0.85}
                // 30pt actions; the slop brings them to a full target
                // without touching each other across the 8pt gap.
                hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                className={accentFill ? undefined : 'bg-theme-accent'}
                style={[{ height: 30, flexDirection: 'row', alignItems: 'center', gap: 4, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10 }, accentFill ? { backgroundColor: accentFill } : null]}
              >
                <Icon name="Check" size={13} color={accentInk} />
                <Text style={{ fontSize: 13, fontWeight: '600', color: accentInk }}>
                  {t('settings.accept')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button"
                onPress={() => onRejectFollowRequest(item)}
                activeOpacity={0.85}
                hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                className="border-theme-neutrals-600"
                style={{ height: 30, flexDirection: 'row', alignItems: 'center', gap: 4, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10, borderWidth: 1 }}
              >
                <Icon name="X" size={13} color="#F4F4F5" />
                <Text className="text-theme-neutrals-100" style={{ fontSize: 13, fontWeight: '600' }}>
                  {t('settings.decline')}
                </Text>
              </TouchableOpacity>
            </View>
          )}

          {inForLater && (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginTop: 10, gap: 8 }}>
              <TouchableOpacity accessibilityRole="button"
                onPress={handleClear}
                activeOpacity={0.85}
                hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                testID="notification-keep-done"
                className={accentFill ? undefined : 'bg-theme-accent'}
                style={[{ height: 30, flexDirection: 'row', alignItems: 'center', gap: 4, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10 }, accentFill ? { backgroundColor: accentFill } : null]}
              >
                <Icon name="Check" size={13} color={accentInk} />
                <Text style={{ fontSize: 13, fontWeight: '600', color: accentInk }}>
                  {t('notifications.keepDone', 'Done')}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity accessibilityRole="button"
                onPress={() => setMuteSheet('times')}
                activeOpacity={0.85}
                hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                testID="notification-keep-remind"
                className="border-theme-neutrals-600"
                style={{ height: 30, flexDirection: 'row', alignItems: 'center', gap: 4, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10, borderWidth: 1 }}
              >
                <Icon name="Clock" size={13} color="#F4F4F5" />
                <Text className="text-theme-neutrals-100" style={{ fontSize: 13, fontWeight: '600' }}>
                  {keep?.remindAt ? t('notifications.changeReminder', 'Change reminder') : t('notifications.remindMe', 'Remind me')}
                </Text>
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Thumbnail for content notifications. A source that 404s hides the
            whole tile — a play badge over nothing is what this looked like. */}
        {!!thumbnail && !thumbFailed && !bigPicture && (
          <View style={{ marginLeft: 12 }}>
            <SmartImage
              source={{ uri: thumbnail }}
              style={{ width: THUMB_PT, height: THUMB_PT, borderRadius: 10 }}
              autoplay={false}
              contentFit="cover"
              recyclingKey={thumbnail}
              transition={0}
              onError={() => setFailedThumbnail(thumbnail)}
            />
            {(item.postType === 'video' || item.postType === 'short') && (
              <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, alignItems: 'center', justifyContent: 'center' }}>
                <View style={{ backgroundColor: 'rgba(0,0,0,0.5)', borderRadius: 12, padding: 4 }}>
                  <Icon name="Play" size={12} color="white" fill="white" />
                </View>
              </View>
            )}
          </View>
        )}

        {onSelect && !translateOffer && !translateOn && !selecting && (
          <TouchableOpacity
            onPress={() => {
              setTranslateOffer(true);
              void toggleTranslate();
            }}
            activeOpacity={0.7}
            hitSlop={{ ...CLEAR_HIT_SLOP, top: 10 }}
            accessibilityRole="button"
            accessibilityLabel={t('common.translate')}
            className="ml-1.5 h-[26px] w-[26px] items-center justify-center"
          >
            <Icon name="Languages" size={14} color={badgeInk} />
          </TouchableOpacity>
        )}
        {/* Clear this one away. Mark-as-read is the unread dot on the left. */}
        {!selecting && !inForLater && <TouchableOpacity
          onPress={handleClear}
          activeOpacity={0.7}
          hitSlop={{ ...CLEAR_HIT_SLOP, top: 10 }}
          accessibilityRole="button"
          accessibilityLabel={t('notifications.clearNotification')}
          style={{ marginLeft: 6, width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }}
        >
          <Animated.View style={clearIconStyle}>
            <View style={{ opacity: 0.45 }}><Icon name="X" size={14} color="#F4F4F5" /></View>
          </Animated.View>
        </TouchableOpacity>}
        </View>
        {selecting && (
          <View
            pointerEvents="none"
            className={`absolute right-3 top-4 h-5 w-5 items-center justify-center rounded-md border ${selected ? 'border-theme-neutrals-100 bg-theme-neutrals-100' : 'border-theme-neutrals-500'}`}
          >
            {selected && <Icon name="Check" size={14} color={colors.background} />}
          </View>
        )}
      </TouchableOpacity>
      </SwipeableRow>

      {muteSheet && (
        <NotificationMuteSheet
          visible
          initialView={muteSheet}
          keepTarget={{ row: item, keep, label: sentence }}
          keepActions={keepActions}
          onSelect={onSelect ? () => onSelect(item._id) : undefined}
          type={item.type}
          actorAddress={(item.aggregatedCount ?? 1) <= 1 ? item.actorAddress : null}
          actorName={item.actorUsername}
          onThread={threadTarget ? () => setThreadSettingsId(item._id) : undefined}
          onClose={() => setMuteSheet(null)}
        />
      )}
      {threadSettingsId === item._id && threadTarget && (
        <ReplyThreadSettings target={threadTarget} onClose={() => setThreadSettingsId(undefined)} />
      )}

      {isModerationDecision && (
        <AppealSheet
          visible={appealOpen}
          onClose={() => setAppealOpen(false)}
          notificationId={item._id}
          subject={item.tokenTitle ? `"${item.tokenTitle}"` : undefined}
          onFiled={setAppealRef}
        />
      )}
    </Animated.View>
    </>
  );
});

const log = createLogger("NotificationScreen");

/** Rows on the first page: 15 paints the first screen with half the work it used to. */
const PAGE_SIZE = 15;
/** What to ask for as the list's nth page, from 1: 15 rows, 15, 30, then 60 at a time. */
const askFor = (nth: number) => {
  const { page, limit } = growingPage(nth - 1, PAGE_SIZE);
  return { page: page + 1, limit };
};

type TabCacheEntry = { rows: NotificationItem[]; page: number; hasMore: boolean; cursor?: string };
/** A tab fetched this recently is shown as it is; older, it is shown and refreshed behind. */
const TAB_FRESH_MS = 2 * 60 * 1000;

type TabStore = {
  tabs: Map<NotificationTypeFilter, TabCacheEntry>;
  fetchedAt: Map<NotificationTypeFilter, number>;
};
// Per account and kept across opens, so a tab visited last time paints at
// once this time too. Lives only as long as the app process.
const TAB_STORES = new Map<string, TabStore>();
function tabStoreFor(wallet: string | null): TabStore {
  const key = (wallet ?? '').toLowerCase();
  let store = TAB_STORES.get(key);
  if (!store) {
    store = { tabs: new Map(), fetchedAt: new Map() };
    TAB_STORES.set(key, store);
  }
  return store;
}

// The last list painted for this account (libs/notifications-cache): kept in
// memory and on disk, so every open, the first one after an app start too,
// paints rows at once and refreshes them in the background. Only the
// unfiltered list is kept; the screen always opens on All.

const NotificationScreen = () => {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  const { isMinimal, skin: toolbarSkin, theme: themeName } = useAppTheme();
  const scroller = themeName === 'scroller';
  const openPage = useOpenPage();
  // Legacy and Immersive keep the title, the tools and the worded tabs in light
  // mode too: squeezed into one line of icons, nobody could tell the tabs apart.
  const wordedTabs = themeName === 'system' || themeName === 'immersive';
  const toolsBesideTitle = scroller || openPage || wordedTabs;
  const toolbarInk = scroller ? '#FFFFFF' : toolbarSkin?.tabIconActive ?? '#E4E4E7';
  const insets = useSafeAreaInsets();
  const { patchUser } = useAuthActions();
  const user = useUser();
  const { isSignedIn, needsUsername } = useAuthState();
  const allow = isSignedIn && !needsUsername;
  useGateToHome(allow);
  const navigation = useNavigation<any>();
  // Settings → Notifications opens this screen with `filtered` to show what
  // the reader's filters held back; a plain open never shows that section.
  const showFiltered = useRoute<any>().params?.filtered === true;
  const { on: onSocketEvent } = useWebSocketApi();
  const { showUserProfile } = useUserProfileSheet();
  
  const walletAddress = user?.walletAddress || user?.address || null;
  // Read from the fire-and-forget callbacks below, which are deliberately
  // dependency-free so they stay stable across every render of the list.
  const refreshKeepsRef = useRef<() => void>(() => {});
  const walletAddressRef = useRef<string | null>(walletAddress);
  walletAddressRef.current = walletAddress;

  const [cached] = useState(() => readNotificationSnapshot(walletAddress));
  const tabStore = tabStoreFor(walletAddress);
  const [cachedAll] = useState(() => tabStore.tabs.get('all'));
  // Supabase-side rows from the last refresh. A refresh paints the API page
  // with these as soon as it lands instead of waiting on Supabase as well.
  const customRowsRef = useRef<NotificationItem[]>(
    (cachedAll?.rows ?? cached?.notifications ?? []).filter((n) => isCustomNotificationId(n._id)),
  );
  const [notifications, setNotifications] = useState<NotificationItem[]>(() => cachedAll?.rows ?? cached?.notifications ?? []);
  const notificationsRef = useRef(notifications);
  notificationsRef.current = notifications;
  /**
   * Rows this device has cleared. The API has no delete endpoint, so a cleared
   * row is remembered here and filtered out — otherwise the next refetch would
   * hand every one of them straight back.
   */
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [selection, setSelection] = useState<Set<string> | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const deleting = useRef(false);
  const [quickSettingsOpen, setQuickSettingsOpen] = useState(false);
  // Mounted on first use: an always-mounted sheet was built on every open.
  const [quickSettingsMounted, setQuickSettingsMounted] = useState(false);
  const [clearConfirmation, setClearConfirmation] = useState<{ wallet: string; through: number } | null>(null);
  const clearConfirmationVisible = !!clearConfirmation && clearConfirmation.wallet === walletAddress;
  const clearConfirmationMounted = useOpenedOnce(clearConfirmationVisible);
  // "Catch me up" opens from the settings sheet, once that sheet has gone.
  const [catchUpOpen, setCatchUpOpen] = useState(false);
  const catchUpMounted = useOpenedOnce(catchUpOpen);
  const pendingCatchUp = useRef(false);
  const [clearingAll, setClearingAll] = useState(false);
  const [clearFailed, setClearFailed] = useState(false);
  const pendingConfirmation = useRef<{ wallet: string; through: number } | null>(null);
  const clearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearingRef = useRef(false);

  useEffect(() => () => {
    if (clearTimer.current) clearTimeout(clearTimer.current);
  }, []);
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(!cached && !cachedAll);
  // Set when a refresh fails with nothing on screen to fall back on. Until now
  // a failed fetch was a console.warn and an empty list that read as "No
  // notifications", which is a lie the person cannot act on.
  const [loadError, setLoadError] = useState<string | null>(null);
  const [selectedFilter, setSelectedFilter] = useState<NotificationTypeFilter>('all');
  // The search button turns the pill into a search box over the loaded rows.
  const [search, setSearch] = useState<string | null>(null);
  const searchQuery = search?.trim().toLowerCase() ?? '';
  // Unfiltered snapshot kept alongside the (now server-filtered) list purely so
  // the tab badges and the app badge keep seeing every type.
  const [countsSource, setCountsSource] = useState<NotificationItem[]>(() => cached?.countsSource ?? []);
  const pageRef = useRef(cachedAll?.page ?? pagesHolding((cached?.notifications.length ?? 0) - customRowsRef.current.length, PAGE_SIZE));
  const cursorRef = useRef<string | undefined>(cachedAll?.cursor);
  const [hasMore, setHasMore] = useState(cachedAll?.hasMore ?? true);
  const [loadingMore, setLoadingMore] = useState(false);

  // Every tab visited (or fetched ahead) this open keeps its rows, page and
  // whether more remain, so switching back paints at once. A tab is fetched
  // again only once its rows are older than TAB_FRESH_MS, and then quietly.
  const tabCacheRef = useRef(tabStore.tabs);
  tabCacheRef.current = tabStore.tabs;
  // When each tab's first page last landed. A tab drops out of it when a live
  // ping or the All list shows it has rows it lacks: still painted at once,
  // but due a quiet refresh.
  const tabFetchedAtRef = useRef(tabStore.fetchedAt);
  tabFetchedAtRef.current = tabStore.fetchedAt;
  // The tab the rows in `notifications` belong to. It trails selectedFilter by
  // one commit on a switch, which is what lets the old tab be saved first.
  const rowsFilterRef = useRef<NotificationTypeFilter>('all');
  const countsSourceRef = useRef(countsSource);
  countsSourceRef.current = countsSource;

  /** Mark rows read in every tab kept aside, not just the one on screen. */
  const markCachedRead = useCallback((ids: string[] | null) => {
    const only = ids ? new Set(ids) : null;
    for (const [key, entry] of tabCacheRef.current) {
      if (key === rowsFilterRef.current) continue;
      tabCacheRef.current.set(key, {
        ...entry,
        rows: entry.rows.map((n) => (!n.read && (!only || only.has(n._id)) ? { ...n, read: true } : n)),
      });
    }
  }, []);

  useEffect(() => {
    // The rows' own tab, not selectedFilter: on the commit that switches to
    // All the list still holds the tab being left.
    if (loading || rowsFilterRef.current !== "all") return;
    writeNotificationSnapshot(walletAddress, notifications, countsSource);
  }, [loading, selectedFilter, notifications, countsSource, walletAddress]);

  // Cleared rows are per account: two wallets on one phone must not inherit
  // each other's list.
  useEffect(() => {
    if (!walletAddress) {
      setDismissedIds(new Set());
      return;
    }
    let alive = true;
    getDismissedIds(walletAddress).then((ids) => {
      if (alive) setDismissedIds(new Set(ids));
    });
    return () => {
      alive = false;
    };
  }, [walletAddress]);

  // Enable LayoutAnimation on Android
  useEffect(() => {
    const isFabric = (global as any)?.nativeFabricUIManager != null;
    if (
      Platform.OS === "android" &&
      UIManager.setLayoutAnimationEnabledExperimental &&
      !isFabric
    ) {
      UIManager.setLayoutAnimationEnabledExperimental(true);
    }
  }, []);

  // Every post type goes to the post page, matching the push-tap handler. The
  // shorts viewer used to be seeded with a bare { tokenId } item, so the first
  // slide had no creator, no caption and zero counts.
  const navigateToFeed = useCallback((tokenId: number, commentId?: string, postType?: string) => {
    // Start the post read now, so the page joins it instead of asking once
    // its entrance has settled.
    warmRequest(postWarmKey(tokenId, commentId), () =>
      getNFT(tokenId, { ...(commentId ? { commentId } : {}), topTipped: [] }));
    navigation.navigate(ScreenNames.FeedDetail, { tokenId, commentId, postType, overDrawer: true });
  }, [navigation]);

  // iOS presents this drawer as a native modal, and anything opened from it
  // that is not itself a modal lands underneath: the profile overlay and every
  // pushed page (followers list, chat, community...) opened out of sight, so a
  // tap only marked the row read. On iOS the drawer closes first; posts keep
  // opening over it (overDrawer) so Back still returns to the list.
  const leftDrawerRef = useRef(false);
  const leaveDrawerOnIOS = useCallback(() => {
    if (Platform.OS !== 'ios' || leftDrawerRef.current || !navigation.canGoBack()) return;
    leftDrawerRef.current = true;
    endMenuTrip();
    navigation.goBack();
  }, [navigation]);
  // The drawer can come back without remounting this screen; without this
  // reset a second profile tap skipped the close and opened out of sight.
  useFocusEffect(useCallback(() => { leftDrawerRef.current = false; }, []));
  useFocusEffect(
    useCallback(() => {
      if (!walletAddress) return;
      let open = true;
      void dismissSeenNotifications(walletAddress, () => open);
      return () => { open = false; };
    }, [walletAddress])
  );
  const leaveTo = useCallback(((...args: unknown[]) => {
    leaveDrawerOnIOS();
    (navigation.navigate as (...a: unknown[]) => void)(...args);
  }) as typeof navigation.navigate, [navigation, leaveDrawerOnIOS]);

  const openUserProfile = useCallback((
    actorAddress?: string,
    actorUsername?: string,
    actor?: NotificationItem['actor'],
  ) => {
    const identifier = actorAddress || actorUsername;
    if (!identifier) return;
    if (actor) {
      seedUserProfileCache({
        ...actor,
        address: actor.address || actorAddress,
        username: actor.username || actorUsername,
        avatarImageUrl: queryClient.getQueryData<string | null>(
          socialAvatarKey(actor.address || actorAddress || "", walletAddressRef.current),
        ) || actor.avatarImageUrl || undefined,
      }, actorAddress, actorUsername);
    }
    leaveDrawerOnIOS();
    showUserProfile(identifier);
  }, [showUserProfile, leaveDrawerOnIOS, queryClient]);

  const navigateToLivestream = useCallback((tokenId?: number, streamId?: string) => {
    // A tokenId is the post, not the stream; the viewer looks the stream up.
    if (streamId) leaveTo(ScreenNames.LiveViewer, { streamId, ...(tokenId ? { tokenId } : {}) });
    else if (tokenId) leaveTo(ScreenNames.LiveViewer, { tokenId });
  }, [leaveTo]);

  const navigateToDM = useCallback((conversationId: string) => {
    leaveTo(ScreenNames.Chat, { conversationId });
  }, [leaveTo]);

  /**
   * Fire-and-forget mark as read
   */
  const pendingReads = useRef(new Set<Promise<unknown>>());
  const markAsReadAsync = useCallback((notificationId: string) => {
    // Supabase-side rows are not in the Riftn API, so a PATCH there would 404
    // and the row would come back unread on the next refresh. The `custom_`
    // prefix is the only thing distinguishing them — see libs/custom-notifications.
    const mark = isCustomNotificationId(notificationId)
      ? markCustomNotificationRead(notificationId, walletAddressRef.current)
      : markNotificationAsRead(notificationId);
    pendingReads.current.add(mark);
    mark.catch((e: unknown) => {
      log.error("markAsRead failed", e);
    }).finally(() => pendingReads.current.delete(mark));
  }, []);

  /**
   * Open a bounty from its job_number.
   *
   * WorkJobDetail is keyed on the row uuid, and the notification only carries
   * the human-facing number, so one lookup stands between the two. On failure
   * this falls back to the bounty list rather than leaving the tap inert.
   */
  const openBountyByNumber = useCallback(async (jobNumber: string | undefined) => {
    if (!jobNumber) return;
    try {
      const { data } = await supabase
        .from('work_jobs')
        .select('id')
        .eq('job_number', Number(jobNumber))
        .maybeSingle();
      const jobId = (data as { id?: string } | null)?.id;
      if (jobId) {
        leaveTo(ScreenNames.WorkJobDetail, { jobId });
        return;
      }
    } catch (e) {
      log.error("bounty lookup failed", e);
    }
    leaveTo(ScreenNames.Work);
  }, [leaveTo]);

  /**
   * Handle notification press - navigate immediately, mark read in background
   */
  const handleNotificationPress = useCallback((notification: NotificationItem) => {
    const { _id, type, postType, tokenId, actorAddress, actorUsername, commentId, metadata } = notification;
    
    // Check if clickable
    if (!isNotificationClickable(notification)) return;
    
    // Mark as read (fire and forget) - only if unread. The row and the badge
    // update once the page has slid in: re-rendering the list in the same
    // tick as the navigate made every tap stutter at the start of the slide.
    if (!notification.read) {
      InteractionManager.runAfterInteractions(() => {
        setNotifications((prev) =>
          prev.map((n) => (n._id === _id ? { ...n, read: true } : n))
        );
        // The app badge is derived from this snapshot by the effect below, so
        // marking the row read here is the whole update — no manual decrement to
        // race with it.
        setCountsSource((prev) =>
          prev.map((n) => (n._id === _id ? { ...n, read: true } : n))
        );
        markCachedRead([_id]);
      });
      markAsReadAsync(_id);
    }

    // Navigate based on notification type
    switch (type as string) {
      case NotificationType.FRACTION_OFFER: {
        const target = fractionOfferTarget(tokenId, notification);
        if (target) leaveTo(ScreenNames.PostInfo, target);
        break;
      }
      case 'game_turn':
        leaveTo(notification.metadata?.game === 'streamwich' ? ScreenNames.StreamWich : ScreenNames.SillyCoin);
        break;
      case 'trench_price_alert':
        leaveTo(ScreenNames.ArcadeGame as never, {slug:'trenchstar',symbol:(notification as CustomNotificationItem).customReferenceTitle || 'BTC'} as never);
        break;
      // The row stores job_number (what web's canonical /bounty/<n> URL is
      // keyed on); this screen's route wants the uuid, so it is resolved on tap
      // rather than duplicated into the notification.
      case 'work_application':
      case 'work_submission':
      case 'work_application_reply':
        openBountyByNumber((notification as CustomNotificationItem).customReferenceId);
        break;

      // Community joins, @mentions and @here all land on the community they
      // came from; the row stores its slug, which is what the screen is keyed on.
      case 'community_chat': {
        const communitySlug = (notification as any).metadata?.communitySlug;
        if (communitySlug) leaveTo(ScreenNames.CommunityDetail as never, { slug: communitySlug, tab: 'chat' } as never);
        break;
      }

      case 'community_join':
      case 'community_mention':
      case 'community_here': {
        const communitySlug = (notification as CustomNotificationItem).customReferenceId;
        // A join (or join request) opens Manage on Members, where requests
        // wait; a group would otherwise open straight on its chat.
        const join = (notification.type as string) === 'community_join';
        if (communitySlug) leaveTo(ScreenNames.CommunityDetail as never, (join ? { slug: communitySlug, manage: 'members' } : { slug: communitySlug }) as never);
        break;
      }

      // The board can't be relied on to be showing the request a row names —
      // it may be shipped, declined, filtered out or pages down — so the id
      // goes through and the screen pins that one request above the list.
      case 'feature_request_like':
      case 'feature_request_comment':
      case 'feature_request_reply':
      case 'feature_request_mention':
      case 'feature_request_activity':
      case 'feature_request_new':
      case 'feature_request_comment_like':
      case 'feature_request_status': {
        const custom = notification as CustomNotificationItem;
        if (!custom.customReferenceId) break;
        leaveTo(ScreenNames.FeatureRequests as never, {
          requestId: custom.customReferenceId,
          commentId: custom.customCommentId,
        } as never);
        break;
      }

      // Straight to the proposal. The board used to receive the id and read
      // it for nothing; a comment row also carries the comment it is about,
      // which the proposal screen opens and lights.
      case 'generation_like':
      case 'generation_comment_like':
      case 'generation_comment':
      case 'generation_reply': {
        const custom = notification as CustomNotificationItem;
        leaveTo(ScreenNames.CreatorGallery as never, { id: custom.customReferenceId, commentId: custom.customCommentId } as never);
        break;
      }
      case 'governance_vote':
      case 'governance_comment':
      case 'governance_reply':
      case 'governance_comment_like':
      case 'governance_result': {
        const custom = notification as CustomNotificationItem;
        if (!custom.customReferenceId) break;
        leaveTo(ScreenNames.GovernanceProposal as never, {
          proposalId: custom.customReferenceId,
          commentId: custom.customCommentId,
        } as never);
        break;
      }

      // Stages are modals rather than routes, so they go through the same bus
      // an invite link uses. stageDeepLinkFor has been sitting unused since it
      // was written — this is the caller it was written for.
      case 'stage_live':
      case 'stage_reminder':
        emitStageDeepLink(stageDeepLinkFor((notification as CustomNotificationItem).customReferenceId));
        break;

      case 'debate_challenge': {
        const ref = (notification as CustomNotificationItem).customReferenceId;
        navigation.navigate(ScreenNames.Debates as never, (ref ? { debate: ref } : undefined) as never);
        break;
      }
      case 'debate_accepted': {
        const ref = (notification as CustomNotificationItem).customReferenceId;
        if (ref) emitStageDeepLink({ id: ref });
        break;
      }

      // A settled trade is informational and its reference is the post's token
      // id. The two rows that carry an obligation (fraction_sold /
      // fraction_delivered) keep their inline action and stay unrouted.
      // A mini app's notification opens the app, at the page it named if any.
      case 'miniapp': {
        const item = notification as CustomNotificationItem;
        if (!item.customReferenceId) break;
        leaveTo(ScreenNames.MiniApp as never, {
          slug: item.customReferenceId,
          from: 'notification',
          ...(item.customReferenceTitle ? { url: item.customReferenceTitle } : {}),
        } as never);
        break;
      }

      // A sale or free claim waiting on this person: Approve / Send lives on
      // Fractions > Portfolio.
      case 'fraction_sold':
      case 'fraction_delivered':
        leaveTo(ScreenNames.Fractions as never, { tab: 'portfolio' } as never);
        break;

      // Card trades and finished sets live on your own profile's Cards tab.
      case 'card_trade':
      case 'card_set':
        leaveTo(ScreenNames.Profile as never, { tab: 'fractions' } as never);
        break;

      case 'fraction_settled': {
        const settledToken = Number((notification as CustomNotificationItem).customReferenceId);
        if (Number.isFinite(settledToken)) navigateToFeed(settledToken, undefined, postType);
        break;
      }

      // Several new followers in one row open the followers list with the new
      // ones marked, rather than one profile after another.
      case NotificationType.FOLLOWING:
        if (isGroupedFollow(notification) && (user?.address || notification.address)) {
          leaveTo(ScreenNames.FollowList, {
            address: user?.address || notification.address,
            username: user?.username,
            initialTab: 'followers',
            isOwnProfile: true,
            newCount: notification.aggregatedCount,
            newUsernames: notification.latestActorNames,
          });
          break;
        }
        openUserProfile(actorAddress, actorUsername, notification.actor);
        break;

      case NotificationType.SUBSCRIPTION:
      case NotificationType.FOLLOW_REQUEST_ACCEPTED:
      case 'affiliate_joined':
        openUserProfile(actorAddress, actorUsername, notification.actor);
        break;

      case 'like':
        if (tokenId) navigateToFeed(tokenId, undefined, postType);
        break;

      case 'comment':
      case 'comment_reply':
      // "The creator replied to your comment" — sent instead of a plain reply.
      // It fell to the default below, which opened the post without the reply.
      case 'creator_comment_reply':
      case 'comment_like':
        if (tokenId) navigateToFeed(tokenId, commentId, postType);
        break;

      case 'repost':
        if (tokenId) navigateToFeed(tokenId, undefined, postType);
        break;

      case 'quote':
        if (metadata?.quoteTokenId) {
          navigateToFeed(metadata.quoteTokenId);
        } else if (tokenId) {
          navigateToFeed(tokenId, undefined, postType);
        }
        break;

      // A tip on a comment carries that comment, like a comment row does.
      case 'tip':
        // A tip on a Build request opens that request, at the comment if it was on one.
        if (metadata?.requestId) {
          leaveTo(ScreenNames.FeatureRequests as never, {
            requestId: String(metadata.requestId),
            ...(metadata.requestCommentId ? { commentId: String(metadata.requestCommentId) } : {}),
          } as never);
          break;
        }
        // A tip on a Public Chat line opens the chat on that line.
        if (openChatMention(leaveTo, { deepLink: metadata?.deepLink })) break;
        if (tokenId) navigateToFeed(tokenId, commentId, postType);
        break;

      case 'ppv_purchase':
      case 'bounty_available':
      case 'bounty_claimed':
        if (tokenId) navigateToFeed(tokenId, undefined, postType);
        break;

      case 'video_milestone':
        if (tokenId) navigateToFeed(tokenId, undefined, postType);
        break;

      case 'livestream_start':
        if (tokenId) navigateToLivestream(tokenId, undefined);
        break;

      // A Signal Flare points at a POST. Routing it to the livestream player
      // — the obvious place to reuse, since it shares the preference toggle
      // server-side — lands the tap on nothing to watch.
      case 'signal_flare':
      case 'creator_post':
        if (tokenId) navigateToFeed(tokenId, undefined, postType);
        break;

      case 'new_message': {
        const conversation = metadata?.conversationId || metadata?.deepLink?.match(/^\/dm\/([^/?#]+)/)?.[1];
        if (conversation) navigateToDM(conversation);
        else leaveTo(ScreenNames.Root, { screen: ScreenNames.DM }, { pop: true });
        break;
      }

      case NotificationType.FIAT_PAYMENT_COMPLETED:
        leaveTo(ScreenNames.Dpay as never);
        break;

      // The delegation panel is the only surface a loan can be seen or ended
      // on, and it lives on the Assets tab of settings on both clients.
      case NotificationType.BADGE_DELEGATED:
      case NotificationType.BADGE_DELEGATION_ENDED:
      case NotificationType.BADGE_DELEGATION_CHANGED:
        leaveTo(ScreenNames.AccountSettings, { initialTab: 'assets' });
        break;

      // The ladder lives on the staking tab, with the next rung and its price
      // already on it — which settings, where the loans are, does not have.
      // Answering an offer and paying for an accepted one happen on the same
      // tab, so all three rows lead to it.
      case NotificationType.USERNAME_OFFER:
      case NotificationType.USERNAME_OFFER_ACCEPTED:
      case NotificationType.USERNAME_OFFER_DECLINED:
        leaveTo(ScreenNames.Usernames, { tab: 'offers' });
        break;

      case NotificationType.BADGE_TIER_UP:
      case NotificationType.BADGE_TIER_DOWN:
        leaveTo(
          ScreenNames.Dpay as never,
          { initialTab: "stake" } as never,
        );
        break;

      case 'video_removal':
      case 'account_warning':
      case 'system':
        if (type === NotificationType.SYSTEM && metadata?.kind === 'team_invite') {
          leaveTo(ScreenNames.AccountSettings, { initialTab: 'team' });
        } else if (metadata?.moderationType === 'age_check') {
          leaveTo(ScreenNames.AccountSettings, { initialTab: 'content' });
        } else if (type === NotificationType.SYSTEM && metadata?.kind === 'earnings_alert') {
          leaveTo(IS_APP_STORE_BUILD ? ScreenNames.MyWeek : ScreenNames.Earnings, { initialTab: 'insights' });
        } else if (type === NotificationType.SYSTEM && metadata?.articleUrl === 'https://riftn.com/app/wallet') {
          void queryClient.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] });
          leaveTo(ScreenNames.Dpay, { initialTab: 'wallet' });
        } else if (metadata?.articleUrl) {
          openInApp(metadata.articleUrl);
        }
        break;

      case NotificationType.STORY_LIKE:
      case NotificationType.STORY_MENTION:
      case NotificationType.STORY_COMMENT:
        void openMomentById(
          metadata?.storyId,
          (user as { walletAddress?: string } | null)?.walletAddress || user?.address,
          { openComments: (type as string) === NotificationType.STORY_COMMENT },
        );
        break;

      case 'mention':
        // Tagged in a bio: the profile whose bio names you ("Remove me" is in its menu).
        if (metadata?.mentionContext === 'bio') {
          openUserProfile(actorAddress, actorUsername, notification.actor);
          break;
        }
        // A tag in live or public chat opens that chat, not a post page.
        if (openChatMention(leaveTo, {
          mentionContext: metadata?.mentionContext,
          tokenId,
          chatMessageId: metadata?.chatMessageId,
          roomId: metadata?.roomId,
          deepLink: metadata?.deepLink,
        })) break;
        if (tokenId) navigateToFeed(tokenId, commentId, postType);
        break;

      default:
        // A case label cannot match a prefix, so every dao_* type lands here.
        if (String(type).startsWith('dao_')) {
          const proposalId = (notification as CustomNotificationItem).customReferenceId;
          leaveTo(ScreenNames.Dao as never, (proposalId ? { proposalId } : undefined) as never);
          break;
        }
        if (tokenId) navigateToFeed(tokenId, commentId, postType);
        break;
    }
  }, [
    navigateToFeed,
    openUserProfile,
    navigateToLivestream,
    navigateToDM,
    markAsReadAsync,
    markCachedRead,
    openBountyByNumber,
    queryClient,
    navigation,
    user?.address,
    user?.walletAddress,
    user?.username,
  ]);

  const selectedFilterRef = useRef<NotificationTypeFilter>('all');
  
  useEffect(() => {
    selectedFilterRef.current = selectedFilter;
  }, [selectedFilter]);

  // Keep the cache in step with what is on screen: new pages, rows marked
  // read, a refresh. Keyed by the rows' own tab, not selectedFilter, so the
  // commit that switches tabs files the old rows under the old tab.
  useEffect(() => {
    if (loading) return;
    tabCacheRef.current.set(rowsFilterRef.current, { rows: notifications, page: pageRef.current, hasMore, cursor: cursorRef.current });
  }, [loading, notifications, hasMore]);

  // The unfiltered page is refreshed on every open. A row in it that a kept
  // tab lacks means that tab has news: mark it due, so it refreshes when
  // switched to or fetched ahead, while still painting its kept rows first.
  useEffect(() => {
    for (const [key, entry] of tabCacheRef.current) {
      if (key === 'all' || !tabFetchedAtRef.current.has(key)) continue;
      const allowed = FILTER_TYPE_MAP[key];
      const have = new Set(entry.rows.map((n) => n._id));
      if (countsSource.some((n) => allowed.includes(n.type as NotificationType) && !have.has(n._id))) {
        tabFetchedAtRef.current.delete(key);
      }
    }
  }, [countsSource]);


  // The list arrives already narrowed by the API. This pass still runs: it
  // covers the client-only types, and it keeps the tab correct against an API
  // that predates the `types` param.
  // Read state as of when each row was listed.
  const listedUnreadRef = useRef(new Map<string, boolean>());
  useEffect(() => {
    setSelection(null);
  }, [selectedFilter, searchQuery, walletAddress]);

  useFocusEffect(useCallback(() => () => setSelection(null), []));

  const toggleSelection = useCallback((id: string) => {
    if (deleting.current) return;
    setSelection(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const accepted = useAcceptedFollows(walletAddress);
  const {
    keeps, ready: keepsReady, settled: keepsSettled, save: saveKeep, finish: finishKeep,
    seen: seeReminder, seenAll: seeAllReminders, refresh: refreshKeeps,
  } = useNotificationKeeps(walletAddress);
  refreshKeepsRef.current = refreshKeeps;
  // What was put aside sits above the All list and is left out of it below. On
  // a type's own tab and in a search it stays where it was, so it can be found.
  const forLater = useMemo(
    () => (selectedFilter === 'all' && search === null ? (keeps ?? []).filter(isInForLater) : []),
    [selectedFilter, search, keeps],
  );
  const keepByRow = useMemo(
    () => new Map((keeps ?? []).flatMap((keep) => keep.ids.map((id) => [id, keep] as const))),
    [keeps],
  );
  const reminderAlerts = (keeps ?? []).filter((keep) => keep.alert).length;
  const filteredNotifications = useMemo(() => {
    const above = new Set(forLater.flatMap((keep) => keep.ids));
    const visible = dismissedIds.size || above.size
      ? notifications.filter((n) => !dismissedIds.has(n._id) && !above.has(n._id))
      : notifications;
    const deduped = hideDuplicateReplyMentions(acceptedFollowRows(visible, accepted));
    const unique = searchQuery
      ? deduped.filter((n) => notificationMatches(n, searchQuery, localizedNotificationContent(n, t, i18n.language) ?? undefined))
      : deduped;
    if (selectedFilter === 'all') return byFeedGroup(unique);
    const allowedTypes = FILTER_TYPE_MAP[selectedFilter];
    return byFeedGroup(unique.filter((n) => allowedTypes.includes(n.type as NotificationType)));
  }, [notifications, forLater, selectedFilter, dismissedIds, accepted, searchQuery, t, i18n.language]);

  // Both badge sources — the tabs and the app icon — count what is still on
  // screen, so a cleared row stops being counted the moment it goes.
  const visibleCountsSource = useMemo(
    () => hideDuplicateReplyMentions(dismissedIds.size ? countsSource.filter((n) => !dismissedIds.has(n._id)) : countsSource),
    [countsSource, dismissedIds],
  );

  const tabCounts = useMemo(() => {
    const counts: Record<NotificationTypeFilter, number> = {
      all: 0, likes: 0, follows: 0, comments: 0, features: 0, communities: 0, nfts: 0, stores: 0,
      reposts: 0, subscriptions: 0, tips: 0, payments: 0, livestreams: 0,
    };
    const unread = visibleCountsSource.filter((n) => !n.read);
    counts.all = unread.length + reminderAlerts;
    for (const n of unread) {
      for (const [key, types] of Object.entries(FILTER_TYPE_MAP)) {
        if (key !== 'all' && types.includes(n.type as NotificationType)) {
          counts[key as NotificationTypeFilter]++;
        }
      }
    }
    return counts;
  }, [visibleCountsSource, reminderAlerts]);

  const patchUserRef = useRef(patchUser);
  patchUserRef.current = patchUser;
  useEffect(() => {
    if (!allow || !walletAddress || !keepsSettled) return;
    let active = true;
    const recount = async () => {
      await Promise.allSettled([...pendingReads.current]);
      if (!active) return;
      const count = await unreadTotal(walletAddress);
      if (count !== null && active && walletAddressRef.current === walletAddress) {
        await patchUserRef.current?.({ notificationCount: count });
      }
    };
    const timer = setTimeout(() => {
      void recount().catch((e) => log.warn("Unread count refresh", e));
    }, 350);
    return () => { active = false; clearTimeout(timer); };
  }, [allow, walletAddress, countsSource, reminderAlerts, keepsSettled]);

  // Each fetch takes a generation number; a response only paints if its
  // generation is still the newest. Flicking through tabs fires overlapping
  // requests, and without this the slowest one wins — landing you on rows
  // from a tab you already left.
  const fetchGenRef = useRef(0);
  const listFetchingRef = useRef(false);
  const awayFromTop = useRef(false);
  const pendingLiveRefresh = useRef(false);
  // When the latest first-page refresh began, so the realtime join can skip
  // repeating it.
  const lastRefreshAtRef = useRef(0);

  const fetchNotifications = useCallback(
    async (isRefresh = false, opts?: { skipCounts?: boolean; live?: boolean }) => {
      const gen = ++fetchGenRef.current;
      listFetchingRef.current = true;
      if (isRefresh) {
        pendingLiveRefresh.current = false;
        lastRefreshAtRef.current = Date.now();
        if (!opts?.skipCounts) refreshKeepsRef.current();
      }
      try {
        // A "mark all as read" still being written: asking now would hand
        // every row back unread and light the tab counts up again.
        const settling = markAllReadSettled(walletAddressRef.current);
        if (settling) {
          await settling;
          if (gen !== fetchGenRef.current) return;
        }
        const targetPage = isRefresh ? 1 : pageRef.current + 1;
        const filter = selectedFilterRef.current;
        const wallet = walletAddressRef.current;
        const isRequestsTab = filter === 'features';
        const types = apiTypesForFilter(filter);
        let cursor = isRefresh ? "start" : cursorRef.current;
        const fetchPage = (page: number, before?: NotificationItem) => isRequestsTab
          ? fetchRequestNotificationPage(wallet, FILTER_TYPE_MAP.features, askFor(page).limit, before).then((result) => ({ result }))
          : getNotifications({ unreadOnly: false, types, cursor, ...askFor(page) });

        // Ask for this tab's types rather than paging through everything and
        // narrowing in memory — that left a tab empty whenever its rows sat
        // past the loaded window. An unfiltered refresh reuses the warm-up
        // fetch when one is already on its way (bell tap right after launch).
        const shared = isRefresh && !types && !isRequestsTab ? takeInflightFirstPage(wallet) : null;
        const listRequest = shared
          ? shared.then((r) => {
              if (!r) throw new Error("prefetch failed");
              return { result: r.api, nextCursor: r.nextCursor };
            })
          : fetchPage(targetPage, isRequestsTab && !isRefresh ? notificationsRef.current.at(-1) : undefined);
        // Start independent sources together. Counts never hold the list's
        // loading state open, and neither do the custom rows: the API page
        // paints first with the last known custom rows, and the fresh ones
        // are folded in when they arrive.
        const customRequest: Promise<NotificationItem[]> | null = isRefresh && (!isRequestsTab || !opts?.skipCounts)
          ? (shared
              ? shared.then((r) => r?.custom ?? fetchCustomNotifications(walletAddressRef.current))
              : fetchCustomNotifications(walletAddressRef.current)
            ).catch((error) => {
              log.error('Custom notifications refresh failed', error);
              return customRowsRef.current;
            })
          : null;
        const countsRequest = isRefresh && !opts?.skipCounts && (types || isRequestsTab)
          ? getNotifications({ unreadOnly: false, page: 1, limit: 30 })
              .then((result: any) => result?.data?.result || result?.result || [])
              .catch((error) => { log.error('Notification counts refresh failed', error); return null; })
          : null;
        const res: any = await listRequest.catch<Awaited<ReturnType<typeof fetchPage>>>((e) => {
          // A failed shared warm-up falls back to the screen's own request.
          if (shared) {
            return fetchPage(targetPage);
          }
          throw e;
        });
        if (gen !== fetchGenRef.current) return;

        if (opts?.live && awayFromTop.current) {
        pendingLiveRefresh.current = true;
        return;
      }
      const firstApiPage: NotificationItem[] = res?.data?.result || res?.result || [];
        let lastPage = targetPage;
        const advance = (response: { nextCursor?: string | null }, size: number, page: number) => {
          cursor = response?.nextCursor ?? undefined;
          return response?.nextCursor === undefined ? size >= askFor(page).limit : Boolean(cursor);
        };
        let hasMoreApi = advance(res?.data ?? res, firstApiPage.length, targetPage);
        const apiRows = [...firstApiPage];
        // A live update at the top restarts pagination from the fresh first
      // page. Explicit refreshes preserve the reader's loaded window.
      if (isRefresh && !opts?.live && pageRef.current > 1) {
          // Rows can move between offsets on refresh. Replace the loaded window
          // together so a live update never drops the pages below the first one.
          const seen = new Set(apiRows.map((n) => n._id));
          const loadedPage = pageRef.current;
          while (lastPage < loadedPage && hasMoreApi) {
            const page = lastPage + 1;
            const next: any = await fetchPage(page, apiRows.at(-1));
            if (gen !== fetchGenRef.current) return;
            const rows: NotificationItem[] = next?.data?.result || next?.result || [];
            for (const row of rows) {
              if (seen.has(row._id)) continue;
              seen.add(row._id);
              apiRows.push(row);
            }
            lastPage = page;
            hasMoreApi = advance(next?.data ?? next, rows.length, page);
          }
        }
        const apiPayload = applyMarkedAllRead(walletAddressRef.current, apiRows);
        // Requests already has its own complete source. Other tabs merge the
        // recent custom page only on refresh so pagination cannot repeat it.
        const payload = isRefresh && !isRequestsTab ? mergeFirstPage(apiPayload, customRowsRef.current) : apiPayload;
        let custom: NotificationItem[] = customRowsRef.current;

        for (const n of payload as NotificationItem[]) {
          if (!listedUnreadRef.current.has(n._id)) listedUnreadRef.current.set(n._id, !n.read);
        }
        setLoadError(null);
        cursorRef.current = cursor;
        pageRef.current = lastPage;
        if (isRefresh) {
          tabFetchedAtRef.current.set(selectedFilterRef.current, Date.now());
          rowsFilterRef.current = selectedFilterRef.current;
          setNotifications(payload);
        } else {
          // A row can shift onto the next page while the reader scrolls (a new
          // notification pushes everything down one), so skip ones already shown.
          setNotifications((prev) => {
            const seen = new Set(prev.map((n) => n._id));
            const appended = payload.filter((n: NotificationItem) => {
            if (seen.has(n._id)) return false;
            seen.add(n._id);
            return true;
          });
          return appended.length ? [...prev, ...appended] : prev;
          });
        }

        // Only the tab's paginated source determines whether there is more.
        setHasMore(hasMoreApi);
        listFetchingRef.current = false;
        setRefreshing(false);
        setLoading(false);
        setLoadingMore(false);

        if (customRequest) {
          const fresh = applyMarkedAllRead(walletAddressRef.current, await customRequest);
          if (gen !== fetchGenRef.current) return;
          custom = fresh;
          const changed =
            fresh.length !== customRowsRef.current.length ||
            fresh.some((n, i) => n._id !== customRowsRef.current[i]?._id || n.read !== customRowsRef.current[i]?.read);
          customRowsRef.current = fresh;
          if (changed && !isRequestsTab) {
            const merged = mergeFirstPage(applyMarkedAllRead(wallet, apiPayload), fresh);
            for (const n of merged) {
              if (!listedUnreadRef.current.has(n._id)) listedUnreadRef.current.set(n._id, !n.read);
            }
            setNotifications(merged);
          }
        }

        if (isRefresh && !opts?.skipCounts) {
          // The tab badges and the app badge both need every type, so a
          // filtered refresh pulls one unfiltered page alongside it. On the All
          // tab the response we already have is that page. A tab switch skips
          // this: the snapshot is kept honest by every local mark-read/clear,
          // and it re-syncs on focus and pull-to-refresh.
          if (types || isRequestsTab) {
            const counted = await countsRequest;
            if (gen !== fetchGenRef.current) return;
            const allPayload = counted ? applyMarkedAllRead(walletAddressRef.current, counted) : null;
            // The badge has to count the Supabase rows too, or the Tips tab
            // shows a bounty application it does not admit to having.
            if (allPayload) setCountsSource(custom.length ? [...allPayload, ...applyMarkedAllRead(wallet, custom)] : allPayload);
          } else {
            setCountsSource(mergeFirstPage(applyMarkedAllRead(walletAddressRef.current, firstApiPage), custom));
          }
        }
      } catch (e) {
        log.error("fetch error", e, {
          phase: isRefresh ? "refresh" : "page",
          page: pageRef.current,
          filter: selectedFilterRef.current,
        });
        if (gen === fetchGenRef.current) {
          setLoadError(errorLine(e, "error"));
          // Stop the list asking for the next page. onEndReached fires again
          // the moment loadingMore clears, and a failed page leaves the row
          // count unchanged — so with hasMore still true the page counter
          // walks up as fast as the API can refuse it, which is how one
          // rate-limited refresh turns into fifty. Retry goes through
          // onRefresh, which resets the page and clears the error.
          setHasMore(false);
        }
      } finally {
        if (gen === fetchGenRef.current) {
          listFetchingRef.current = false;
          setRefreshing(false);
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    []
  );

  // Store fetchNotifications in a ref to avoid dependency issues
  const fetchNotificationsRef = useRef(fetchNotifications);
  fetchNotificationsRef.current = fetchNotifications;

  const trackVisibleRows = useCallback(({ viewableItems }: { viewableItems: { index: number | null }[] }) => {
    if (!viewableItems.length) return;
    awayFromTop.current = !viewableItems.some(row => row.index === 0);
    if (!awayFromTop.current && pendingLiveRefresh.current) {
      fetchNotificationsRef.current(true, { live: true });
    }
  }, []);

  useEffect(() => {
    if (!walletAddress) return;
    let refreshTimer: ReturnType<typeof setTimeout> | null = null;
    const refreshLiveList = () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        // Something new arrived: every other tab is now due a quiet refresh.
        tabFetchedAtRef.current.clear();
        if (awayFromTop.current) {
          pendingLiveRefresh.current = true;
          refreshKeepsRef.current();
          return;
        }
        fetchNotificationsRef.current(true, { live: true });
      }, 150);
    };

    const unsubscribeSocket = onSocketEvent('notification', refreshLiveList);
    // A content-free ping the database sends whenever this wallet's
    // custom_notifications rows change; the list is re-read through the API.
    // Broadcast keeps no backlog, so every join re-reads as well.
    const channel = supabase
      .channel(`notif:${walletAddress.toLowerCase()}`, { config: { private: true } })
      .on('broadcast', { event: 'ping' }, refreshLiveList)
      // The join re-read is skipped when the open's own refresh started a
      // moment ago: it landed ~150ms after it and fetched the same rows again.
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' && Date.now() - lastRefreshAtRef.current > 3000) refreshLiveList();
      });

    return () => {
      if (refreshTimer) clearTimeout(refreshTimer);
      unsubscribeSocket();
      void supabase.removeChannel(channel);
    };
  }, [onSocketEvent, walletAddress]);

  // Back from the background: re-read page one. Rows deleted or read on
  // another device stayed on this one until the drawer was reopened
  // (Requests b36c561f).
  useEffect(() => {
    if (!walletAddress) return;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      tabFetchedAtRef.current.clear();
      fetchNotificationsRef.current(true, { live: true });
    });
    return () => subscription.remove();
  }, [walletAddress]);

  const hasFetchedRef = useRef(!!cached || !!cachedAll);

  useFocusEffect(
    useCallback(() => {
      // Only show skeleton on first load, not when returning from another screen
      if (!hasFetchedRef.current) {
        hasFetchedRef.current = true;
        setLoading(true);
      }
      // Always refresh data in background
      fetchNotificationsRef.current(true);
      // A pushed screen can leave the drawer mounted. Reset before refocus
      // so its refresh uses All instead of the previous category.
      return () => setSelectedFilter('all');
    }, [])
  );

  const isFirstFilterRender = useRef(true);
  useEffect(() => {
    if (isFirstFilterRender.current) {
      isFirstFilterRender.current = false;
      return;
    }
    // Answers still on their way belong to the tab just left; a page landing
    // after the switch would otherwise be appended to this tab's rows.
    fetchGenRef.current++;
    listFetchingRef.current = false;
    setLoadingMore(false);
    rowsFilterRef.current = selectedFilter;
    const kept = tabCacheRef.current.get(selectedFilter);
    if (kept) {
      // Seen before: paint it as it was left, scroll depth and all, and only
      // ask again if it has gone stale. Nothing on screen changes until then.
      cursorRef.current = kept.cursor;
      pageRef.current = kept.page;
      setHasMore(kept.hasMore);
      setLoading(false);
      setNotifications(kept.rows);
      const at = tabFetchedAtRef.current.get(selectedFilter) ?? 0;
      if (navigation.isFocused() && Date.now() - at > TAB_FRESH_MS) {
        fetchNotificationsRef.current(true, { skipCounts: true });
      }
      return;
    }
    // First visit: the unfiltered rows already loaded that belong to this tab
    // stand in while its own page loads, so it opens filled rather than on a
    // skeleton. With none, the skeleton shows; emptying the list without it
    // flashed "No ... notifications yet" under a badge that said otherwise.
    // selectedFilterRef is updated by the effect above, which runs first — it
    // is declared earlier in the file, and React fires effects in declaration
    // order.
    const allowed = FILTER_TYPE_MAP[selectedFilter];
    const standIn = selectedFilter === 'all'
      ? countsSourceRef.current
      : countsSourceRef.current.filter((n) => allowed.includes(n.type as NotificationType));
    cursorRef.current = undefined;
    pageRef.current = 1;
    // No "load more" off the stand-in rows; the real page sets this.
    setHasMore(false);
    setLoading(standIn.length === 0);
    setNotifications(standIn);
    if (navigation.isFocused()) fetchNotificationsRef.current(true, { skipCounts: true });
  }, [selectedFilter, navigation]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchNotificationsRef.current(true);
  }, []);

  const selectableIds = useMemo(() => filteredNotifications.map(row => row._id), [filteredNotifications]);
  const selectedIds = selection ? selectableIds.filter(id => selection.has(id)) : [];
  const allShownSelected = selectableIds.length > 0 && selectedIds.length === selectableIds.length;
  // Every loaded row picked on the unfiltered list while older pages remain:
  // deleting just those let the older ones surface straight after (Requests
  // 1618c2ba). Delete then clears the whole history on the server instead.
  const deleteAllMode = allShownSelected && hasMore && selectedFilter === 'all' && !searchQuery;
  /** Every row this screen holds, for the clear's cutoff. */
  const heldRows = useCallback(() => [...notificationsRef.current, ...countsSourceRef.current, ...customRowsRef.current], []);
  const requestClearAllFromSelection = () => {
    if (!walletAddress || clearingRef.current) return;
    setClearFailed(false);
    setClearConfirmation({ wallet: walletAddress, through: clearCutoff(heldRows()) });
  };
  const deleteSelected = async () => {
    const wallet = walletAddress;
    if (!wallet || !selectedIds.length || deleting.current) return;
    deleting.current = true;
    setIsDeleting(true);
    try {
      const deleted = new Set(await deleteNotificationIds(selectedIds, wallet));
      if (walletAddressRef.current !== wallet) return;
      if (deleted.size) {
        const keep = (row: NotificationItem) => !deleted.has(row._id);
        invalidateNotificationSnapshot(wallet);
        // A refresh that was in flight can still carry these rows.
        setDismissedIds(previous => new Set([...previous, ...deleted]));
        customRowsRef.current = customRowsRef.current.filter(keep);
        setNotifications(previous => previous.filter(keep));
        setCountsSource(previous => previous.filter(keep));
        for (const [key, entry] of tabCacheRef.current) {
          tabCacheRef.current.set(key, { ...entry, rows: entry.rows.filter(keep) });
        }
        tabFetchedAtRef.current.clear();
        fetchNotificationsRef.current(true);
      }
      if (deleted.size === selectedIds.length) {
        setSelection(null);
        // Everything on screen went, and the next page slides up into its
        // place: say so, or the delete reads as having missed some.
        if (allShownSelected && hasMore) toastInfo(t('notifications.olderLeft'));
      } else {
        setSelection(new Set(selectedIds.filter(id => !deleted.has(id))));
        reportActionError(undefined, t('notifications.deleteSelectedError', 'Some notifications could not be deleted. Try again.'));
      }
    } finally {
      deleting.current = false;
      setIsDeleting(false);
    }
  };

  const onLoadMore = useCallback(() => {
    if (listFetchingRef.current || !hasMore) return;
    setLoadingMore(true);
    fetchNotificationsRef.current(false);
  }, [hasMore]);

  // Far ahead only once the reader scrolls: the first page is one screen, and
  // asking from the start would load several each time the drawer opens.
  const [reading, setReading] = useState(false);
  const startReading = useCallback(() => setReading(true), []);

  const handleFilterChange = useCallback((filter: NotificationTypeFilter) => {
    setReading(false);
    setSelectedFilter(filter);
  }, []);

  const handleMarkAllRead = useCallback(async () => {
    const wallet = walletAddressRef.current;
    if (!wallet || markAllReadSettled(wallet)) return;
    seeAllReminders();
    const tabs = tabCacheRef.current;
    const rows = [
      ...countsSourceRef.current, ...notificationsRef.current, ...customRowsRef.current,
      ...Array.from(tabs.values()).flatMap(entry => entry.rows),
    ];
    const apiWrite = markAllNotificationsAsRead();
    const customWrite = markAllCustomNotificationsRead(wallet);
    noteMarkedAllRead(wallet, rows.filter(n => !isCustomNotificationId(n._id)), apiWrite);
    noteMarkedAllRead(wallet, rows.filter(n => isCustomNotificationId(n._id)), customWrite);
    // The dots go with the tap, not when the server has answered. What could not be saved gets its dot back.
    const waiting = new Set(rows.filter(n => !n.read).map(n => n._id));
    const mark = (read: boolean) => (items: NotificationItem[]) =>
      items.map(n => (waiting.has(n._id) && n.read !== read ? { ...n, read } : n));
    setNotifications(mark(true));
    setCountsSource(mark(true));

    const results = await Promise.allSettled([apiWrite, customWrite]);
    await markAllReadSettled(wallet);
    const reconcile = (items: NotificationItem[]) => applyMarkedAllRead(wallet, items);
    for (const [key, entry] of tabs) {
      tabs.set(key, { ...entry, rows: reconcile(entry.rows) });
    }
    if (walletAddressRef.current !== wallet) return;
    customRowsRef.current = reconcile(customRowsRef.current);
    const failed = results.some(result => result.status === "rejected");
    const settle = (items: NotificationItem[]) => reconcile(failed ? mark(false)(items) : items);
    setNotifications(settle);
    setCountsSource(settle);
    if (failed) {
      toastError(t('common.somethingWentWrong', { defaultValue: 'Something went wrong' }));
    }
  }, [t, seeAllReminders]);

  /** Per-row mark as read — the row's own button, not the header's mark-all. */
  const handleMarkRead = useCallback((notification: NotificationItem) => {
    if (notification.read) return;
    setNotifications((prev) =>
      prev.map((n) => (n._id === notification._id ? { ...n, read: true } : n))
    );
    setCountsSource((prev) =>
      prev.map((n) => (n._id === notification._id ? { ...n, read: true } : n))
    );
    markCachedRead([notification._id]);
    markAsReadAsync(notification._id);
  }, [markAsReadAsync, markCachedRead]);

  // Put aside means dealt with for now, so its unread dot goes too.
  const keepActions = useMemo<NotificationKeepActions | undefined>(() => (keepsReady ? {
    save: (target, set) => {
      if (!target.keep) handleMarkRead(target.row);
      return saveKeep(target, set);
    },
    finish: finishKeep,
  } : undefined), [keepsReady, saveKeep, finishKeep, handleMarkRead]);

  const accepting = useRef(new Set<string>());
  const handleAcceptFollowRequest = useCallback(async (notification: NotificationItem) => {
    const followId = notification.metadata?.followId;
    const wallet = walletAddressRef.current;
    if (!wallet || !followId || accepting.current.has(followId)) return;
    accepting.current.add(followId);
    try {
      await acceptFollowRequest(followId);
      recordAcceptedFollow(wallet, followId);
      if (walletAddressRef.current !== wallet) return;
      patchUser?.((current) => ({ followers: (current.followers || 0) + 1 }));
      handleMarkRead(notification);
    } catch (e) {
      log.error("acceptFollowRequest error", e);
    } finally {
      accepting.current.delete(followId);
    }
  }, [patchUser, handleMarkRead]);

  const handleRejectFollowRequest = useCallback(async (notification: NotificationItem) => {
    const wallet = walletAddressRef.current;
    if (!wallet) return;
    const followId = notification.metadata?.followId;
    if (!followId) {
      log.warn("Missing followId in notification metadata");
      return;
    }
    if (accepting.current.has(followId)) return;
    accepting.current.add(followId);
    const filter = rowsFilterRef.current;
    const index = notificationsRef.current.findIndex(n => n._id === notification._id);
    const tabs = tabCacheRef.current;
    const keep = (n: NotificationItem) => n._id !== notification._id;
    setNotifications(prev => prev.filter(keep));
    try {
      await rejectFollowRequest(followId);
      invalidateNotificationSnapshot(wallet);
      for (const [key, entry] of tabs) {
        tabs.set(key, { ...entry, rows: entry.rows.filter(keep) });
      }
      if (walletAddressRef.current !== wallet) return;
      setNotifications(prev => prev.filter(keep));
      setCountsSource(prev => prev.filter(keep));
    } catch (e) {
      log.error("rejectFollowRequest error", e);
      if (walletAddressRef.current !== wallet) return;
      // A switched tab can have cached the optimistic removal. Refresh it
      // when revisited, without inserting its row into the current list.
      tabFetchedAtRef.current.delete(filter);
      if (index < 0 || rowsFilterRef.current !== filter) return;
      setNotifications(prev => {
        if (prev.some(n => n._id === notification._id)) return prev;
        return [...prev.slice(0, index), notification, ...prev.slice(index)];
      });
    } finally {
      accepting.current.delete(followId);
    }
  }, []);

  /**
   * A single-row dismissal is remembered locally and marked read on the server.
   */
  const handleClearNotification = useCallback((notification: NotificationItem) => {
    setDismissedIds((prev) => {
      const next = new Set(prev);
      next.add(notification._id);
      return next;
    });
    setNotifications((prev) => prev.filter((n) => n._id !== notification._id));
    setCountsSource((prev) => prev.filter((n) => n._id !== notification._id));
    if (!notification.read) markAsReadAsync(notification._id);
    addDismissedIds(walletAddress, [notification._id]).catch((e) => {
      log.error("persist cleared notification failed", e);
    });
  }, [markAsReadAsync, walletAddress]);

  // Day groups, as on web, strictly by when it happened.
  const feedGroupOf = useCallback((n: NotificationItem): 'new' | 'today' | 'week' | 'earlier' => {
    const at = new Date(n.updatedAt || n.createdAt).getTime();
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    if (at >= startOfToday.getTime()) return 'today';
    if (Date.now() - at < 7 * 86_400_000) return 'week';
    return 'earlier';
  }, []);
  const feedGroupLabel = useCallback((group: 'new' | 'today' | 'week' | 'earlier') =>
    group === 'new' ? t('notifications.groupNew', { defaultValue: 'New' })
      : group === 'today' ? t('notifications.groupToday', { defaultValue: 'Today' })
      : group === 'week' ? t('notifications.groupThisWeek', { defaultValue: 'This week' })
      : t('notifications.groupEarlier', { defaultValue: 'Earlier' }), [t]);

  const showClearConfirmation = useCallback(() => {
    const next = pendingConfirmation.current;
    pendingConfirmation.current = null;
    if (next?.wallet === walletAddressRef.current) {
      setClearFailed(false);
      setClearConfirmation(next);
    }
  }, []);

  const requestClearAll = useCallback(() => {
    if (!walletAddress || pendingCatchUp.current || pendingConfirmation.current || clearingRef.current) return;
    pendingConfirmation.current = { wallet: walletAddress, through: clearCutoff(heldRows()) };
    setQuickSettingsOpen(false);
    // iOS presents the confirmation when the settings modal has dismissed.
    if (Platform.OS !== "ios") clearTimer.current = setTimeout(showClearConfirmation, MOTION.close + 30);
  }, [heldRows, showClearConfirmation, walletAddress]);

  const showCatchUp = useCallback(() => {
    if (!pendingCatchUp.current) return;
    pendingCatchUp.current = false;
    void ensureAiConsent().then((allowed) => { if (allowed) setCatchUpOpen(true); });
  }, []);

  const requestCatchUp = useCallback(() => {
    if (pendingCatchUp.current || pendingConfirmation.current) return;
    pendingCatchUp.current = true;
    setQuickSettingsOpen(false);
    if (Platform.OS !== "ios") clearTimer.current = setTimeout(showCatchUp, MOTION.close + 30);
  }, [showCatchUp]);

  // iOS can only present the next sheet once the settings one has dismissed.
  const handleSettingsDismiss = useCallback(() => {
    showClearConfirmation();
    showCatchUp();
  }, [showCatchUp, showClearConfirmation]);

  const handleClearAll = useCallback(async () => {
    if (!clearConfirmation || clearConfirmation.wallet !== walletAddressRef.current || clearingRef.current) return;
    clearingRef.current = true;
    setClearingAll(true);
    setClearFailed(false);
    const { wallet, through } = clearConfirmation;
    try {
      const { clearedThrough } = await clearAllNotifications(wallet, through);
      const cutoff = Date.parse(clearedThrough);
      if (!Number.isFinite(cutoff)) throw new Error("Missing notification cutoff");
      invalidateNotificationSnapshot(wallet);
      const store = tabStoreFor(wallet);
      store.tabs.clear();
      store.fetchedAt.clear();
      if (walletAddressRef.current !== wallet) return;

      // Discard earlier reads and pagination offsets before loading page one.
      const keepNewer = (rows: NotificationItem[]) =>
        rows.filter((row) => new Date(row.updatedAt || row.createdAt).getTime() > cutoff);
      customRowsRef.current = keepNewer(customRowsRef.current);
      setNotifications(keepNewer);
      setCountsSource(keepNewer);
      pageRef.current = 1;
      setHasMore(false);
      void fetchNotificationsRef.current(true);
      setClearConfirmation(null);
      setSelection(null);
      toastSuccess(t("notifications.clearAllSuccess"));
    } catch (error) {
      log.error("clear notifications failed", error);
      if (walletAddressRef.current === wallet) {
        setClearFailed(true);
        void fetchNotificationsRef.current(true);
      }
    } finally {
      clearingRef.current = false;
      setClearingAll(false);
    }
  }, [clearConfirmation, t]);

  // The heading over a row that starts a group. Unread rows lead with no
  // heading: anything at the top of the bell is new.
  const headingAt = useCallback((index: number): string | null => {
    const item = filteredNotifications[index];
    if (!item) return null;
    const group = feedGroupOf(item);
    if (group === 'new') return null;
    if (index > 0 && feedGroupOf(filteredNotifications[index - 1]) === group) return null;
    return feedGroupLabel(group);
  }, [filteredNotifications, feedGroupOf, feedGroupLabel]);

  const rowTypeOf = useCallback(
    (item: NotificationItem, index: number) =>
      item.type === NotificationType.REPOST ? "picture" : headingAt(index) ? "headed" : "row",
    [headingAt],
  );

  const renderItem = useCallback(
    ({ item, index }: { item: NotificationItem; index: number }) => (
      <NotificationRow
        groupLabel={headingAt(index)}
        groupFirst={index === 0 && !forLater.length}
        keep={keepByRow.get(item._id)}
        keepActions={index >= 0 ? keepActions : undefined}
        item={item}
        onPress={handleNotificationPress}
        onMarkRead={handleMarkRead}
        onClear={handleClearNotification}
        onSelect={index >= 0 ? toggleSelection : undefined}
        selecting={index >= 0 && selection !== null}
        selected={index >= 0 && !!selection?.has(item._id)}
        selectionDisabled={isDeleting}
        onOpenProfile={openUserProfile}
        onAcceptFollowRequest={handleAcceptFollowRequest}
        onRejectFollowRequest={handleRejectFollowRequest}
      />
    ),
    [
      handleNotificationPress,
      handleMarkRead,
      handleClearNotification,
      handleAcceptFollowRequest,
      handleRejectFollowRequest,
      openUserProfile,
      headingAt,
      toggleSelection,
      selection,
      isDeleting,
      keepByRow,
      keepActions,
      forLater.length,
    ]
  );

  // Rows put aside, above the list. A reminder that went off is new again
  // until it is looked at.
  const selecting = selection !== null;
  const ForLater = useMemo(() => forLater.length ? (
    <View testID="notifications-for-later" pointerEvents={selecting ? 'none' : 'auto'} style={{ opacity: selecting ? 0.45 : 1 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 6, paddingBottom: 4 }}>
        <Text accessibilityRole="header" className="text-theme-neutrals-100" style={{ fontSize: 13, fontWeight: '600' }}>
          {t('notifications.forLater', 'For later')}
        </Text>
        <Text className="text-theme-neutrals-400" style={{ fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] }}>
          {formatCount(forLater.length)}
        </Text>
      </View>
      {forLater.map((keep) => {
        const item = { ...keep.rows[0], read: !keep.alert };
        return (
          <Animated.View key={keep.id} entering={FadeIn.duration(MOTION.open)}>
            <NotificationRow
              item={item}
              keep={keep}
              keepActions={keepActions}
              inForLater
              // Its own row is read already; only the reminder is looked at.
              onPress={(row) => { seeReminder(keep.id); handleNotificationPress({ ...row, read: true }); }}
              onMarkRead={() => seeReminder(keep.id)}
              onClear={() => void finishKeep(keep.id)}
              onOpenProfile={openUserProfile}
              onAcceptFollowRequest={handleAcceptFollowRequest}
              onRejectFollowRequest={handleRejectFollowRequest}
            />
          </Animated.View>
        );
      })}
      <View className="border-theme-neutrals-800" style={{ borderBottomWidth: 1, marginTop: 6, marginHorizontal: 18 }} />
    </View>
  ) : null, [forLater, selecting, keepActions, seeReminder, finishKeep, handleNotificationPress, openUserProfile, handleAcceptFollowRequest, handleRejectFollowRequest, t]);

  const keyExtractor = useCallback((item: NotificationItem) => item._id, []);

  // Skeleton for loading state
  const skeletonData = useMemo(
    () => Array.from({ length: 8 }, (_, i) => ({ key: `sk-${i}` })),
    []
  );
  
  const renderSkeleton = useCallback(
    () => (
      // Same clean feed spacing as the real rows.
      <View className="flex-row items-start" style={{ paddingVertical: 12, paddingLeft: 18, paddingRight: 12 }}>
        <RouteBusyMark />
        {/* Avatar with badge overlay */}
        <View className="relative">
          <SkeletonBlock className="w-11 h-11" style={{ borderRadius: avatarRadius(44) }} />
          {/* Type badge */}
          <SkeletonBlock
            className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full "
            style={{ borderWidth: 2, borderColor: '#010305' }}
          />
        </View>
        
        {/* Content */}
        <View className="flex-1 ml-3">
          {/* Main text lines */}
          <SkeletonBlock className="w-full h-4 rounded" />
          <SkeletonBlock className="w-4/5 h-4 rounded mt-1.5" />
          <SkeletonBlock className="w-2/3 h-4 rounded mt-1.5" />
          {/* Timestamp */}
          <SkeletonBlock className="w-16 h-3 rounded mt-2" />
        </View>
      </View>
    ),
    []
  );

  // Footer for load more
  const ListFooter = useMemo(() => (
    <>
      {loadingMore ? (
        <PageContentSkeleton section round count={2} style={{ paddingVertical: 12 }} />
      ) : null}
      {walletAddress && showFiltered ? <FilteredNotificationsSection renderRow={renderItem} /> : null}
    </>
  ), [loadingMore, renderItem, walletAddress, showFiltered]);

  const ListEmpty = useMemo(() => {
    if (loadError) {
      return (
        <LoadErrorState art="notifications" onRetry={onRefresh} />
      );
    }
    if (searchQuery) {
      return (
        <Text className="text-theme-neutrals-500 text-sm text-center py-16 px-8">
          {t("notifications.searchEmpty", "No notifications match")}
        </Text>
      );
    }
    return (
      <PageEmpty
        icon="notifications"
        title={selectedFilter === "all"
          ? t("notifications.noNotificationsYet")
          : t("notifications.noneForFilter", {
              filter: t(
                TYPE_TABS.find((tab) => tab.key === selectedFilter)?.label || selectedFilter,
              ).toLowerCase(),
            })}
      />
    );
  }, [loadError, selectedFilter, onRefresh, t, searchQuery]);

  // Opened cold from a push there may be nothing under the drawer to return to.
  const closeDrawer = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
    else navigation.navigate(ScreenNames.Root);
  }, [navigation]);

  // Header with mark all read button
  const hasUnread = filteredNotifications.some((n) => !n.read) || reminderAlerts > 0;
  const showLoading = loading;

  // A drawer over the screen it was opened from, as phone web's bell drawer:
  // no handle, no back or close button. It opens full; a pull on the list
  // refreshes it and a pull on the header closes it (Requests board: pulling
  // to refresh used to close the drawer instead).
  const drawerRefresh = useMemo(() => ({ refreshing, onRefresh }), [refreshing, onRefresh]);
  // Beside the tabs, a line sits midway between the last icon and the first tab.
  const toolbar = (
    <View style={{ flexDirection: 'row', alignItems: 'center', ...(toolsBesideTitle ? null : { borderRightWidth: 1, borderRightColor: '#ffffff24', marginRight: 11 }) }}>
      <TouchableOpacity
        onPress={() => {
          setQuickSettingsMounted(true);
          setQuickSettingsOpen(true);
        }}
        accessibilityRole="button"
        accessibilityLabel={t('notifications.settings')}
        style={toolbarButton}
        hitSlop={{ top: 4, bottom: 4 }}
      >
        <Icon name="SlidersHorizontal" size={17} color={toolbarInk} />
      </TouchableOpacity>
      <TouchableOpacity
        onPress={() => setSearch('')}
        accessibilityRole="button"
        accessibilityLabel={t("notifications.searchPlaceholder", "Search notifications")}
        style={toolbarButton}
        hitSlop={{ top: 4, bottom: 4 }}
      >
        <Icon name="Search" size={17} color={toolbarInk} />
      </TouchableOpacity>
      <TouchableOpacity
        onPress={handleMarkAllRead}
        disabled={!hasUnread}
        accessibilityRole="button"
        accessibilityLabel={t('notifications.markAllRead')}
        accessibilityState={{ disabled: !hasUnread }}
        style={[toolbarButton, { opacity: hasUnread ? 1 : 0.45 }]}
        hitSlop={{ top: 4, bottom: 4 }}
      >
        <Icon name="CheckCheck" size={17} color={toolbarInk} />
      </TouchableOpacity>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={t('notifications.select', 'Select')}
        disabled={!selectableIds.length}
        style={[toolbarButton, { opacity: selectableIds.length ? 1 : 0.45 }]}
        onPress={() => setSelection(new Set())}
      >
        <Icon name="LayoutList" size={17} color={toolbarInk} />
      </TouchableOpacity>
    </View>
  );
  return (
    <PageDrawer
      onClose={closeDrawer}
      refresh={drawerRefresh}
      grab={
        <ScreenHeader
          icon="notifications"
          onSheet
          onBackPress={closeDrawer}
          title={t("notifications.title")}
          // A page with its title on a line of its own keeps the tools beside
          // it, so the tabs get the whole next line.
          rightContent={toolsBesideTitle && !selection && search === null ? toolbar : undefined}
          pillLine={search !== null && !selection ? (
            <NotificationSearchLine
              value={search}
              onChange={setSearch}
              onClose={() => setSearch(null)}
              placeholder={t("notifications.searchPlaceholder", "Search notifications")}
              closeLabel={t("notifications.searchClose", "Close search")}
            />
          ) : undefined}
          tabsUnderTitle={wordedTabs && !selection}
          tabs={selection ? (
            // One line that fits the 36pt pill row. It used to wrap onto a
            // second line on a 390pt iPhone and the pill clipped both
            // (Requests 8095b1ac): Cancel is now the X key and labels shrink.
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6, height: 36, paddingRight: 4 }}>
              <PrimaryButton neutral compact size="icon" icon="X" hitSlop={4} disabled={isDeleting}
                title={t('common.cancel', 'Cancel')} onPress={() => setSelection(null)} />
              <PrimaryButton neutral compact hitSlop={4} disabled={isDeleting || !selectableIds.length}
                title={allShownSelected ? t('notifications.deselectAll', 'Deselect all') : t('notifications.selectAllShown', 'Select all shown')}
                onPress={() => setSelection(new Set(allShownSelected ? [] : selectableIds))} />
              <PrimaryButton compact hitSlop={4} disabled={!selectedIds.length && !deleteAllMode} loading={isDeleting || clearingAll}
                title={deleteAllMode
                  ? t('notifications.clearAllAction', 'Clear all')
                  : selectedIds.length
                  ? t('notifications.deleteSelection', { selected: formatCount(selectedIds.length), defaultValue: 'Delete ({{selected}})' })
                  : t('common.delete', 'Delete')}
                onPress={() => deleteAllMode ? requestClearAllFromSelection() : void deleteSelected()} />
            </View>
          ) : (
            <TypeTabs
              selected={selectedFilter}
              onSelect={handleFilterChange}
              counts={tabCounts}
              activityCounts={tabCounts}
              words={wordedTabs}
              actions={
                toolsBesideTitle ? null : toolbar
              }
            />
          )}
        />
      }
    >
      
      {!selection && walletAddress && search === null ? (
        <InviteCodeClaimCard style={{ marginHorizontal: 12, marginBottom: 8 }} />
      ) : null}
      {!selection && walletAddress && search === null && selectedFilter === "all" ? (
        <CreatorTipCard key={`tip-${walletAddress}`} wallet={walletAddress} />
      ) : null}
      {showLoading ? (
        <FlatList
          data={skeletonData}
          keyExtractor={(item) => item.key}
          renderItem={renderSkeleton}
          renderScrollComponent={renderDrawerScroll}
          showsVerticalScrollIndicator={false}
        />
      ) : search !== null ? (
        // Searching: a plain list. FlashList kept the rows' old offsets when
        // the data shrank to a few matches, leaving gaps between them.
        <FlatList
          data={filteredNotifications}
          keyExtractor={keyExtractor}
          renderItem={wallRows(renderItem, "notifications")}
          contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }}
          renderScrollComponent={renderDrawerScroll}
          onScroll={rowTap.noteScroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          ListEmptyComponent={ListEmpty}
          showsVerticalScrollIndicator={false}
        />
      ) : (
        <FlashList
          data={filteredNotifications}
          keyExtractor={keyExtractor}
          renderItem={wallRows(renderItem, "notifications")}
          // Rows with a day heading above them are taller; keep them in their own pool.
          getItemType={rowTypeOf}
          contentContainerStyle={{ paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }}
          // Pull to refresh comes from the drawer (see PageDrawer `refresh`).
          renderScrollComponent={PageDrawerScrollView}
          onScroll={rowTap.noteScroll}
          // Replying in a row: the first tap on send sends, not just closes the keyboard.
          keyboardShouldPersistTaps="handled"
          onEndReached={onLoadMore}
          onViewableItemsChanged={trackVisibleRows}
          onScrollBeginDrag={startReading}
          drawDistance={250}
          onEndReachedThreshold={reading ? FEED_PAGE_LEAD : 1.5}
          // A FlatList here mounted a fresh batch of rows on most frames of a
          // fling and kept nine screens of them alive, so about 1 in 3 frames
          // missed on a Galaxy S24+. FlashList reuses the rows it already has.
          ListHeaderComponent={ForLater}
          ListFooterComponent={ListFooter}
          // Everything is in For later: no "nothing yet" under it.
          ListEmptyComponent={forLater.length && !loadError ? null : ListEmpty}
          showsVerticalScrollIndicator={false}
        />
      )}
      <DeHubRefreshMark refreshing={refreshing} />
      <ThumbReadButton show={hasUnread && !selection} top={insets.top + 64} bottom={insets.bottom + TAB_BAR_CONTENT_INSET} onPress={handleMarkAllRead} />
      {quickSettingsMounted ? <QuickSettingsSheet
        visible={quickSettingsOpen}
        onClose={() => setQuickSettingsOpen(false)}
        onDismiss={handleSettingsDismiss}
        hasUnread={hasUnread}
        canClear={Boolean(walletAddress && !clearingAll && (notifications.length || countsSource.length))}
        onCatchUp={walletAddress ? requestCatchUp : undefined}
        onMarkAllRead={handleMarkAllRead}
        onClearAll={requestClearAll}
        onOpenAllSettings={() => navigation.navigate(ScreenNames.NotificationSettings)}
      /> : null}
      {catchUpMounted && walletAddress ? <NotificationCatchUp
        key={walletAddress}
        wallet={walletAddress}
        open={catchUpOpen}
        onOpenChange={setCatchUpOpen}
        dismissedIds={dismissedIds}
        onOpenNotification={handleNotificationPress}
        onRefresh={onRefresh}
      /> : null}
      {clearConfirmationMounted && <ConfirmModal
        visible={clearConfirmationVisible}
        title={t("notifications.clearAllTitle")}
        description={t("notifications.clearAllDescription")}
        confirmText={t("notifications.clearAllAction")}
        confirmKind="danger"
        confirmIcon="Trash2"
        loading={clearingAll}
        error={clearFailed ? t("notifications.clearAllError") : undefined}
        onConfirm={handleClearAll}
        onCancel={() => { if (!clearingRef.current) setClearConfirmation(null); }}
      />}
    </PageDrawer>
  );
};

export default NotificationScreen;

/**
 * Accept / Decline on a "asked to join your community" row. The row only
 * carries the community's slug, so the id is looked up on the first tap.
 * Approval clears the request. Declining leaves the outcome on the row.
 */
function CommunityRequestActions({ item, viewer, accentFill, accentInk, onAccepted }: {
  onAccepted: () => void;
  item: CustomNotificationItem; viewer: string; accentFill?: string | null; accentInk: string;
}) {
  const { t } = useTranslation();
  const [state, setState] = useState<'idle' | 'busy' | 'declined'>('idle');
  const answer = async (accept: boolean) => {
    const slug = item.customReferenceId;
    const target = (item.actorAddress || '').toLowerCase();
    if (!slug || !target || state !== 'idle') return;
    setState('busy');
    try {
      const community = await getCommunityBySlug(slug);
      if (!community) throw new Error('community_not_found');
      if (accept) {
        await approveMember(viewer, community.id, target);
        onAccepted();
      } else {
        await rejectMember(viewer, community.id, target);
        setState('declined');
      }
    } catch (e) {
      log.warn('community request answer failed', e);
      setState('idle');
      toastError(t('common.somethingWentWrong', { defaultValue: 'Something went wrong' }));
    }
  };
  if (state === 'declined') {
    return (
      <Text className="text-theme-neutrals-400" style={{ fontSize: 13, marginTop: 10 }}>
        {t('settings.decline')}
      </Text>
    );
  }
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', marginTop: 10, gap: 8, opacity: state === 'busy' ? 0.6 : 1 }}>
      <TouchableOpacity accessibilityRole="button"
        onPress={() => void answer(true)}
        disabled={state === 'busy'}
        activeOpacity={0.85}
        hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
        className={accentFill ? undefined : 'bg-theme-accent'}
        style={[{ height: 30, flexDirection: 'row', alignItems: 'center', gap: 4, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10 }, accentFill ? { backgroundColor: accentFill } : null]}
      >
        <Icon name="Check" size={13} color={accentInk} />
        <Text style={{ fontSize: 13, fontWeight: '600', color: accentInk }}>{t('settings.accept')}</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button"
        onPress={() => void answer(false)}
        disabled={state === 'busy'}
        activeOpacity={0.85}
        hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
        className="border-theme-neutrals-600"
        style={{ height: 30, flexDirection: 'row', alignItems: 'center', gap: 4, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 10, borderWidth: 1 }}
      >
        <Icon name="X" size={13} color="#F4F4F5" />
        <Text className="text-theme-neutrals-100" style={{ fontSize: 13, fontWeight: '600' }}>{t('settings.decline')}</Text>
      </TouchableOpacity>
    </View>
  );
}
