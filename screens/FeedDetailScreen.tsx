import { MenuViewport } from "../components/Chat/MenuViewport";
import { usePanelScrollEvents } from "../hooks/useFeedScrollLifecycle";
import { useCoAuthorState } from "../libs/coAuthors";
import { CoAuthorInviteCard } from "../components/common/CoAuthorSheet";
import { RouteBusyMark } from '../context/RouteBusyContext';
import { useCommentCount, updateCommentCount } from '../libs/comment-count-store';
import { deliverReply, replyIdOf } from '../libs/reply-delivery';
import ThemePanel from '../components/ui/ThemePanel';
import { useAccountDraftKey, useDraftState } from "../hooks/useDraftState";
import { useKeyboardSwap } from "../hooks/useKeyboardSwap";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { View, Text, FlatList, Pressable, TextInput, TouchableOpacity, ActivityIndicator, Keyboard, Platform, StyleSheet, Alert, Animated, useWindowDimensions, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useRoute, useNavigation, useIsFocused, CommonActions } from "@react-navigation/native";
import { opensWatchPage } from "../libs/immersiveWatch";
import { storedVideoAspect } from "../libs/video-aspect";
import PostFeedNav from "../components/Home/PostFeedNav";
import { FEED_SIDE, FEED_TOP } from "../components/Home/feedLayout";
import { getNFT, type Comment, likeComment, type LikeCommentResult, dislikeComment, type DislikeCommentResult, reactComment, type ReactCommentResult, postComment, editComment, deleteComment, pinComment, hideReply, postImageComment, postGifComment, postAudioComment, postMediaComment, recordCommentViews, setThreadOrder } from "../services/nft.service";
import CommentLikersSheet from "../components/Comments/CommentLikersSheet";
import FeedCard, { resolveContentType } from "../components/Home/FeedCard";
import { FEED_BENTO_RADIUS } from "../libs/feed-image-layout";
import { PostBgLayer, ProfilePostBgArtContext } from "../components/Profile/PostBackground";
import { gridTileKind } from "../components/Profile/ProfileGridTile";
import { seenPercent, useReadTime } from "../libs/read-time";
import { useAuthorPostBg } from "../components/Profile/useAuthorPostBg";
import { authorThreadFirst, byThreadOrder, isAuthorThreadRoot, selectAuthorThreadIds } from "../libs/author-thread";
import AuthorThreadBlock from "../components/Comments/AuthorThreadBlock";
import { CommentBottomSheet, CommentItem } from "../components/Comments";
import { takePendingFeedComments } from "../libs/feedPostHost";
import type { TranslateToggle } from "../components/ui/TranslateButton";
import CommentMenuHost, { useCommentMenu } from "../components/Comments/CommentMenuHost";
import { useHoldLift } from "../components/ui/HoldSheet";
import Reanimated, { LinearTransition, runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { DrawerOpenOverride, useDrawerActions } from "../context/DrawerContext";
import CommentMediaPreview from "../components/Comments/CommentMediaPreview";
import CommentTabRow, { type CommentSort } from "../components/Comments/CommentTabRow";
import { readCommentSort, saveCommentSort } from "../libs/comment-sort-pref";
import { COMPOSER } from "../components/Comments/composerLayout";
import { useGrowingTextInput } from "../hooks/useGrowingTextInput";
import type { MediaAttachment } from "../components/Comments/CommentMediaPreview";
import { useVoiceRecorder, VoiceNoteRecordingOverlay } from "../components/Comments/VoiceNoteRecorder";
import type { VoiceNoteResult } from "../components/Comments/VoiceNoteRecorder";
import { useVoiceReplyLimit } from "../hooks/useVoiceReplyLimit";
import { useKeepScreenOn } from "../libs/keepAwake";
import { dropReplyMention } from "../libs/reply-mention";
import GifPicker from "../components/DM/GifPicker";
import { gifAttachment } from "../libs/gif-attachment";
import WhenOpened from "../components/ui/WhenOpened";
import EmojiSheet from "../components/Upload/EmojiSheet";
import GlassTipSheet from "../components/Tip/GlassTipSheet";
import ReportModal from "../components/common/ReportModal";
import Avatar from "../components/common/Avatar";
import MentionSuggestions from "../components/common/MentionSuggestions";
import CommentsSkeleton from "../components/Feed/CommentsSkeleton";
import Icon from "../components/ui/Icon";
import { BannedAccountNotice } from "../components/common/BannedAccountNotice";
import { useBannedAccount } from "../hooks/useBannedAccount";
import { useKidsMode } from "../hooks/useKidsMode";
import { useUser, useAuthActions } from "../context/AuthContext";
import { useKeyboardLift } from "../hooks/useKeyboardLayout";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";
import { useRestOnTabBar } from "../hooks/useRestOnTabBar";
import { useSelfLiftingComposer } from "../hooks/useComposerKeyboard";
import { useMentions } from "../hooks/useMentions";
import { useCommentTipTotals } from "../hooks/useCommentTipTotals";
import { ProfileOpenOverride, useUserProfileSheet } from "../context/UserProfileSheetContext";
import type { UnifiedFeedItem } from "../services/feed.unified.service";
import { getAvatarUrl, toastError, toastSuccess } from "../libs";
import { selfBadgeFields } from "../libs/misc";
import { getFileName, guessMime } from "../libs/assets.util";
import { useCommentAttachPicker } from "../components/Comments/useCommentAttachPicker";
import {
  loadCommentDraft,
  saveCommentDraft,
  clearCommentDraft,
} from "../libs/comment-draft-cache";
import { theme } from "../theme";
import { collapsedReplyIds } from "../libs/comment-preview";
import { ScreenNames } from "../navigation/ScreenNames";
import type { PostReaction } from "../libs/reactions";
import PostDetailContinuation from "../components/Advertising/PostDetailContinuation";
import { createDrawGate } from "../libs/drawGate";
import { createSectionPlace } from "../libs/sectionPlace";
import { DarkRoomProvider, useAppTheme } from "../context/ThemeContext";
import { MINIMAL_TAB_LINE, minimalPage } from "../theme/minimal";
import { FrostAt, SheetFrost } from "../components/theme/CardFrost";
import { peekPostDetailSeed, postWarmKey, takeWarmRequest } from "../libs/navPrefetch";
import { useTransitionSettled } from "../hooks/useTransitionSettled";
import CommentsStageHeader from "../components/Comments/CommentsStageHeader";
import PostStageMiniPlayer, { MINI_PLAYER_HEIGHT } from "../components/Home/PostStageMiniPlayer";
import { useStageBack } from "../components/Home/PostStage";
import FrostedPill from "../components/ui/FrostedPill";
import { androidFrostSupported, FrostedContent } from "../components/ui/FrostedBackdrop";
import { peekProfileFeedOrigin } from "../libs/profileFeedOrigin";
import { POST_STAGE_MAX_WIDTH, PostCreatorPlaceholder, usePostPageLogo } from "../components/Home/PostPageOpening";
import EarnNftStrip from "../components/Earn/EarnNft";
import { focusWithKeys } from "../libs/focusWithKeys";
import { formatVideoTime, useVideoTimeTag } from "../libs/videoTimeTag";
import { commentTime } from "../libs/video-comment-time";
import { PAGE_LEAD } from "../libs/pageLead";
import { wallRows } from "../components/common/RowWall";

// Minimal composer field: still reads as an input, but by outline alone.
const MINIMAL_INPUT_LINE = "rgba(255,255,255,0.10)";
// Tools inside the comment box: no tile of their own, only Send is filled.
const BARE_TOOL = { width: 36, height: 36, borderRadius: 10, alignItems: "center" as const, justifyContent: "center" as const };
// The box and its tool row ease to each new height as lines are added.
const COMPOSER_GROW = LinearTransition.duration(160);

/** A comment plus how deep it sits in the thread (0 = top-level, 1 = direct reply, …). */
type ThreadedComment = Comment & { depth: number };
const EMPTY_COMMENTS: ThreadedComment[] = [];
const commentKey = (c: ThreadedComment) => String(c.id);
/** "More posts" is drawn this many screens ahead of what the reader can see. */
const MORE_POSTS_AHEAD = 1.5;
/** The same once the reader is moving: one hard flick covers three to five screens. */
const MORE_POSTS_AHEAD_MOVING = 4;


/**
 * Reorders whole threads (a root and every reply under it) and, with a query,
 * keeps only the threads where some row matches. The post author's straight
 * comments always lead, oldest first, like an X thread. Recent is the order the
 * server sent — tagged people's replies, pins, anchors, tips and creator
 * answers already on top — so it is left alone; Oldest and Liked re-sort the
 * rest under the tagged and pinned roots,
 * which holds the top whichever way the reader sorts, as on web.
 */
function orderThreads(rows: ThreadedComment[], sort: CommentSort, query: string, author?: string): ThreadedComment[] {
  const q = query.trim().toLowerCase();
  const hasAuthorThread = rows.some((c) => c.depth === 0 && isAuthorThreadRoot(c, author));
  if (sort === "recent" && !q && !hasAuthorThread) return rows;
  const threads: ThreadedComment[][] = [];
  rows.forEach((c) => {
    if (c.depth === 0 || !threads.length) threads.push([c]);
    else threads[threads.length - 1].push(c);
  });
  const matches = (c: ThreadedComment) => {
    const u = c.user;
    return [c.content, u?.username, u?.displayName].some((v) => typeof v === "string" && v.toLowerCase().includes(q));
  };
  const kept = q ? threads.filter((t) => t.some(matches)) : threads;
  if (sort !== "recent") {
    const time = (c: ThreadedComment) => new Date(c.createdAt).getTime() || 0;
    kept.sort((a, b) => {
      // What the people the post tags wrote leads whichever way the reader
      // sorts, as the server orders Recent and as on web.
      const tagged = Number(!!b[0].taggedReplied) - Number(!!a[0].taggedReplied);
      if (tagged) return tagged;
      const pinned = Number(!!b[0].isPinned) - Number(!!a[0].isPinned);
      if (pinned) return pinned;
      return sort === "liked" ? (b[0].likeCount ?? 0) - (a[0].likeCount ?? 0) : time(a[0]) - time(b[0]);
    });
  }
  // The author's own thread leads whichever way the reader sorts, oldest first.
  const byRoot = new Map(kept.map((t) => [t[0], t]));
  return authorThreadFirst(kept.map((t) => t[0]), author).flatMap((root) => byRoot.get(root) ?? []);
}

// Threading is unbounded — the server accepts a reply to a reply at any depth.
// Nesting is NOT drawn as indentation: every reply sits flush with its parent
// and the thread line through the avatars carries the relationship, so a deep
// chain costs no width.
/** How many replies a thread shows before it needs a tap to open up. */
const REPLIES_SHOWN_COLLAPSED = 1;

/** Post types that open immersive: media edge to edge at the top, no top bar. */
const IMMERSIVE_TYPES = new Set<ReturnType<typeof resolveContentType>>(["video", "short", "image"]);

// Rows are px-8, the avatar is 32 wide and CommentItem pads it 10 from the top,
// so the line runs at x = 32 + 16 and the avatar's centre sits at y = 26.
const styles = StyleSheet.create({
  postBgHost: { borderRadius: FEED_BENTO_RADIUS, overflow: "hidden" },
  // The flat text post spans the screen; on a backdrop it gets the feed's gutter.
  postBgHostFlat: { marginHorizontal: 8, marginTop: 4 },
  postBgVeil: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.6)" },
});

const threadLineStyles = StyleSheet.create({
  above: { position: "absolute", left: 48, top: 0, height: 26, width: 1, backgroundColor: "rgba(255,255,255,0.2)" },
  below: { position: "absolute", left: 48, top: 26, bottom: 0, width: 1, backgroundColor: "rgba(255,255,255,0.2)" },
});

export default function FeedDetailScreen() {
  const user = useUser();
  const route = useRoute<any>();
  const content = <FeedDetailContent key={`${user?.walletAddress || user?.address || 'guest'}:${route.params?.tokenId ?? route.params?.id ?? route.params?.postId ?? route.params?.videoId ?? route.params?.nft?.tokenId ?? route.params?.nft?.id}`} />;
  const arrived = route.params?.inPlace ? <ArrivedInPlace /> : null;
  if (Platform.OS === "ios" && route.params?.overDrawer) {
    return <OverDrawerProfileOpen>{arrived}{content}</OverDrawerProfileOpen>;
  }
  return (
    <>
      {arrived}
      {Platform.OS === "ios" && (route.params?.profileAfterDrawer?.id || route.params?.menuAfterDrawer) && <OpenProfileAfterDrawer />}
      {content}
    </>
  );
}

/** The post is up: leaving it moves like leaving any other page again. */
function ArrivedInPlace() {
  const navigation = useNavigation<any>();
  const settled = useTransitionSettled();
  useEffect(() => { if (settled) navigation.setParams({ inPlace: undefined }); }, [settled, navigation]);
  return null;
}

function OpenProfileAfterDrawer() {
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const { showUserProfile } = useUserProfileSheet();
  const { openDrawer } = useDrawerActions();
  const focused = useIsFocused();
  const settled = useTransitionSettled();
  const opened = useRef(false);
  const profile = route.params?.profileAfterDrawer;
  const menu = !!route.params?.menuAfterDrawer;

  useEffect(() => {
    if (!focused || !settled || opened.current || (!profile?.id && !menu)) return;
    opened.current = true;
    navigation.setParams({ profileAfterDrawer: undefined, menuAfterDrawer: undefined });
    if (profile?.id) showUserProfile(profile.id, profile.options);
    else openDrawer();
  }, [focused, settled, profile, menu, navigation, showUserProfile, openDrawer]);

  return null;
}

/**
 * A post opened from the notifications drawer on iPhone is a native modal on
 * top of the drawer's own modal, and the profile sheet (a Modal at the app's
 * root) can't present over them: tapping a commenter or the author did
 * nothing, and on Back the screen went black for seconds before the profile
 * finally showed (Requests board). So a name tapped here first turns the post
 * into an ordinary page (drawer and modal gone, same post, same params) and
 * then opens the profile over it, as everywhere else. Back from the profile
 * returns to the post.
 */
function OverDrawerProfileOpen({ children }: { children: React.ReactNode }) {
  const route = useRoute<any>();
  const navigation = useNavigation<any>();
  const leftRef = useRef(false);
  const leaveModal = useCallback((after: Record<string, unknown>) => {
    if (leftRef.current) return;
    leftRef.current = true;
    Keyboard.dismiss();
    const { overDrawer: _drop, ...params } = route.params ?? {};
    navigation.dispatch((state: any) => {
      const postIndex = state.routes.findIndex((entry: any) => entry.key === route.key);
      if (postIndex !== state.index || postIndex < 0) {
        leftRef.current = false;
        return CommonActions.reset(state);
      }
      const drawerIndex = postIndex - 1;
      const routes = state.routes.filter((_: unknown, index: number) =>
        index !== postIndex &&
        // The drawer, or the Moments viewer the post was opened from.
        !(index === drawerIndex && (state.routes[index]?.name === ScreenNames.Notifications
          || state.routes[index]?.name === ScreenNames.StoryViewer)),
      );
      return CommonActions.reset({
        ...state,
        routes: [...routes, {
          key: `${route.key}-page`,
          name: ScreenNames.FeedDetail,
          params: { ...params, ...after },
        }],
        index: routes.length,
      });
    });
  }, [navigation, route.key, route.params]);
  const open = useCallback((id: string, opts?: { initialHeightPct?: number; source?: string }) => {
    leaveModal({ profileAfterDrawer: { id, options: opts } });
  }, [leaveModal]);
  // The avatar's menu lives at the app's root too: same move, then the menu.
  const openMenu = useCallback(() => leaveModal({ menuAfterDrawer: true }), [leaveModal]);
  return (
    <DrawerOpenOverride openDrawer={openMenu}>
      <ProfileOpenOverride showUserProfile={open}>
        <EdgeSwipeBack>{children}</EdgeSwipeBack>
      </ProfileOpenOverride>
    </DrawerOpenOverride>
  );
}

/**
 * The post over the notifications drawer is a transparent modal, which has
 * no native swipe-back: only the Back arrow left it. A drag from the left
 * edge slides it away and goes back, like every other page.
 */
function EdgeSwipeBack({ children }: { children: React.ReactNode }) {
  const navigation = useNavigation<any>();
  const { width } = useWindowDimensions();
  const x = useSharedValue(0);
  const goBack = useCallback(() => {
    if (navigation.canGoBack()) navigation.goBack();
  }, [navigation]);
  const pan = useMemo(() => Gesture.Pan()
    .hitSlop({ left: 0, width: 28 })
    .activeOffsetX(12)
    .failOffsetY([-20, 20])
    .onUpdate((e) => {
      x.value = Math.max(0, e.translationX);
    })
    .onEnd((e) => {
      if (e.translationX > width * 0.35 || e.velocityX > 700) {
        x.value = withTiming(width, { duration: 180 }, (done) => {
          if (done) runOnJS(goBack)();
        });
      } else {
        x.value = withSpring(0, { damping: 22, stiffness: 260 });
      }
    }), [goBack, width, x]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: x.value }] }));
  return (
    <GestureDetector gesture={pan}>
      <Reanimated.View style={[{ flex: 1 }, style]}>{children}</Reanimated.View>
    </GestureDetector>
  );
}

type EmbeddedProps = {
  /** Home's in-place post: the post to show, read instead of route params. */
  embeddedTokenId?: string;
  /** Leaves the in-place post (Home's pill Back). */
  onEmbeddedClose?: () => void;
  /** Room kept under the composer for Home's tab bar. */
  bottomInset?: number;
};

/**
 * The post page inside Home on phones: Home's logo bar and pill stay where
 * they are above it, so it draws neither, nor the back icon or mini player.
 */
export function FeedDetailEmbedded({ tokenId, onClose, bottomInset }: { tokenId: string; onClose: () => void; bottomInset?: number }) {
  const user = useUser();
  return (
    <FeedDetailContent
      key={`${user?.walletAddress || user?.address || 'guest'}:${tokenId}`}
      embeddedTokenId={tokenId}
      onEmbeddedClose={onClose}
      bottomInset={bottomInset}
    />
  );
}

function FeedDetailContent({ embeddedTokenId, onEmbeddedClose, bottomInset: embeddedBottomInset = 0 }: EmbeddedProps = {}) {
  const embedded = embeddedTokenId != null;
  const { t } = useTranslation();
  const { isMinimal, isLight, skin, theme: themeName } = useAppTheme();
  const island = themeName === "immersive" && !skin;
  const { width: windowWidth } = useWindowDimensions();
  const stageLayout = windowWidth < POST_STAGE_MAX_WIDTH;
  const withLogo = usePostPageLogo();
  const route = useRoute<any>();
  // A pushed post page has the app-wide bottom bar floating over it, so the
  // comment box and the list's end sit above the bar the same way they do
  // inside Home. (The bar stands down while the keyboard is up.) A post opened
  // over the notifications on iPhone covers that bar, so it keeps no room for it.
  const overBar = !embedded && Platform.OS === "ios" && !!route?.params?.overDrawer;
  const bottomInset = embedded ? embeddedBottomInset : overBar ? 0 : TAB_BAR_CONTENT_INSET;
  const navigation = useNavigation<any>();
  
  // Get params - tokenId and optional commentId for highlighting
  const tokenId: number | string | undefined = embedded ? embeddedTokenId :
    route?.params?.tokenId ??
    route?.params?.id ??
    route?.params?.postId ??
    route?.params?.videoId ??
    route?.params?.nft?.tokenId ??
    route?.params?.nft?.id;
  const commentIdParam: number | string | undefined = embedded ? undefined : route?.params?.commentId ?? route?.params?.c;
  /**
   * The comment this screen was opened FOR, as a string, for the life of the
   * screen. The row is never lit up: landing on it is the whole signal. (A
   * timed highlight used to take a linked reply out of the list with it when
   * it expired, because the collapse rule read the highlight.)
   */
  const focusCommentId = commentIdParam != null ? String(commentIdParam) : undefined;
  // Opened over the notifications drawer, iOS presents this page as a modal of
  // its own, outside the app's safe area frame: the top pill then sat under
  // the status bar, where a tap on Back never lands, and with no swipe back on
  // a modal a post that was gone left no way out. The page keeps clear of the
  // status bar and the home bar itself there.
  const safeInsets = useSafeAreaInsets();
  const ownSafeArea = overBar;
  // The posts run on under the home indicator; only the comment box keeps
  // clear of it. Padding the page instead cut the list off in a hard line just
  // below the box.
  const homeIndicator = ownSafeArea ? safeInsets.bottom : 0;
  // At rest the box sits just over the home indicator's own line rather than
  // over the whole safe area, which left a wide empty band under it.
  const restingGap = homeIndicator > 0 ? Math.max(homeIndicator - 14, 8) : 0;

  const user = useUser();
  const viewerWallet = (user?.address || user?.walletAddress || "").toLowerCase();
  const { requireAuth } = useAuthActions();
  const address = useMemo(() => user?.walletAddress || user?.address || undefined, [user?.walletAddress, user?.address]);

  const [loading, setLoading] = useState(true);
  const [privateError, setPrivateError] = useState(false);
  // Why the last fetch failed, when it did and the account isn't private
  // (that has its own notice): a 404 or 410 means the post is gone, anything
  // else is worth a retry. Without this the list said "No comments yet" — a
  // thread that failed to arrive read as one nobody had written in.
  const [loadError, setLoadError] = useState<"notFound" | "failed" | null>(null);
  // The card that was tapped, when there was one: the post paints on the first
  // frame and the fetch below only brings the comments and fresh counts.
  const [item, setItem] = useState<UnifiedFeedItem | null>(() =>
    peekPostDetailSeed<UnifiedFeedItem>(tokenId),
  );
  // The ad and the more-posts list under the comments are up to seven more
  // feed cards; mounting them in the first render held the push back.
  const transitionSettled = useTransitionSettled();
  // Android's blur target drops its children the moment the page is popped, so
  // the post emptied first and a blank page then faded out. Once it has
  // arrived, a post page leaves in one step instead.
  useEffect(() => {
    if (embeddedTokenId != null || !transitionSettled || !androidFrostSupported) return;
    navigation.setOptions({ animation: "none" });
  }, [embeddedTokenId, transitionSettled, navigation]);
  // A post seeded from the tapped card keeps that card through the push. The
  // fresh copy from the fetch (new counts, same post) used to land mid-slide
  // and rebuild the whole card under the animation; it now swaps in once the
  // slide is over, together with the comments.
  const restReady = transitionSettled || embedded;
  const restReadyRef = useRef(restReady);
  restReadyRef.current = restReady;
  const hasItemRef = useRef(item != null);
  hasItemRef.current = item != null;
  const pendingItemRef = useRef<UnifiedFeedItem | null>(null);
  useEffect(() => {
    if (!restReady || !pendingItemRef.current) return;
    const next = pendingItemRef.current;
    pendingItemRef.current = null;
    setItem(next);
  }, [restReady]);
  const displayCommentCount = useCommentCount(tokenId, item?.commentCount ?? 0);
  const [comments, setComments] = useState<ThreadedComment[]>([]);
  // Whatever was left unsent last time, restored whole: the text and the reply
  // it was aimed at. Backing out of this screen is the commonest way to lose a
  // comment, and it took the text with it before this.
  const draftKey = useAccountDraftKey(tokenId == null ? null : `comment:${tokenId}`);
  const [restoredDraft] = useState(() => draftKey ? loadCommentDraft(draftKey) : null);
  const [replyTo, setReplyTo] = useDraftState<ThreadedComment | null>(`comment:${tokenId}:reply`, () =>
    restoredDraft?.parentId == null
      ? null
      : ({
          id: restoredDraft.parentId,
          content: "",
          createdAt: new Date(restoredDraft.updatedAt).toISOString(),
          likeCount: 0,
          depth: 0,
          user: { username: restoredDraft.parentUsername },
        } as unknown as ThreadedComment),
  );
  const [editingComment, setEditingComment] = useState<Comment | null>(null);
  const [inputText, setInputText] = useDraftState(editingComment ? `comment:${tokenId}:edit:${editingComment.id}` : `comment:${tokenId}:text`, editingComment?.content ?? restoredDraft?.text ?? "");
  const growingInput = useGrowingTextInput(inputText, 20, 100);
  const mentions = useMentions(inputText, setInputText);
  const [posting, setPosting] = useState(false);
  /** Root comment ids whose full reply thread the reader has opened. */
  const [expandedThreads, setExpandedThreads] = useState<Set<string>>(() => new Set());
  // The comment tab row, laid out the way web's post page has it: replies,
  // quotes, reposts, search and a sort that cycles Recent, Oldest and Liked.
  // Opens in the order the reader last picked on this device (Requests ff357def).
  const [commentSort, setCommentSortState] = useState<CommentSort>(readCommentSort);
  const setCommentSort = useCallback((next: CommentSort) => {
    saveCommentSort(next);
    setCommentSortState(next);
  }, []);
  const [commentSearchOpen, setCommentSearchOpen] = useState(false);
  const [commentQuery, setCommentQuery] = useDraftState(`comment:${tokenId}:search`, "");
  /**
   * Arriving from a notification shows the linked thread on its own until the
   * reader asks for the rest. A post with two hundred comments has none of them
   * to do with why they tapped, and rendering all of them is what made the tap
   * feel like it landed nowhere.
   */
  const [showAllThreads, setShowAllThreads] = useState(!focusCommentId);
  useEffect(() => {
    setShowAllThreads(!focusCommentId);
  }, [focusCommentId]);

  // Media attachment state. A GIF is a hosted URL, so it is the one attachment
  // a draft can carry; an image or voice note is a local file URI.
  const [mediaAttachment, setMediaAttachment] = useState<MediaAttachment | null>(
    restoredDraft?.gifUrl ? { type: "gif", url: restoredDraft.gifUrl } : null,
  );
  const [mediaPosting, setMediaPosting] = useState(false);
  const [gifPickerVisible, setGifPickerVisible] = useState(false);
  const [emojiPickerVisible, setEmojiPickerVisible] = useState(false);

  // Persist the composer on every keystroke, GIF and change of reply target.
  // One entry per post, and an edit — which borrows the same box for text that
  // belongs to an existing comment — must not overwrite the draft underneath.
  useEffect(() => {
    if (!draftKey || editingComment) return;
    saveCommentDraft(draftKey, {
      text: inputText,
      parentId: replyTo ? Number(replyTo.id) : undefined,
      parentUsername: replyTo?.user?.displayName || replyTo?.user?.username,
      gifUrl: mediaAttachment?.type === "gif" ? mediaAttachment.url : undefined,
    });
  }, [draftKey, inputText, replyTo, mediaAttachment, editingComment]);

  const holdLift = useHoldLift();
  const commentMenu = useCommentMenu(holdLift.measure);
  const handleCommentLongPress = commentMenu.open;
  // The comment whose Report row was picked; the sheet is aimed at it.
  const [reportTarget, setReportTarget] = useState<Comment | null>(null);

  // Tip-a-comment state + per-comment totals from tip_records
  const [tipComment, setTipComment] = useState<Comment | null>(null);
  const openTipComment = useCallback((target: Comment) => requireAuth(() => setTipComment(target)), [requireAuth]);
  // Author-only who-liked list, opened from an own comment's like button.
  const [likersCommentId, setLikersCommentId] = useState<number | null>(null);
  // Every comment tip on this post, in one query, plus the five best-tipped
  // ids — which the detail fetch passes on so those comments lead the thread.
  const { totals: tipTotals, bump: bumpTipTotal, topTippedIds, tippers: tipTippers } = useCommentTipTotals(tokenId);

  const inputRef = useRef<TextInput>(null);
  const keyboardSwap = useKeyboardSwap(inputRef);
  // The docked composer only comes up for a Reply or Edit on a comment here,
  // and goes again when it is left empty. The post's own comment button opens
  // the same comments drawer as the home feed.
  const [composerAsked, setComposerAsked] = useState(false);
  // Tapping the time on the post's video starts the reply with that moment,
  // replacing a time already at the front.
  useVideoTimeTag(tokenId, (seconds) => {
    if (editingComment) return;
    const time = formatVideoTime(seconds);
    setInputText((text) => {
      const current = commentTime(text);
      const rest = current ? text.slice(current.label.length).trimStart() : text;
      return `${time} ${rest}`;
    });
    setComposerAsked(true);
    focusWithKeys(() => inputRef.current);
  });
  // A feed card's comment button opens the post with its comments already up.
  const [showCommentSheet, setShowCommentSheet] = useState(() => embedded && tokenId != null && takePendingFeedComments(tokenId));
  // Keyboard height minus the bottom inset the root SafeAreaView already spent
  // — see hooks/useKeyboardLayout.ts.
  const { lift: kbLift } = useKeyboardLift();
  // The composer rides kbLift; keep the screen pan from moving it as well.
  const composerRef = useRef<View>(null);
  useSelfLiftingComposer(composerRef);
  const { showUserProfile } = useUserProfileSheet();

  // The three states in which the composer is replaced by a notice, decided
  // exactly as the comment sheet decides them (CommentSection). This box used
  // to stay live through all three, so people wrote a comment and only learned
  // on Send that the server was never going to take it.
  const commentsDisabled = !!(item as any)?.commentsDisabled;
  const { isKidsMode } = useKidsMode();
  const kidsOnlyThread = !!(item as any)?.forKids && !isKidsMode;
  const { isBanned: accountBanned } = useBannedAccount();

  // User avatar for comment input
  const userAvatarUrl = useMemo(() => 
    user?.avatarImageUrl || user?.avatarUrl || "",
    [user?.avatarImageUrl, user?.avatarUrl]
  );

  // User avatar for input
  const userAvatar = getAvatarUrl(userAvatarUrl);

  // The post's comment button: the comments drawer, as on home.
  const openCommentSheet = useCallback(() => {
    inputRef.current?.blur();
    setShowCommentSheet(true);
  }, []);

  // Voice recording callbacks
  const handleVoiceRecordingComplete = useCallback((result: VoiceNoteResult) => {
    // The text is left alone. An attachment swaps the whole composer for its
    // preview, so anything typed is out of sight either way — and blanking it
    // here threw away a written comment the moment someone recorded a note.
    setMediaAttachment({ type: "audio", uri: result.uri, durationMs: result.durationMs });
  }, []);

  const handleVoiceRecordingCancel = useCallback(() => {}, []);

  // By badge: 30 seconds with none, 5 minutes for the top one. Asked for once a
  // reply is started or the mic is pressed; one that lands mid-take still counts.
  const [voiceUsed, setVoiceUsed] = useState(false);
  const voiceLimitMs = useVoiceReplyLimit(voiceUsed || !!replyTo, user?.walletAddress || user?.address);
  const recorder = useVoiceRecorder({
    onRecordingComplete: handleVoiceRecordingComplete,
    onCancel: handleVoiceRecordingCancel,
    maxDurationMs: voiceLimitMs,
  });
  useKeepScreenOn(recorder.isRecording, "voice-reply");
  const handleStartRecording = useCallback(() => {
    Keyboard.dismiss();
    setVoiceUsed(true);
    recorder.startRecording();
  }, [recorder]);



  const handleOpenGifPicker = useCallback(() => {
    if (!requireAuth) return;
    requireAuth(() => keyboardSwap.swapTo(() => setGifPickerVisible(true)));
  }, [requireAuth, keyboardSwap]);


  const handleGifPicked = useCallback((url: string) => {
    setGifPickerVisible(false);
    // Typed text is kept — see handleVoiceRecordingComplete.
    void gifAttachment(url).then(setMediaAttachment, () => toastError(t("savedGifs.attachFailed")));
    keyboardSwap.restore();
  }, [keyboardSwap, t]);

  const handleCloseGifPicker = useCallback(() => {
    setGifPickerVisible(false);
    keyboardSwap.restore();
  }, [keyboardSwap]);

  const handleOpenEmojiPicker = useCallback(() => {
    keyboardSwap.swapTo(() => setEmojiPickerVisible(true));
  }, [keyboardSwap]);

  // With the keyboard up, the first tap's onPress is swallowed while the
  // keyboard hides (Android and iOS), so the picker needed a second tap. Open
  // on touch-start, like the post button, and ignore the onPress that follows.
  const emojiOpenedOnTouchRef = useRef(false);
  const handleEmojiTouchStart = useCallback(() => {
    emojiOpenedOnTouchRef.current = true;
    setTimeout(() => {
      emojiOpenedOnTouchRef.current = false;
    }, 1500);
    handleOpenEmojiPicker();
  }, [handleOpenEmojiPicker]);
  const handleEmojiPress = useCallback(() => {
    if (emojiOpenedOnTouchRef.current) {
      emojiOpenedOnTouchRef.current = false;
      return;
    }
    handleOpenEmojiPicker();
  }, [handleOpenEmojiPicker]);

  // Emoji selected from picker — appended, not a replacement, so it plays
  // nicely alongside whatever the user has already typed.
  const handleEmojiSelected = useCallback((emoji: string) => {
    setInputText((prev) => prev + emoji);
  }, [setInputText]);

  const handleCloseEmojiPicker = useCallback(() => {
    setEmojiPickerVisible(false);
    keyboardSwap.restore();
  }, [keyboardSwap]);

  // The paperclip holds everything you can add: a photo, video or audio file,
  // a GIF or an emoji. One button in the box instead of three.
  const attachExtras = useMemo(() => [
    { key: "gif", icon: "Film" as const, label: t("comments.addGif"), onPress: handleOpenGifPicker },
    { key: "emoji", icon: "Smile" as const, label: t("comments.addEmoji"), onPress: handleOpenEmojiPicker },
  ], [t, handleOpenGifPicker, handleOpenEmojiPicker]);
  const { openAttachPicker, attachSheet } = useCommentAttachPicker(
    useCallback((media: MediaAttachment) => setMediaAttachment(media), []),
    { extra: attachExtras },
  );
  const handlePickImage = useCallback(async () => {
    if (!requireAuth) return;
    // Typed text is kept — see handleVoiceRecordingComplete.
    requireAuth(async () => openAttachPicker());
  }, [requireAuth, openAttachPicker]);
  // Typing, replying or editing: text on top, tools along the bottom.
  // A photo, GIF or clip sits above the text box so a message can go with it
  // (a voice note keeps its own player row with Send).
  const attachedVisual = !!mediaAttachment && mediaAttachment.type !== "audio" && mediaAttachment.type !== "audiofile";
  const composerOpen = inputText.length > 0 || !!replyTo || !!editingComment || attachedVisual;

  const handleRemoveMedia = useCallback(() => {
    setMediaAttachment(null);
  }, []);

  const inputLift = kbLift;
  const restStyle = useRestOnTabBar(bottomInset, { onHome: embedded, lifted: inputLift > 0 });

  const listBottomPadding = useMemo(() => {
    // The docked Stage composer floats with a margin under it.
    const base = stageLayout ? 104 : 88;
    return base + inputLift + bottomInset + homeIndicator;
  }, [inputLift, stageLayout, bottomInset, homeIndicator]);

  // The composer belongs to the post and its comments. Once the reader is down
  // in "More posts" it slides away, and comes back when they scroll up again.
  // Where that section starts is worked out from the end of the list: it is the
  // last thing in the footer, above only the bottom padding.
  const scrollGeom = useRef({ y: 0, viewport: 0, content: 0, continuation: 0 });
  // Set once the read-time hook below exists; scrolling counts as reading.
  const markReadActiveRef = useRef<() => void>(() => {});
  const stageLayoutRef = useRef(stageLayout);
  stageLayoutRef.current = stageLayout;
  // Where the tab row sits in the list, and whether it has scrolled under the
  // top of the screen — then a pinned copy stands in for it, the way web's
  // post page keeps its tab row stuck under the chrome.
  const tabRowY = useRef(0);
  const [pinTabs, setPinTabs] = useState(false);
  // Stage: where the post's media ends; past it the mini player pins on top.
  const stageAnchorRef = useRef(0);
  const [showMini, setShowMini] = useState(false);
  const [composerHeight, setComposerHeight] = useState(0);
  const [pastComments, setPastComments] = useState(false);
  // The reader is down in the comments (a notification lands here, or they
  // scrolled): the post's own comment button is off screen, so the box comes
  // up to let them add one without scrolling back.
  const [inComments, setInComments] = useState(false);
  const composerSlide = useRef(new Animated.Value(0)).current;
  // "More posts" under the comments is up to seven feed cards. They are drawn
  // as the reader nears them, not all at once behind a post that just opened.
  const morePostsGate = useRef(createDrawGate()).current;
  const [morePostsPlace] = useState(createSectionPlace);
  const [readingDown] = useState(() => createDrawGate(false));
  const updatePastComments = useCallback(() => {
    const g = scrollGeom.current;
    if (g.viewport && g.content) {
      if (g.y > 40) readingDown.set(true);
      const ahead = readingDown.get() ? MORE_POSTS_AHEAD_MOVING : MORE_POSTS_AHEAD;
      morePostsGate.set(g.content - listBottomPadding < g.y + g.viewport * (1 + ahead));
      if (g.continuation) morePostsPlace.set(g.y - (g.content - listBottomPadding - g.continuation), g.viewport);
    }
    const within = g.viewport > 0 && tabRowY.current > 0 && g.y + g.viewport * 0.5 > tabRowY.current;
    setInComments((prev) => (prev === within ? prev : within));
    if (!g.continuation || !g.viewport) return;
    const sectionTop = g.content - listBottomPadding - g.continuation;
    // Past the comments once "More posts" fills the lower half of the screen.
    // A short post that fits on one screen never scrolls, so never hides it.
    const past = g.y > 40 && sectionTop < g.y + g.viewport * 0.5;
    setPastComments((prev) => (prev === past ? prev : past));
  }, [listBottomPadding, morePostsGate, morePostsPlace, readingDown]);
  const handleListScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollGeom.current.y = e.nativeEvent.contentOffset.y;
    markReadActiveRef.current();
    updatePastComments();
    const y = e.nativeEvent.contentOffset.y;
    if (stageLayoutRef.current) {
      const mini = stageAnchorRef.current > 0 && y > stageAnchorRef.current - 8;
      setShowMini((prev) => (prev === mini ? prev : mini));
      return;
    }
    const pin = tabRowY.current > 0 && y > tabRowY.current;
    setPinTabs((prev) => (prev === pin ? prev : pin));
  }, [updatePastComments]);
  const handleListLayout = useCallback((e: LayoutChangeEvent) => {
    scrollGeom.current.viewport = e.nativeEvent.layout.height;
    updatePastComments();
  }, [updatePastComments]);
  /**
   * While a notification landing is settling, every change in the list's
   * height (the post's picture or video taking its real size, a link preview
   * filling in) puts the linked comment straight back where it was meant to
   * be, in the same frame, instead of waiting for the next timed pass. Set by
   * the focus effect below; cleared when the reader drags or it times out.
   */
  const focusRelandRef = useRef<(() => void) | null>(null);
  const handleContentSize = useCallback((_w: number, h: number) => {
    scrollGeom.current.content = h;
    updatePastComments();
    focusRelandRef.current?.();
  }, [updatePastComments]);
  const handleContinuationLayout = useCallback((e: LayoutChangeEvent) => {
    scrollGeom.current.continuation = e.nativeEvent.layout.height;
    updatePastComments();
  }, [updatePastComments]);

  // Fetch feed details and comments
  const fetchData = useCallback(async () => {
    if (tokenId == null) return;
    setLoading(true);
    setLoadError(null);
    try {
      const options = {
        ...(commentIdParam ? { commentId: commentIdParam } : {}),
        topTipped: topTippedIds,
      };
      // A plain open is the request the feed card started on tap — join it.
      // A notification tap warms the comment-anchored read under its own key.
      const warmKey = topTippedIds.length > 0 ? null
        : commentIdParam ? postWarmKey(tokenId, commentIdParam) : postWarmKey(tokenId);
      const res = warmKey
        ? await takeWarmRequest(warmKey, () => getNFT(tokenId, options))
        : await getNFT(tokenId, options);
      const payload = res?.result || res || {};
      
      // console.log("[FeedDetailScreen] fetched data", payload.comments);
      setPrivateError(false);
      setLoadError(null);
      
      // Set the feed item (after the push when the tapped card is already up)
      if (hasItemRef.current && !restReadyRef.current) pendingItemRef.current = payload as UnifiedFeedItem;
      else setItem(payload as UnifiedFeedItem);
      
      // Extract comments — backend now populates a nested `user` object
      // matching the Comment interface (user.username, user.displayName, etc.)
      const rawCommentsRaw: Comment[] = Array.isArray((payload as any)?.comments) ? (payload as any).comments : [];
      
      // Deduplicate by id — the API may return the highlighted comment twice:
      // once unpopulated (user is a plain ObjectId string) at position 0, then
      // again populated in its normal position. Keep the richer version.
      const seenRaw = new Map<string, Comment>();
      for (const c of rawCommentsRaw) {
        const key = String(c?.id);
        const existing = seenRaw.get(key);
        if (!existing) {
          seenRaw.set(key, c);
        } else {
          // Prefer the version where user is a populated object
          const existingUserIsObject = existing.user && typeof existing.user === 'object' && !Array.isArray(existing.user);
          const newUserIsObject = c.user && typeof c.user === 'object' && !Array.isArray(c.user);
          if (!existingUserIsObject && newUserIsObject) {
            seenRaw.set(key, c);
          }
        }
      }
      const rawComments = Array.from(seenRaw.values());
      
      // Flatten into one depth-tagged list. Nesting is unbounded: a reply can
      // carry its own replies, so descendants are emitted recursively instead of
      // as a single tier under each root.
      const byId = new Map<number, Comment>();
      rawComments.forEach((c) => byId.set(Number(c?.id), c));

      // replyIds carries the server's sibling ordering, so read it first;
      // parentId then catches any reply whose parent didn't list it.
      const childrenOf = new Map<number, number[]>();
      const parentOf = new Map<number, number>();
      const link = (childId: number, parentId: number) => {
        if (childId === parentId || parentOf.has(childId) || !byId.has(parentId)) return;
        parentOf.set(childId, parentId);
        const kids = childrenOf.get(parentId);
        if (kids) kids.push(childId);
        else childrenOf.set(parentId, [childId]);
      };
      rawComments.forEach((c) => {
        if (!Array.isArray(c?.replyIds)) return;
        c.replyIds.forEach((rid) => {
          if (byId.has(Number(rid))) link(Number(rid), Number(c.id));
        });
      });
      rawComments.forEach((c) => {
        if (c?.parentId != null) link(Number(c.id), Number(c.parentId));
      });

      const highlightId = commentIdParam ? Number(commentIdParam) : undefined;

      const emitted = new Set<number>();
      const flat: ThreadedComment[] = [];
      const emit = (c: Comment, depth: number) => {
        const cId = Number(c?.id);
        if (emitted.has(cId)) return;
        emitted.add(cId);
        flat.push({ ...c, depth, parentId: parentOf.get(cId) ?? c?.parentId });
        const kids = childrenOf.get(cId);
        if (!kids) return;
        // Lead with the highlighted branch so a notification tap lands on it.
        const ordered =
          highlightId != null && kids.includes(highlightId)
            ? [highlightId, ...kids.filter((k) => k !== highlightId)]
            : kids;
        ordered.forEach((kid) => {
          const child = byId.get(kid);
          if (child) emit(child, depth + 1);
        });
      };

      // If the highlighted comment is nested, walk up to its root and emit that
      // whole thread first, however deep the target sits.
      if (highlightId != null && parentOf.has(highlightId)) {
        let rootId = highlightId;
        const walked = new Set<number>([rootId]);
        while (parentOf.has(rootId)) {
          const next = parentOf.get(rootId)!;
          if (walked.has(next)) break; // malformed cycle
          walked.add(next);
          rootId = next;
        }
        const root = byId.get(rootId);
        if (root) emit(root, 0);
      }

      // Then every remaining root, in the order the API returned them. A reply
      // whose parent fell outside this page counts as a root rather than being
      // dropped — otherwise it would disappear from the thread entirely.
      rawComments.forEach((c) => {
        if (!parentOf.has(Number(c?.id))) emit(c, 0);
      });

      // Safety net: bad data forming a parent cycle would leave no member
      // looking like a root and drop the whole ring. Surface anything the walk
      // never reached as top-level rather than losing it.
      rawComments.forEach((c) => emit(c, 0));

      setComments(flat);

    } catch (e: any) {
      console.error("[FeedDetailScreen] fetchData error", e);
      const msg = e?.message || e?.toString() || '';
      const isPrivate = msg.toLowerCase().includes('private account');
      if (isPrivate) {
        setPrivateError(true);
      } else {
        const status = e?.status;
        setLoadError(status === 404 || status === 410 ? "notFound" : "failed");
      }
      // A post seeded from the feed stays up through a failed fetch; only a
      // private account takes it down. The same goes for comments already on
      // screen: a failed refetch after a pin, edit or delete keeps the thread.
      setItem((prev) => (isPrivate ? null : prev));
      setComments((prev) => (isPrivate ? [] : prev));
    } finally {
      setLoading(false);
    }
    // topTippedIds lands one tick after the first fetch on a thread that has
    // tipped comments — the Supabase read has to resolve first — so those
    // threads fetch twice and settle. Threads with no comment tips, which is
    // nearly all of them, keep the empty list and never refetch. The dep is
    // the joined string, not the array, or a fresh identity every render would
    // refetch forever.
  }, [tokenId, commentIdParam, topTippedIds.join(",")]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const handleUserPress = useCallback(
    (identifier: string) => {
      showUserProfile(identifier, { initialHeightPct: 0.4, source: "comment" });
    },
    [showUserProfile]
  );

  const handleReplyPress = useCallback((cm: Comment) => {
    // Any comment is a valid target, replies included — depth rides along so the
    // optimistic row lands at the right tier.
    setReplyTo(cm as ThreadedComment);
    setEditingComment(null);
    // Aiming a half-written comment at someone must not throw it away.
    // Open the thread you are replying into, so your own reply lands somewhere
    // visible and you can read what you are answering. The root of any reply is
    // the nearest depth-0 row above it.
    const idx = comments.findIndex((c) => String(c.id) === String(cm.id));
    for (let i = idx; i >= 0; i--) {
      if (comments[i].depth === 0) {
        const rootId = String(comments[i].id);
        setExpandedThreads((prev) => prev.has(rootId) ? prev : new Set(prev).add(rootId));
        break;
      }
    }
    setComposerAsked(true);
    focusWithKeys(() => inputRef.current);
  }, [comments, setReplyTo]);

  /**
   * Place a freshly posted comment in the flat list. A reply goes directly under
   * its parent but *after* that parent's existing descendants, which is where the
   * server will put it once the thread refetches.
   */
  const insertThreaded = useCallback(
    (
      prev: ThreadedComment[],
      optimistic: Comment,
      parent: ThreadedComment | null,
    ): ThreadedComment[] => {
      if (!parent) return [{ ...optimistic, depth: 0 }, ...prev];
      const parentIdx = prev.findIndex((c) => c.id === parent.id);
      if (parentIdx === -1) return [...prev, { ...optimistic, depth: (parent.depth ?? 0) + 1 }];
      const parentDepth = prev[parentIdx].depth;
      let insertIdx = parentIdx + 1;
      while (insertIdx < prev.length && prev[insertIdx].depth > parentDepth) insertIdx++;
      const next = [...prev];
      next.splice(insertIdx, 0, { ...optimistic, depth: parentDepth + 1 });
      return next;
    },
    [],
  );

  const handleLikeComment = useCallback(async (commentId: number): Promise<LikeCommentResult | void> => {
    if (!address) return;
    try {
      const result = await likeComment({ commentId });
      return result;
    } catch (e) {
      console.error("[FeedDetailScreen] likeComment error", e);
    }
  }, [address]);

  const handleDislikeComment = useCallback(async (commentId: number): Promise<DislikeCommentResult | void> => {
    if (!address) return;
    try {
      const result = await dislikeComment({ commentId });
      return result;
    } catch (e) {
      console.error("[FeedDetailScreen] dislikeComment error", e);
    }
  }, [address]);

  /** One of the nine, from a comment row's hold-open tray. */
  const handleReactComment = useCallback(
    async (commentId: number, reaction: PostReaction): Promise<ReactCommentResult | void> => {
      if (!address) return;
      try {
        return await reactComment({ commentId, reaction });
      } catch (e) {
        console.error("[FeedDetailScreen] reactComment error", e);
      }
    },
    [address],
  );

  // Report somebody else's comment — from the menu or a screen-reader action.
  const handleReportComment = useCallback((target: Comment) => {
    if (!requireAuth) return;
    requireAuth(() => setReportTarget(target));
  }, [requireAuth]);

  /** This thread is the viewer's own post, which is what a pin needs. */
  const isOwnThread = useMemo(() => {
    const minter = (item?.minter || (item as any)?.minterUser?.address || "").toLowerCase();
    return !!address && !!minter && minter === address.toLowerCase();
  }, [item, address]);

  // Text and photo posts: time on this screen and how far down the post the
  // reader got, for the creator's Post Info. Never the creator's own visits.
  const screenFocused = useIsFocused();
  const readKind = item && !(item as any).isRepost ? gridTileKind(item) : null;
  const readTracked = screenFocused && !isOwnThread && (readKind === "text" || readKind === "photo" || readKind === "article");
  const markReadActive = useReadTime(item?.tokenId ?? tokenId, readTracked, () => {
    const g = scrollGeom.current;
    // The post ends where the comment tabs start; with no comments, where
    // "More posts" starts.
    const bodyEnd = tabRowY.current > 0
      ? tabRowY.current
      : g.content > 0 ? g.content - listBottomPadding - g.continuation : 0;
    return seenPercent(g.y, g.viewport, bodyEnd);
  });
  markReadActiveRef.current = markReadActive;

  /**
   * Pin a comment to the top of your own thread, or take the pin off.
   *
   * One per post, so the optimistic patch clears the flag on every other row
   * rather than only setting it here — otherwise the comment that held the pin
   * a moment ago keeps its badge until the refetch lands.
   */
  const handlePinComment = useCallback(async (comment: Comment) => {
    const id = comment.id;
    if (id == null) return;
    const wasPinned = comment.isPinned === true;
    setComments((prev) =>
      prev.map((c) => ({ ...c, isPinned: !wasPinned && Number(c.id) === Number(id) })),
    );
    try {
      const res = await pinComment(id);
      toastSuccess(res.pinned ? t("comments.pinnedToast") : t("comments.unpinnedToast"));
    } catch (error: any) {
      toastError(error?.message || t("comments.pinFailed"));
    }
    // Either way the server is the authority on what is pinned and in what
    // order — the optimistic patch cleared the flag on every other row, so
    // there is nothing local left to undo a failure from.
    await fetchData();
  }, [fetchData, t]);

  /** Hide somebody's reply on your own post, or bring it back. Faded for you at once. */
  const handleHideReply = useCallback(async (comment: Comment) => {
    const id = comment.id;
    if (id == null) return;
    const wasHidden = comment.hiddenByCreator === true;
    setComments(prev => prev.map(c => (Number(c.id) === Number(id) ? { ...c, hiddenByCreator: !wasHidden } : c)));
    try {
      const res = await hideReply(id);
      toastSuccess(res.hidden ? t("hideReply.hiddenToast") : t("hideReply.unhiddenToast"));
    } catch (error: any) {
      toastError(error?.message || t("hideReply.failed"));
    }
    await fetchData();
  }, [fetchData, t]);

  const handleStartEdit = useCallback((comment: Comment) => {
    setEditingComment(comment);
    setComposerAsked(true);
    focusWithKeys(() => inputRef.current);
  }, []);

  const handleContextLike = useCallback(async (contextComment: Comment) => {
    if (!address) return;
    try {
      const result = await likeComment({ commentId: contextComment.id });
      if (result && typeof result.liked === 'boolean') {
        setComments((prev) =>
          prev.map((c) =>
            c.id === contextComment.id
              ? { ...c, isLiked: result.liked, likeCount: result.likes }
              : c
          )
        );
      }
    } catch (e) {
      console.error('[FeedDetailScreen] contextLike error', e);
    }
  }, [address]);

  const handleContextDislike = useCallback(async (contextComment: Comment) => {
    if (!address) return;
    try {
      const result = await dislikeComment({ commentId: contextComment.id });
      if (result && typeof result.disliked === 'boolean') {
        setComments((prev) =>
          prev.map((c) =>
            c.id === contextComment.id
              ? { ...c, isDisliked: result.disliked, dislikeCount: result.dislikes }
              : c
          )
        );
      }
    } catch (e) {
      console.error('[FeedDetailScreen] contextDislike error', e);
    }
  }, [address]);

  const deleteNow = useCallback(async (commentId: number) => {
    // Optimistic removal. The server deletes a comment's whole subtree, so drop
    // every following row that sits deeper than this one — its descendants,
    // at any depth.
    const idx = comments.findIndex((c) => c.id === commentId);
    let removed = 0;
    if (idx !== -1) {
      let endIdx = idx + 1;
      while (endIdx < comments.length && comments[endIdx].depth > comments[idx].depth) endIdx++;
      removed = endIdx - idx;
    }
    setComments((prev) => {
      const at = prev.findIndex((c) => c.id === commentId);
      if (at === -1) return prev;
      const depth = prev[at].depth;
      let endIdx = at + 1;
      while (endIdx < prev.length && prev[endIdx].depth > depth) endIdx++;
      const next = [...prev];
      next.splice(at, endIdx - at);
      return next;
    });
    // The count goes down by every row that went, not by one: deleting a
    // comment with four replies left the post saying four comments too many.
    updateCommentCount(String(tokenId), -Math.max(1, removed));
    try {
      await deleteComment({ commentId });
    } catch (e) {
      console.error('[FeedDetailScreen] deleteComment error', e);
      updateCommentCount(String(tokenId), Math.max(1, removed));
      toastError(t("toasts.failed_to_delete_comment"));
      // Revert by reloading
      await fetchData();
    }
  }, [comments, fetchData, tokenId]);

  // Asks first — permanent, and it takes every reply under the comment with
  // it, other people's included.
  const handleDeleteComment = useCallback((comment: Comment) => {
    const commentId = comment.id;
    Alert.alert(
      t("governance.discussion.deleteTitle"),
      t("governance.discussion.deleteDescription"),
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("common.delete"), style: "destructive", onPress: () => void deleteNow(commentId) },
      ],
    );
  }, [deleteNow, t]);

  // Comment views. This screen is the second of the two live mobile comment
  // surfaces and the one that never sent them — CommentSection has had the
  // same batch since the endpoint shipped, so a comment read here counted for
  // nothing while the identical comment read in the video sheet counted.
  //
  // Batched behind a 2s debounce and deduped for the life of the screen: the
  // server increments blindly, so without the sent Set a comment would take a
  // fresh view every time it scrolled back into frame.
  const viewBatchRef = useRef<Set<number>>(new Set());
  const viewSentRef = useRef<Set<number>>(new Set());
  const viewFlushTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const flushCommentViews = useCallback(() => {
    if (!viewBatchRef.current.size) return;
    const ids = Array.from(viewBatchRef.current);
    viewBatchRef.current.clear();
    recordCommentViews(ids).catch(() => {});
  }, []);

  // Reached through a ref because the viewability callback below is frozen at
  // its first render and would otherwise call that render's flush forever.
  const flushCommentViewsRef = useRef(flushCommentViews);
  flushCommentViewsRef.current = flushCommentViews;

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 50, minimumViewTime: 500 }).current;

  // Frozen deliberately: FlatList treats a changed onViewableItemsChanged
  // identity as an error rather than as an update.
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: any[] }) => {
    for (const v of viewableItems) {
      const id = Number((v.item as ThreadedComment)?.id);
      if (!Number.isFinite(id) || viewSentRef.current.has(id)) continue;
      viewSentRef.current.add(id);
      viewBatchRef.current.add(id);
    }
    if (!viewBatchRef.current.size) return;
    if (viewFlushTimer.current) clearTimeout(viewFlushTimer.current);
    viewFlushTimer.current = setTimeout(() => flushCommentViewsRef.current(), 2000);
  }).current;

  // Send whatever is still pending when the screen goes away, so the last
  // comments read before a back-press are not lost with the timer.
  useEffect(() => () => {
    if (viewFlushTimer.current) clearTimeout(viewFlushTimer.current);
    flushCommentViewsRef.current();
  }, []);

  /**
   * The rows the list actually shows, plus what each one draws.
   *
   * A thread opens with one reply and hides the rest behind a control on the
   * last reply shown, so a long back-and-forth cannot bury the next comment.
   * The list is already in reading order with roots at depth 0, so the root of
   * any reply is simply the last depth-0 row above it.
   */
  const threadCreator: string | undefined = item?.minter || (item as any)?.minterUser?.address;
  // The creator's opening comments read as the post's own thread, under the
  // card, and leave the list (web's AuthorThread). Only once every comment is
  // loaded: with older ones still unfetched, the oldest loaded row is not
  // necessarily the first comment on the post.
  const allCommentsLoaded = !!item && comments.length >= Number(item.commentCount ?? Infinity);
  const authorThreadIds = useMemo(
    () => (allCommentsLoaded ? selectAuthorThreadIds(comments, threadCreator) : new Set<string>()),
    [allCommentsLoaded, comments, threadCreator],
  );
  const authorThreadEntries = useMemo(
    () =>
      comments
        .filter((c) => authorThreadIds.has(String(c.id)))
        .sort(byThreadOrder),
    [comments, authorThreadIds],
  );
  // The post's author gets "Add to thread" and "Reorder" under their thread.
  const isPostAuthor = !!viewerWallet && !!threadCreator && threadCreator.toLowerCase() === viewerWallet;
  const authorThreadTools = useMemo(() => (isPostAuthor ? {
    onAddPart: () => {
      setEditingComment(null);
      setReplyTo(null);
      setComposerAsked(true);
      focusWithKeys(() => inputRef.current);
    },
    onSaveOrder: async (ids: string[]) => {
      const author = threadCreator!.toLowerCase();
      const before = comments;
      // The thread reads in its new order the moment Save is pressed.
      setComments(before.map((c) => {
        if (!isAuthorThreadRoot(c, author)) return c;
        const pos = ids.indexOf(String(c.id));
        return { ...c, threadPos: pos >= 0 ? pos : undefined };
      }));
      try {
        await setThreadOrder(tokenId!, ids);
        toastSuccess(t("comments.threadParts.saved"));
      } catch (error) {
        setComments(before);
        toastError(t("comments.threadParts.saveFailed"));
        throw error;
      }
    },
  } : undefined), [isPostAuthor, threadCreator, tokenId, comments, setReplyTo, t]);
  const orderedComments = useMemo(
    () =>
      orderThreads(
        authorThreadIds.size ? comments.filter((c) => !authorThreadIds.has(String(c.id))) : comments,
        commentSort,
        commentSearchOpen ? commentQuery : "",
        threadCreator,
      ),
    [comments, authorThreadIds, commentSort, commentSearchOpen, commentQuery, threadCreator],
  );
  const { visibleComments, threadMeta, focusRoot, focusOnly } = useMemo(() => {
    const comments = orderedComments;
    const rootOf = new Map<string, string>();
    const totalPerRoot = new Map<string, number>();
    const tipRoots = new Set<string>();
    let currentRoot = "";

    comments.forEach((c) => {
      const id = String(c.id);
      if (c.depth === 0) {
        currentRoot = id;
        rootOf.set(id, id);
        if ((c.tip?.amount ?? 0) > 0) tipRoots.add(id);
        return;
      }
      rootOf.set(id, currentRoot);
      totalPerRoot.set(currentRoot, (totalPerRoot.get(currentRoot) ?? 0) + 1);
    });

    // The thread the linked comment belongs to, and whether it is the only one
    // on screen. Resolved from the loaded comments, so a comment deleted
    // between the notification and the tap simply drops the whole idea rather
    // than leaving an empty list.
    const focusRoot = focusCommentId ? rootOf.get(focusCommentId) : undefined;
    const focusOnly = !!focusRoot && !showAllThreads;

    // The creator's answer, when there is one, is the reply a collapsed thread
    // shows — see collapsedReplyIds.
    const preview = collapsedReplyIds(
      comments,
      (c) => (c.depth > 0 ? rootOf.get(String(c.id)) : undefined),
      threadCreator,
      REPLIES_SHOWN_COLLAPSED,
    );
    // Post tips are top-level messages. Keep them alongside the linked
    // thread without opening other comments or their replies.
    const visible = comments.filter((c) => {
      const root = c.depth === 0 ? String(c.id) : rootOf.get(String(c.id)) ?? "";
      if (focusOnly && root !== focusRoot) {
        return tipRoots.has(root) && (c.depth === 0 || expandedThreads.has(root));
      }
      if (c.depth === 0) return true;
      if (expandedThreads.has(root)) return true;
      // Arriving from a notification means the reply itself is the destination.
      // Keyed on the route param, not on the four-second ring — when that
      // cleared, a linked reply inside a collapsed thread disappeared.
      if (focusCommentId && String(c.id) === focusCommentId) return true;
      return preview.get(root)?.has(String(c.id)) ?? false;
    });

    type Meta = {
      lineAbove: boolean;
      lineBelow: boolean;
      toggleRootId?: string;
      toggleExpanded: boolean;
      hiddenCount: number;
    };
    const meta = new Map<string, Meta>();

    // Consecutive author-thread comments are tied pfp to pfp by the thread
    // line, through any replies between them, so the run reads as one thread.
    const roots = visible.filter((c) => c.depth === 0);
    const joinsNext = new Set<string>();
    roots.forEach((c, i) => {
      const next = roots[i + 1];
      if (next && isAuthorThreadRoot(c, threadCreator) && isAuthorThreadRoot(next, threadCreator)) {
        joinsNext.add(String(c.id));
      }
    });
    const joinsPrev = new Set<string>();
    roots.forEach((c, i) => {
      if (i > 0 && joinsNext.has(String(roots[i - 1].id))) joinsPrev.add(String(c.id));
    });

    visible.forEach((c, i) => {
      const id = String(c.id);
      const root = rootOf.get(id) ?? id;
      const next = visible[i + 1];
      const nextIsSameThread = !!next && next.depth > 0 && (rootOf.get(String(next.id)) ?? "") === root;
      const total = totalPerRoot.get(root) ?? 0;
      const isExpanded = expandedThreads.has(root);
      const shown = focusOnly && root !== focusRoot ? 0 : (preview.get(root)?.size ?? 0);
      const hidden = isExpanded ? 0 : Math.max(0, total - shown);
      // The toggle belongs at the end of what is on screen, so it reads as the
      // continuation of the thread rather than as a note on its first line.
      const ownsToggle = !nextIsSameThread && total > 0 && (hidden > 0 || isExpanded);

      meta.set(id, {
        lineAbove: c.depth > 0 || joinsPrev.has(id),
        // A row that owns the toggle renders it in its own body, so the line
        // stops there rather than running past the row's bottom edge — unless
        // the author's thread carries on below it.
        lineBelow: nextIsSameThread || (c.depth === 0 && total > 0) || (!nextIsSameThread && joinsNext.has(root)),
        toggleRootId: ownsToggle ? root : undefined,
        toggleExpanded: isExpanded,
        hiddenCount: hidden,
      });
    });

    return { visibleComments: visible, threadMeta: meta, focusRoot, focusOnly };
  }, [orderedComments, expandedThreads, focusCommentId, showAllThreads, threadCreator]);

  // Open the thread the linked comment sits in, so the reader lands on the
  // conversation rather than on one line of it with the rest hidden.
  useEffect(() => {
    if (!focusRoot) return;
    setExpandedThreads((prev) => (prev.has(focusRoot) ? prev : new Set(prev).add(focusRoot)));
  }, [focusRoot]);

  // Comment rows wait for the open slide to finish: building a page of them
  // (avatars, badges, reactions) in the same frames as the slide made opening
  // a post stutter (29% janky frames on a Galaxy S24+). The skeleton holds
  // their place for those ~300ms.
  const listComments = transitionSettled || embedded ? visibleComments : EMPTY_COMMENTS;
  /**
   * Bring the linked comment into view once the list holds it.
   *
   * The post itself is the list header, so on anything with a video or a wall
   * of images the comments start a screen and a half down — which is why
   * tapping a comment notification used to feel like it had opened the wrong
   * thing. Runs once per id; a reader who has started scrolling is not dragged
   * back.
   */
  const listRef = useRef<FlatList<ThreadedComment> | null>(null);
  const scrolledToFocusRef = useRef<string | null>(null);
  useEffect(() => {
    if (!focusCommentId || scrolledToFocusRef.current === focusCommentId) return;
    const index = listComments.findIndex((c) => String(c.id) === focusCommentId);
    if (index < 0) return;
    scrolledToFocusRef.current = focusCommentId;
    focusDraggedRef.current = false;
    const jump = () => {
      if (focusDraggedRef.current) return;
      // Looked up again each time: more rows can land between the passes.
      const at = visibleCommentsRef.current.findIndex((c) => String(c.id) === focusCommentId);
      if (at >= 0) listRef.current?.scrollToIndex({ index: at, viewPosition: 0.25, animated: false });
    };
    // Every pass snaps rather than glides: the later passes only correct for
    // the post growing above, and four animated scrolls in three seconds read
    // as the page shaking. A snap to where the comment already is shows nothing.
    // One frame, so the rows the jump measures against have been laid out.
    requestAnimationFrame(jump);
    // The post above is the list header, and it keeps growing after the
    // comments arrive (the image or video takes its real height, the link
    // preview fills in), which pushed the linked comment back down off the
    // screen. Land on it again once those have settled, unless the reader has
    // started scrolling themselves.
    focusTimersRef.current.forEach(clearTimeout);
    focusTimersRef.current = [700, 1600, 2800].map((ms) => setTimeout(jump, ms));
    // And on every height change in between, for the next 8 seconds, so a
    // slow image never leaves the comment pushed down even for a moment.
    const until = Date.now() + 8000;
    let queued = false;
    focusRelandRef.current = () => {
      if (focusDraggedRef.current || Date.now() > until) {
        focusRelandRef.current = null;
        return;
      }
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        jump();
      });
    };
  }, [focusCommentId, listComments]);
  const visibleCommentsRef = useRef(listComments);
  visibleCommentsRef.current = listComments;
  const focusDraggedRef = useRef(false);
  const focusTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => focusTimersRef.current.forEach(clearTimeout), []);
  const handleFocusDrag = useCallback(() => {
    commentMenu.menu.close();
    focusDraggedRef.current = true;
    focusRelandRef.current = null;
  }, [commentMenu.menu]);

  const commentScrollEvents = usePanelScrollEvents({ onScrollBeginDrag: handleFocusDrag }, screenFocused);

  const handleScrollToIndexFailed = useCallback(
    (info: { index: number; averageItemLength: number }) => {
      listRef.current?.scrollToOffset({
        offset: info.averageItemLength * info.index,
        animated: false,
      });
      setTimeout(() => {
        listRef.current?.scrollToIndex({ index: info.index, viewPosition: 0.25, animated: false });
      }, 120);
    },
    [],
  );

  /**
   * The way out of the focused view — the rest of the post's comments, one tap
   * away rather than loaded over the thing they came to read.
   */
  const showAllCommentsRow = useMemo(() => focusOnly ? (
    <View className="px-8 py-3">
      <TouchableOpacity
        onPress={() => setShowAllThreads(true)}
        activeOpacity={0.7}
        // Minimal: a plain text link, not a filled chip.
        className={isMinimal ? "self-start py-2" : "self-start rounded-xl bg-theme-neutrals-800/60 px-4 py-2"}
      >
        <Text className={isMinimal ? "text-white text-xs underline" : "text-theme-neutrals-300 text-xs"}>{t("comments.showAll")}</Text>
      </TouchableOpacity>
    </View>
  ) : null, [focusOnly, isMinimal, t]);

  const handleToggleThread = useCallback((rootId: string) => {
    setExpandedThreads((prev) => {
      const next = new Set(prev);
      if (next.has(rootId)) next.delete(rootId);
      else next.add(rootId);
      return next;
    });
  }, []);

  // One object for every row: a fresh literal per row per render defeated
  // CommentItem's memo, and reading `item` without depending on it left the
  // creator chips on whatever the first render saw.
  // Keyed on the strings, not `item`, which changes with every comment count.
  const creatorAddress: string | undefined = item?.minter || (item as any)?.minterUser?.address;
  const creatorDisplayName: string | undefined = (item as any)?.minterUser?.displayName || (item as any)?.minterDisplayName;
  const creatorUsername: string | undefined = (item as any)?.minterUser?.username || (item as any)?.minterUsername;
  const postCreator = useMemo(
    () => ({ address: creatorAddress, displayName: creatorDisplayName, username: creatorUsername }),
    [creatorAddress, creatorDisplayName, creatorUsername],
  );

  const renderCommentItem = useCallback(
    ({ item: c }: { item: ThreadedComment }) => {
      const isReply = c.depth > 0;
      const meta = threadMeta.get(String(c.id));

      return (
        <View className="px-8" style={{ position: "relative" }}>
          {/* Thread line — see the note by threadLineStyles. Each segment runs
              to its own row's edge so neighbouring rows join into one line;
              kept inside those bounds because Android clips a child that hangs
              outside its parent. */}
          {meta?.lineAbove && <View style={threadLineStyles.above} pointerEvents="none" />}
          {meta?.lineBelow && <View style={threadLineStyles.below} pointerEvents="none" />}
          <CommentItem
            repliesExpanded={!!meta?.toggleExpanded}
            onToggleReplies={
              meta?.toggleRootId != null ? () => handleToggleThread(meta.toggleRootId!) : undefined
            }
            hiddenReplyCount={meta?.hiddenCount ?? 0}
            comment={c}
            isReply={isReply}
            onUserPress={handleUserPress}
            onReply={handleReplyPress}
            onTip={openTipComment}
            tipTotal={tipTotals[Number(c.id)]}
            viewerTipped={!!viewerWallet && !!tipTippers[Number(c.id)]?.includes(viewerWallet)}
            onLike={handleLikeComment}
            onDislike={handleDislikeComment}
            onReact={handleReactComment}
            onShowLikers={setLikersCommentId}
            // Offered on the same terms as the long-press menu below.
            onEdit={handleStartEdit}
            onPin={isOwnThread ? handlePinComment : undefined}
          onHide={isOwnThread ? handleHideReply : undefined}
            onReport={address ? handleReportComment : undefined}
            onDelete={handleDeleteComment}
            onLongPress={handleCommentLongPress}
            tokenId={tokenId}
            contentType="feed"
            postCreator={postCreator}
          />
        </View>
      );
    },
    [handleReplyPress, handleUserPress, tipTotals, tipTippers, viewerWallet, handleLikeComment, handleDislikeComment, handleStartEdit, isOwnThread, handlePinComment, address, handleReportComment, handleDeleteComment, handleCommentLongPress, tokenId, threadMeta, handleToggleThread, postCreator]
  );

  // Send media comment
  const handleSendMedia = useCallback(async () => {
    if (!mediaAttachment || mediaPosting || tokenId == null) return;
    if (!requireAuth) return;

    await requireAuth(async () => {
      setMediaPosting(true);
      const now = new Date().toISOString();
      const tempId = -Date.now();
      const replyToId = replyTo?.id;
      const tId = tokenId!;
      // Text typed alongside the attachment goes out in the same comment.
      const submittedText = inputText;
      const caption = editingComment ? "" : submittedText.trim();

      const optimistic: Comment = {
        id: tempId,
        content: caption,
        createdAt: now,
        user: {
          username: user?.username || "you",
          displayName: user?.displayName || user?.username || t("dm.you"),
          avatarImageUrl: user?.avatarImageUrl || user?.avatarUrl || "",
          address: user?.address || user?.walletAddress || "",
          ...selfBadgeFields(user),
        },
        likeCount: 0,
        isLiked: false,
        parentId: replyTo?.id,
        imageUrl: mediaAttachment.type === "image" ? mediaAttachment.uri : undefined,
        gifUrl: mediaAttachment.type === "gif" ? mediaAttachment.url : undefined,
        audioUrl: mediaAttachment.type === "audio" || mediaAttachment.type === "audiofile" ? mediaAttachment.uri : undefined,
        videoUrl: mediaAttachment.type === "video" ? mediaAttachment.uri : undefined,
        audioDuration: mediaAttachment.type === "audio" ? Math.round(mediaAttachment.durationMs / 1000) : undefined,
      };

      // Optimistic insert
      const replyTarget = replyTo;
      setComments((prev) => insertThreaded(prev, optimistic, replyTarget));

      const savedMedia = mediaAttachment;

      await deliverReply({
        tokenId: tId, tempId,
        onStart: () => setMediaPosting(true),
        request: async () => {
        let newId: number | undefined;
        if (savedMedia.type === "image") {
          const fileName = getFileName(savedMedia.uri, "comment_image.jpg");
          const mimeType = guessMime(savedMedia.uri, "image/jpeg");
          const res = await postImageComment({ streamTokenId: tId, fileUri: savedMedia.uri, fileName, mimeType, content: caption || undefined, commentId: replyToId });
          newId = res?.commentId;
        } else if (savedMedia.type === "gif") {
          const res = await postGifComment({ streamTokenId: tId, gifUrl: savedMedia.url, content: caption || undefined, commentId: replyToId });
          newId = res?.commentId;
        } else if (savedMedia.type === "video" || savedMedia.type === "audiofile") {
          const res = await postMediaComment({
            streamTokenId: tId,
            fileUri: savedMedia.uri,
            fileName: savedMedia.type === "audiofile" ? savedMedia.name : undefined,
            mimeType: savedMedia.mimeType || "video/mp4",
            content: caption || undefined,
            commentId: replyToId,
          });
          newId = res?.commentId;
        } else if (savedMedia.type === "audio") {
          const fileName = getFileName(savedMedia.uri, "voice_note.m4a");
          const mimeType = Platform.OS === "ios" ? "audio/m4a" : "audio/mp4";
          const res = await postAudioComment({ streamTokenId: tId, fileUri: savedMedia.uri, fileName, mimeType, commentId: replyToId });
          newId = res?.commentId;
        }
        return { commentId: newId };
        },
        onSuccess: ({ commentId: newId }) => {
        if (caption) setInputText.complete(submittedText, "");
        if (newId != null) {
          setMediaAttachment(current => current === savedMedia ? null : current);
          setReplyTo.complete(replyTarget, null);
          setComments((prev) => prev.map((c) => (c.id === tempId ? { ...c, id: newId! } : c)));
        }
        },
        onFailure: e => {
        console.error("[FeedDetailScreen] media post error", e);
        toastError(t("comments.sendMediaFailed"));
        },
        onSettled: () => setMediaPosting(false),
      });
    });
  }, [mediaAttachment, mediaPosting, requireAuth, tokenId, replyTo, user, insertThreaded, t, setReplyTo, inputText, editingComment, setInputText]);

  // Cancel reply or edit
  const cancelReplyOrEdit = useCallback(() => {
    // Backing out of an EDIT puts back the draft that edit interrupted.
    // Backing out of a REPLY keeps what is typed — it posts as a top-level
    // comment instead. Blanking the box did neither: it destroyed a written
    // comment on a tap meant only to change who it was aimed at.
    if (editingComment) {
      setInputText.clear();
      mentions.reset();
    }
    if (!editingComment) setReplyTo.complete(replyTo, null);
    setEditingComment(null);
  }, [editingComment, tokenId, mentions, setInputText, setReplyTo, replyTo]);

  const handleSend = useCallback(() => {
    if (attachedVisual) {
      void handleSendMedia();
      return;
    }
    const text = inputText.trim();
    if (!text || posting || tokenId == null) return;
    requireAuth?.(async () => {
      setPosting(true);
      try {
        // Handle edit mode
        if (editingComment) {
          const commentId = editingComment.id;
          setComments((prev) =>
            prev.map((c) => (c.id === commentId ? { ...c, content: text } : c))
          );
          try {
            await editComment({ commentId, content: text });
            if (setInputText.complete(inputText, "")) {
              setEditingComment(current => current?.id === commentId ? null : current);
              mentions.reset();
              Keyboard.dismiss();
            }
          } catch (e) {
            console.error('[FeedDetailScreen] editComment error', e);
            toastError(t("comments.editFailed"));
            await fetchData();
          }
          return;
        }

        const tempId = -Date.now();
        const tempComment: Comment = {
          id: tempId,
          content: text,
          createdAt: new Date().toISOString(),
          likeCount: 0,
          isLiked: false,
          parentId: replyTo?.id,
          user: {
            username: user?.username || "you",
            displayName: user?.displayName || user?.username || t("dm.you"),
            avatarImageUrl: user?.avatarImageUrl || user?.avatarUrl || "",
            address: user?.address || user?.walletAddress || "",
            ...selfBadgeFields(user),
          },
        };
        
        const replyTarget = replyTo;
        setComments((prev) => insertThreaded(prev, tempComment, replyTarget));


        
        await deliverReply({
          tokenId, tempId,
          onStart: () => setPosting(true),
          request: () => postComment({
            streamTokenId: tokenId,
            content: text,
            commentId: replyTarget?.id,
          }),
          onSuccess: res => {
          const newId = replyIdOf(res);
          if (setInputText.complete(inputText, "")) {
            if (draftKey) clearCommentDraft(draftKey);
            setReplyTo.complete(replyTarget, null);
            mentions.reset();
            Keyboard.dismiss();
          }
          if (newId != null) {
            setComments((prev) => prev.map((c) => (c.id === tempId ? { ...c, id: Number(newId) } : c)));
          }
          },
          onFailure: e => {
          console.error("[FeedDetailScreen] postComment error", e);
          // The comment vanished from the thread with nothing said at all
          // before this. A refusal from the server explains itself — comments
          // turned off, too long, a link that cannot be posted — so say it.
          toastError(e instanceof Error && e.message ? e.message : t("toasts.failed_to_post_comment"));
          },
          onSettled: () => setPosting(false),
        });
      } finally {
        setPosting(false);
      }
    });
  }, [attachedVisual, handleSendMedia, inputText, posting, requireAuth, tokenId, replyTo, editingComment, user, fetchData, insertThreaded, t, setInputText, setReplyTo]);

  // Send on touch-down: with the keyboard up the first tap only hid the
  // keyboard (worst on iOS), so a reply took two or three taps.
  const sentOnTouchStartRef = useRef(false);
  const handleSendTouchStart = useCallback(() => {
    sentOnTouchStartRef.current = true;
    setTimeout(() => {
      sentOnTouchStartRef.current = false;
    }, 1500);
    handleSend();
  }, [handleSend]);
  const handleSendPress = useCallback(() => {
    if (sentOnTouchStartRef.current) {
      sentOnTouchStartRef.current = false;
      return;
    }
    handleSend();
  }, [handleSend]);

  // No post to show and nothing to comment on: it is private, gone or failed to
  // load, and the message in the header is the whole page.
  const postUnavailable = !item && !loading && (loadError != null || privateError);

  // Video and image posts open immersive, like YouTube and the web post page:
  // no top bar, the media edge to edge at the very top, and a floating back
  // button.
  // A text post also resolves to "image"; only one that carries a photo goes
  // immersive, or the back button would float over the caption.
  const immersive = !!item && IMMERSIVE_TYPES.has(resolveContentType(item)) &&
    (resolveContentType(item) !== "image" || (Array.isArray(item.imageUrls) && item.imageUrls.length > 0) || !!item.imageUrl || !!item.thumbnailUrl);

  // Phones get the "Stage" post page: the post card draws its own back, Ask AI
  // and ⋯, the comments head straight under its action bar, a mini player pins
  // on top once the media has gone, and the composer is docked at the bottom.
  // Loading, private and missing posts keep the plain header.
  const stage = stageLayout && !!item;
  // A text post opens on its author's post background, the look its profile
  // tile has (its own backdrop first, else the profile's).
  const textBg = useAuthorPostBg(item && !(item as any).isRepost && gridTileKind(item) === "text" ? (item as any) : null);
  const onBackdrop = useCallback((card: React.ReactElement, flatCard: boolean) => {
    if (!textBg.bg || !item) return card;
    return (
      <ProfilePostBgArtContext.Provider value={textBg.art}>
        {/* The card is drawn as in System (white words, clear card) on the
            backdrop in every theme. A light backdrop gets a veil so they read. */}
        <DarkRoomProvider>
          <View className="dark-surface" style={[styles.postBgHost, flatCard && styles.postBgHostFlat]}>
            <PostBgLayer bg={textBg.bg} seed={String(item.tokenId ?? item.id ?? "")} />
            {textBg.bg.tone === "light" ? <View pointerEvents="none" style={styles.postBgVeil} /> : null}
            {/* Flat: no theme bento of its own (Hazy's smoked glass and frost
                picture covered the backdrop); the rounded host is the card. */}
            {React.cloneElement(card as React.ReactElement<{ flat?: boolean }>, { flat: true })}
          </View>
        </DarkRoomProvider>
      </ProfilePostBgArtContext.Provider>
    );
  }, [textBg, item]);
  // Only a video keeps the immersive page with the back icon on its player.
  const videoPost = immersive && !!item && resolveContentType(item) !== "image";
  // Phone text and image posts: the post, an ad straight under it, then more
  // posts as the reader scrolls. No inline comments and no composer; the
  // comment button opens the comments drawer, which has its own.
  const leanPost = !!item && stage && !videoPost && !focusCommentId && resolveContentType(item) === "image";
  // Opened from a profile tab: the posts under this one are that tab's next
  // posts, and they keep loading as the reader scrolls.
  const profileFeed = useMemo(() => peekProfileFeedOrigin(tokenId), [tokenId]);
  // Every post: more posts load as the reader nears the end (a spinner shows
  // while they come), never behind a "Load more posts" button.
  const autoMorePosts = !!item;
  const [morePostsSignal, setMorePostsSignal] = useState(0);
  const handleEndReached = useCallback(() => {
    if (autoMorePosts) setMorePostsSignal(n => n + 1);
  }, [autoMorePosts]);
  const watchPage = island && stage && !embedded && !!item &&
    opensWatchPage(themeName, resolveContentType(item), storedVideoAspect(item.videoInfo));
  const stageBack = useStageBack();
  const watchBack = useCallback(() => {
    if (navigation.canGoBack()) stageBack();
    else navigation.navigate(ScreenNames.Root, { screen: ScreenNames.Home });
  }, [navigation, stageBack]);
  const handlePostBack = onEmbeddedClose ?? stageBack;
  const handleStageAnchor = useCallback((y: number) => {
    stageAnchorRef.current = y;
  }, []);
  // The comments tile opens the comments drawer, as on home.
  const handleStageComment = openCommentSheet;
  const scrollToMedia = useCallback(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, []);
  const toggleCommentSearch = useCallback(() => {
    setCommentSearchOpen((open) => {
      return !open;
    });
  }, []);

  // No comments: no header, no "add yours" line. Comment still opens the
  // composer. A search in progress keeps the header so it can be closed.
  // A post that counts none says so while its (empty) list is still loading,
  // or the header came up only to go away again.
  const noComments = (!loading || (!!item && displayCommentCount === 0)) && !loadError && comments.length === 0
    && authorThreadEntries.length === 0 && !commentSearchOpen && !commentQuery;
  useEffect(() => {
    if (noComments) tabRowY.current = 0;
  }, [noComments]);
  const handleTabRowLayout = useCallback((e: LayoutChangeEvent) => {
    tabRowY.current = e.nativeEvent.layout.y;
  }, []);

  const openRepostQuoteList = useCallback((initialTab: "reposts" | "quotes") => {
    if (!item) return;
    navigation.navigate(ScreenNames.RepostQuoteList as never, {
      tokenId: item.tokenId ?? item.id,
      initialTab,
      repostCount: item.reposts ?? 0,
      quoteCount: item.quotes ?? 0,
    } as never);
  }, [item, navigation]);

  const closeCommentSearch = useCallback(() => {
    setCommentSearchOpen(false);
  }, []);
  const openCommentSearch = useCallback(() => setCommentSearchOpen(true), []);
  const openQuotes = useCallback(() => openRepostQuoteList("quotes"), [openRepostQuoteList]);
  const openReposts = useCallback(() => openRepostQuoteList("reposts"), [openRepostQuoteList]);
  const renderCommentTabs = useCallback(() => (
    <CommentTabRow
      sort={commentSort}
      onSortChange={setCommentSort}
      searchOpen={commentSearchOpen}
      query={commentQuery}
      onQueryChange={setCommentQuery}
      onReplies={closeCommentSearch}
      onSearch={openCommentSearch}
      onQuotes={openQuotes}
      onReposts={openReposts}
    />
  ), [commentSort, commentSearchOpen, commentQuery, closeCommentSearch, openCommentSearch, openQuotes, openReposts, setCommentQuery]);

  const renderHeader = useCallback(() => (
    <View>
      {item && tokenId != null ? <PostCoAuthorInvite tokenId={tokenId} item={item} /> : null}
      {item && watchPage ? (
        <FeedCard
          item={item}
          postPage
          stage
          immersive
          fullContent
          disablePress
          prioritizeMedia
          onBack={watchBack}
          onStageAnchor={handleStageAnchor}
          onCommentPress={handleStageComment}
        />
      ) : item && stage ? (
        // Every post opens as the same bento it is on the feed, video too,
        // inside the feed's gutter and as far under the pill as the feed's
        // first card (InfiniteVideoFeed's 4pt), as on phone web. The photo
        // still opens the full screen viewer, the video the shorts viewer.
        <View style={{ paddingHorizontal: FEED_SIDE, paddingTop: FEED_TOP }}>
          {onBackdrop(
            <FeedCard
              item={item}
              postPage
              inlinePostCard
              fullContent
              disablePress
              prioritizeMedia
              onCommentPress={handleStageComment}
            />,
            false,
          )}
        </View>
      ) : item && immersive ? (
        <FeedCard
          item={item}
          postPage
          onBack={handlePostBack}
          retainFeedNav
          fullContent
          disablePress
          prioritizeMedia
          immersive
          onCommentPress={openCommentSheet}
        />
      ) : item ? (
        // No bento: a text post lies flat and full width like the immersive
        // ones, the same as the web post page.
        onBackdrop(
          <FeedCard
            item={item}
            postPage
            fullContent
            disablePress
            prioritizeMedia
            flat
            onCommentPress={openCommentSheet}
          />,
          true,
        )
      ) : loading ? (
        <View>
          <RouteBusyMark />
          <PostCreatorPlaceholder />
        </View>
      ) : privateError ? (
        <View className="items-center justify-center px-6 py-16">
          {/* Minimal: the icon alone, without the slab behind it. */}
          <ThemePanel frost={14} className={isMinimal ? "mb-5" : "bg-theme-neutrals-800/50 rounded-2xl p-5 mb-5"}>
            <Icon name="Lock" size={40} color="#666" />
          </ThemePanel>
          <Text className="text-white text-lg font-bold text-center mb-2">
            {t("feed.privateContent")}
          </Text>
          <Text className="text-gray-400 text-center text-sm leading-5">
            {t("feed.privateContentBody")}
          </Text>
        </View>
      ) : loadError ? (
        <View className="items-center justify-center px-6 py-16">
          <ThemePanel frost={14} className={isMinimal ? "mb-5" : "bg-theme-neutrals-800/50 rounded-2xl p-5 mb-5"}>
            <Ionicons
              name={loadError === "notFound" ? "document-text-outline" : "cloud-offline-outline"}
              size={40}
              color="#666"
            />
          </ThemePanel>
          <Text className="text-white text-lg font-bold text-center mb-2">
            {t(loadError === "notFound" ? "common.postNotFound" : "common.failedToLoad")}
          </Text>
          {loadError === "failed" && (
            <TouchableOpacity
              onPress={() => {
                fetchData();
              }}
              activeOpacity={0.7}
              accessibilityRole="button"
              className="mt-3 px-5 py-2.5 rounded-lg bg-theme-neutrals-800"
            >
              <Text className="text-white text-sm font-semibold">{t("common.retry")}</Text>
            </TouchableOpacity>
          )}
        </View>
      ) : null}
      {/* The author's thread is comment rows: it joins the post once the push
          has finished, with the rest of the comments, even when the comments
          arrived during the slide. */}
      {!!item && !leanPost && (transitionSettled || embedded) && /^\d+$/.test(String(tokenId ?? "")) ? (
        <EarnNftStrip action="like_post" targetId={String(tokenId)} style={{ paddingHorizontal: 12, paddingTop: 12 }} />
      ) : null}
      {!!item && !leanPost && (transitionSettled || embedded) && (
        <AuthorThreadBlock
          entries={authorThreadEntries}
          renderRow={(c) => renderCommentItem({ item: c })}
          summarize={(c) => (c.content || "").trim() || (c.imageUrl || c.gifUrl ? t("dm.photo") : c.videoUrl ? t("dm.video") : c.audioUrl ? t("dm.voiceNote") : "")}
          author={authorThreadTools}
        />
      )}
      {/* The comment tab row. Measured so the pinned copy can take over once
          it scrolls under the top of the screen. */}
      {!postUnavailable && !noComments && !leanPost && (
        <View onLayout={handleTabRowLayout}>
          {stage ? (
            <CommentsStageHeader
              count={displayCommentCount}
              sort={commentSort}
              onSortChange={setCommentSort}
              searchOpen={commentSearchOpen}
              query={commentQuery}
              onQueryChange={setCommentQuery}
              onToggleSearch={toggleCommentSearch}
            />
          ) : renderCommentTabs()}
        </View>
      )}
    </View>
  ), [item, authorThreadEntries, authorThreadTools, renderCommentItem, immersive, stage, watchPage, watchBack, loading, privateError, loadError, postUnavailable, fetchData, openCommentSheet, isMinimal, t, renderCommentTabs, handleTabRowLayout, handleStageAnchor, handleStageComment, handlePostBack, commentSort, commentSearchOpen, commentQuery, toggleCommentSearch, comments.length, setCommentQuery, noComments, leanPost, transitionSettled, embedded, tokenId]);

  // The list is a pure component: it redraws its rows whenever one of its
  // props is a new object. Built inline, the header, footer, empty state and
  // padding were new on every render, so each key typed in the comment box
  // redrew every comment row. Each is rebuilt only when what it shows changes.
  const listHeader = useMemo(() => renderHeader(), [renderHeader]);
  const hasItem = !!item;
  const continuationLoadSignal = autoMorePosts ? morePostsSignal : undefined;
  const listFooter = useMemo(() => (
    <View>
      {showAllCommentsRow}
      {hasItem && tokenId != null && transitionSettled && (
        <View onLayout={handleContinuationLayout}>
          <PostDetailContinuation currentPostId={String(tokenId)} profileFeed={profileFeed} loadMoreSignal={continuationLoadSignal} drawGate={morePostsGate} place={morePostsPlace} reading={readingDown} />
        </View>
      )}
    </View>
  ), [showAllCommentsRow, hasItem, tokenId, transitionSettled, handleContinuationLayout, profileFeed, continuationLoadSignal, morePostsGate, morePostsPlace, readingDown]);
  const commentsPending = hasItem && !noComments && (loading || (!transitionSettled && !embedded && !loadError));
  const listEmpty = useMemo(() => (leanPost ? null : commentsPending ? (
    <View className="px-4 py-3">
      <CommentsSkeleton />
    </View>
  ) : !hasItem ? null : loadError ? (
    // The post is up but its comments didn't come: say so, rather than
    // "no comments yet" on a post whose card counts some.
    <View className="px-4 py-6 items-start" style={{ gap: 12 }}>
      <Text className="text-theme-neutrals-400 text-sm">{t("comments.loadFailed")}</Text>
      <Pressable
        onPress={() => { void fetchData(); }}
        accessibilityRole="button"
        className={isMinimal ? "px-5 py-2 border" : "px-5 py-2 rounded-xl bg-theme-neutrals-700"}
        // Minimal: outline only, no fill.
        style={isMinimal ? { borderColor: MINIMAL_TAB_LINE } : undefined}
      >
        <Text className="text-theme-neutrals-50 font-medium">{t("common.retry")}</Text>
      </Pressable>
    </View>
  ) : noComments ? null : (
    <View className="px-4 py-6">
      <Text className="text-theme-neutrals-400 text-sm">{t("comments.noneYetAddYours")}</Text>
    </View>
  )), [leanPost, commentsPending, hasItem, loadError, noComments, fetchData, isMinimal, t]);
  const listContentStyle = useMemo(() => ({ paddingHorizontal: 0, paddingBottom: listBottomPadding }), [listBottomPadding]);

  // The name sits in bold wherever the language puts it. The sentence is
  // translated whole and cut around the name, because a translated "Replying
  // to" with the name glued on after it only reads right in languages that put
  // the name last.
  // Stays up whenever the reader is mid-comment, wherever they have scrolled.
  const hideComposer = (pastComments || (!composerAsked && !inComments))
    && inputLift === 0 && !replyTo && !editingComment
    && !mediaAttachment && !recorder.isRecording && !emojiPickerVisible && !gifPickerVisible;
  useEffect(() => {
    Animated.timing(composerSlide, {
      toValue: hideComposer ? composerHeight + 8 + bottomInset + homeIndicator : 0,
      duration: 220,
      useNativeDriver: true,
    }).start();
  }, [hideComposer, composerHeight, composerSlide, bottomInset, homeIndicator]);

  const stageGlassTint = isMinimal ? "rgba(0,0,0,0.2)" : "rgba(12,12,14,0.2)";

  const replyToName = replyTo?.user?.displayName || replyTo?.user?.username || t("dm.userFallback");
  const [replyingToBefore, replyingToAfter = ""] = t("governance.discussion.replyingTo", {
    name: "\u0000",
  }).split("\u0000");
  // First line of the box itself, so the target and the text read as one thing.
  const replyStrip = replyTo || editingComment ? (
    <View className="flex-row items-center" style={{ minHeight: 20, marginBottom: 6 }} testID="comment-reply-tag">
      <Icon name="CornerDownLeft" size={14} color="#A6A9AC" />
      <Text numberOfLines={1} className="flex-1 text-xs text-theme-neutrals-400" style={{ marginLeft: 6 }}>
        {editingComment ? (
          t("comments.editingComment")
        ) : (
          <>
            {replyingToBefore}
            <Text className="font-semibold">{replyToName}</Text>
            {replyingToAfter}
          </>
        )}
      </Text>
      <TouchableOpacity
        onPress={cancelReplyOrEdit}
        activeOpacity={0.7}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        accessibilityRole="button"
        accessibilityLabel={editingComment ? t("comments.cancelEdit") : t("comments.cancelReply")}
      >
        <Icon name="X" size={16} color="#A6A9AC" />
      </TouchableOpacity>
    </View>
  ) : null;

  return (
    <View
      className="flex-1 bg-theme-neutrals-900"
      style={ownSafeArea ? { paddingTop: safeInsets.top } : undefined}
    >
      {/* Phones: every post page keeps the logo bar and the pill where they
          are on the feed, Back in the pill's filter slot, whatever opened it
          (a notification, a profile, a link). Inside Home those are Home's
          own, so nothing is drawn here. */}
      {embedded || watchPage ? null : <PostFeedNav onBack={handlePostBack} withLogo={withLogo} />}
      <View style={{ flex: 1 }}>
      <MenuViewport>
      <FrostedContent>
      <Reanimated.View ref={holdLift.ref} collapsable={false} style={[{ flex: 1 }, holdLift.style]}>
      <FlatList
        ref={listRef}
        scrollEnabled={!commentMenu.lifting}
        showsVerticalScrollIndicator={false}
        data={leanPost ? EMPTY_COMMENTS : listComments}
        keyExtractor={commentKey}
        // An element, not the function: FlatList treats a function as a
        // component type, so every new renderHeader identity (loading flips,
        // comment count changes) remounted the whole post card — a live post
        // restarted its stream and dropped an open reaction picker.
        ListHeaderComponent={listHeader}
        ListFooterComponent={listFooter}
        // Scrolling to a row this list has not measured yet is a normal miss on
        // a post whose header is a video: land near it and let the next pass
        // finish the job rather than dropping the jump.
        onScrollToIndexFailed={handleScrollToIndexFailed}
        onEndReached={handleEndReached}
        onEndReachedThreshold={PAGE_LEAD}
        ListEmptyComponent={listEmpty}
        renderItem={wallRows(renderCommentItem, "comments")}
        // The post itself heads the list, so the first screen shows two or
        // three comments at most. A comment row is several hundred elements:
        // six at once, six more straight after and five screens kept drawn
        // below held the post frozen while rows nobody could see were built.
        // Three at a time, two screens each way.
        initialNumToRender={3}
        maxToRenderPerBatch={3}
        windowSize={5}
        contentContainerStyle={listContentStyle}
        keyboardShouldPersistTaps="handled"
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        onScroll={handleListScroll}
        {...commentScrollEvents}
        // A tap (open replies, a like) is the reader taking over too.
        onTouchStart={handleFocusDrag}
        scrollEventThrottle={16}
        onLayout={handleListLayout}
        onContentSizeChange={handleContentSize}
      />
      </Reanimated.View>
      </FrostedContent>
      </MenuViewport>
      {/* The tab row, pinned to the top once the one in the list scrolls
          under it. Solid in the page colour so comments never read through.
          Drawn before the immersive back button so that stays on top. */}
      {pinTabs && !stage && !postUnavailable && (
        <View
          className="bg-theme-neutrals-900"
          style={[
            { position: "absolute", top: 0, left: 0, right: 0 },
            isMinimal ? { backgroundColor: minimalPage(isLight) } : skin ? { backgroundColor: skin.page } : null,
          ]}
        >
          {skin?.pillTint ? <FrostAt left={0} top={safeInsets.top} radius={0} tint={skin.card.backgroundColor} /> : null}
          {renderCommentTabs()}
        </View>
      )}
      {stage && !embedded && <PostStageMiniPlayer tokenId={item?.tokenId ?? (item as any)?.id ?? tokenId} visible={showMini} onPress={scrollToMedia} />}
      {/* Nothing to comment on while the post is private, gone or failed to
          load. A saved draft stays in storage and comes back with the post. */}
      {!postUnavailable && !leanPost && (
        <Animated.View
          pointerEvents={hideComposer ? "none" : "auto"}
          ref={composerRef}
          collapsable={false}
          // Inside Home the composer sits above the tab bar, until the keyboard
          // (which covers the bar) lifts it.
          style={{ position: "absolute", left: 0, right: 0, bottom: inputLift > 0 ? homeIndicator : bottomInset + restingGap, transform: [{ translateY: composerSlide }] }}
          onLayout={(e) => setComposerHeight(e.nativeEvent.layout.height)}
        >
        {/* The band under the box is page colour, so no post shows there. It
            starts behind the box to fill in under the rounded corners. */}
        {stage && restingGap > 0 && inputLift === 0 && (
          <View
            pointerEvents="none"
            className="bg-theme-neutrals-900"
            testID="post-composer-floor"
            style={{ position: "absolute", left: 0, right: 0, top: Math.max(composerHeight - 14, 0), bottom: -restingGap }}
          />
        )}
        <Reanimated.View style={restStyle}>
        <View
          className={stage ? undefined : "bg-theme-neutrals-900"}
          testID={stage ? "post-stage-composer" : undefined}
          // The phone dock samples the scrolling list through shared glass.
          style={stage
            ? {
                position: "relative",
                zIndex: 1,
                // On iOS the lift already ends at the keyboard edge.
                marginBottom: Platform.OS === "ios" && inputLift > 0 ? inputLift : inputLift + (restingGap > 0 ? 0 : 8),
                marginTop: 4,
                marginHorizontal: 10,
                borderRadius: skin?.square ? 0 : 12,
                borderWidth: 0,
                overflow: "hidden",
                backgroundColor: "transparent",
              }
            : isMinimal
            ? { marginBottom: inputLift, backgroundColor: "#000" }
            : skin
              ? { marginBottom: inputLift, backgroundColor: skin.page }
              : { marginBottom: inputLift }}
        >
          {stage && (
            <FrostedPill tint={stageGlassTint} borderRadius={skin?.square ? 0 : 12} bordered={false} />
          )}
          {!stage && (
            <View pointerEvents="none" style={[StyleSheet.absoluteFill, { overflow: "hidden" }]}>
              <SheetFrost lift={inputLift > 0 ? homeIndicator + inputLift : bottomInset + restingGap} />
            </View>
          )}

          {/* Mention suggestions */}
          <MentionSuggestions
            visible={mentions.showSuggestions}
            suggestions={mentions.suggestions}
            onSelect={mentions.selectMention}
            loading={mentions.loading}
          />

          {/* The same three notices, in the same order, as the comment sheet.
              A banned account reads every comment and writes none; the other two
              leave the thread readable and say why it is not writable. */}
          {accountBanned ? (
            <View style={{ padding: COMPOSER.gutter }}>
              <BannedAccountNotice variant="line" />
            </View>
          ) : commentsDisabled ? (
            <View
              className="flex-row items-center justify-center"
              style={{ gap: COMPOSER.gap, padding: COMPOSER.gutter, minHeight: COMPOSER.control + COMPOSER.gutter * 2 }}
            >
              <Icon name="MessageSquare" size={16} color="#6F7174" />
              <Text className="text-theme-neutrals-400 text-sm">
                {t("comments.turnedOff")}
              </Text>
            </View>
          ) : kidsOnlyThread ? (
            <View
              className="flex-row items-center justify-center"
              style={{ gap: COMPOSER.gap, padding: COMPOSER.gutter, minHeight: COMPOSER.control + COMPOSER.gutter * 2 }}
            >
              <Icon name="Baby" size={16} color="#6F7174" />
              <Text className="text-theme-neutrals-400 text-sm text-center">
                {t("comments.kidsOnlyThread")}
              </Text>
            </View>
          ) : recorder.isRecording ? (
            <VoiceNoteRecordingOverlay recorder={recorder} limitMs={voiceLimitMs} header={replyStrip} />
          ) : mediaAttachment && !attachedVisual ? (
            <CommentMediaPreview
              media={mediaAttachment}
              onChange={setMediaAttachment}
              onRemove={handleRemoveMedia}
              onSend={handleSendMedia}
              sending={mediaPosting}
              header={replyStrip}
            />
          ) : (
            /* Same box as the comments sheet: one row while empty, then the
               text on top (two to five lines, then it scrolls) with one tool
               row along the bottom. The paperclip holds photo, video, audio,
               GIF and emoji. An attached photo sits above it. */
            <View>
            {mediaAttachment && attachedVisual ? (
              <CommentMediaPreview
                media={mediaAttachment}
                onChange={setMediaAttachment}
                onRemove={handleRemoveMedia}
                onSend={handleSendMedia}
                sending={mediaPosting}
                hideSend
              />
            ) : null}
            <View
              className="flex-row items-end"
              style={{ gap: COMPOSER.gap, padding: COMPOSER.gutter }}
            >
              <Avatar
                uri={userAvatar && userAvatar !== "default-avatar" ? userAvatar : undefined}
                size={32}
                name={user?.displayName || user?.username}
                style={{ marginBottom: (COMPOSER.control + 4 - 32) / 2 }}
              />
              <Reanimated.View
                layout={COMPOSER_GROW}
                style={{
                  flex: 1,
                  minWidth: 0,
                  flexDirection: composerOpen ? "column" : "row",
                  alignItems: composerOpen ? "stretch" : "center",
                  backgroundColor: stage ? "rgba(255,255,255,0.04)" : isMinimal ? "transparent" : "rgba(255,255,255,0.07)",
                  borderWidth: stage ? 0 : 1,
                  borderColor: isMinimal ? MINIMAL_INPUT_LINE : "rgba(255,255,255,0.10)",
                  borderRadius: COMPOSER.radius,
                  paddingLeft: 12,
                  paddingRight: composerOpen ? 12 : 4,
                  paddingTop: composerOpen ? 10 : 2,
                  paddingBottom: composerOpen ? 6 : 2,
                  minHeight: COMPOSER.control + 4,
                }}
              >
                {replyStrip}
                <TextInput
                  ref={inputRef}
                  value={inputText}
                  onChangeText={mentions.handleChangeText}
                  onSelectionChange={mentions.handleSelectionChange}
                  onContentSizeChange={growingInput.onContentSizeChange}
                  scrollEnabled={growingInput.scrollEnabled}
                  // Left empty, the phone composer puts itself away again. A
                  // picker opening from it also blurs it, so wait for that.
                  onBlur={() => setTimeout(() => setComposerAsked(asked => (asked && !inputRef.current?.isFocused() ? false : asked)), 300)}
                  placeholder={
                    editingComment
                      ? t("comments.editPlaceholder")
                      : replyTo
                        ? t("comments.replyPlaceholder")
                        // The author's own straight comment is the next part of their thread.
                        : isPostAuthor
                          ? t("comments.threadParts.addPlaceholder")
                          : t("comments.inputPlaceholder")
                  }
                  placeholderTextColor={theme.colors.mutedForeground}
                  style={{
                    ...(composerOpen ? { alignSelf: "stretch" as const } : { flex: 1, minWidth: 0 }),
                    color: theme.colors.foreground,
                    fontSize: 15,
                    lineHeight: 20,
                    // Two lines tall once open, five lines before it scrolls.
                    ...growingInput.sizeStyle(composerOpen ? 40 : 0),
                    paddingVertical: 0,
                    // Android multiline inputs top-align regardless of the parent.
                    textAlignVertical: inputText.length ? "top" : "center",
                  }}
                  multiline
                  // No returnKeyType="send"/onSubmitEditing here on purpose: on a
                  // multiline field that turns the keyboard's return key into a
                  // post button, so a reply cannot be written across two lines.
                />
                {composerOpen ? (
                  <Reanimated.View
                    key="text-actions"
                    layout={COMPOSER_GROW}
                    style={{ flexDirection: "row", alignItems: "center", marginTop: 6, marginHorizontal: -6 }}
                  >
                    {editingComment ? (
                      <Pressable
                        onPress={handleEmojiPress}
                        onTouchStart={handleEmojiTouchStart}
                        accessibilityRole="button"
                        accessibilityLabel={t("comments.addEmoji")}
                        style={BARE_TOOL}
                      >
                        <Icon name="Smile" size={20} color={theme.colors.mutedForeground} />
                      </Pressable>
                    ) : (
                      <Pressable
                        onPress={handlePickImage}
                        accessibilityRole="button"
                        accessibilityLabel={t("comments.attachMedia", { defaultValue: "Attach a photo, video or audio" })}
                        style={BARE_TOOL}
                      >
                        <Icon name="Paperclip" size={20} color={theme.colors.mutedForeground} />
                      </Pressable>
                    )}
                    {/* The mention a reply starts with is not typed text, so a
                        reply can be spoken without clearing the box first. */}
                    {!editingComment && !attachedVisual && !dropReplyMention(inputText, replyTo?.user?.username || replyTo?.user?.displayName || "user").trim() ? (
                      <Pressable
                        onPress={handleStartRecording}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        accessibilityRole="button"
                        accessibilityLabel={t("comments.recordVoice")}
                        testID="comment-reply-mic"
                        style={BARE_TOOL}
                      >
                        <Icon name="Mic" size={20} color={theme.colors.mutedForeground} />
                      </Pressable>
                    ) : null}
                    <View style={{ flex: 1 }} />
                    <Pressable
                      onPress={handleSendPress}
                      onTouchStart={handleSendTouchStart}
                      disabled={posting || mediaPosting || !(inputText.trim() || attachedVisual)}
                      accessibilityRole="button"
                      accessibilityLabel={t("comments.postComment")}
                      style={({ pressed }) => [
                        BARE_TOOL,
                        { backgroundColor: inputText.trim() || attachedVisual ? "#F9FBFF" : "rgba(255,255,255,0.1)" },
                        pressed && { opacity: 0.7 },
                      ]}
                    >
                      {posting || mediaPosting ? (
                        <ActivityIndicator size="small" color="#010305" />
                      ) : (
                        <Icon name="Send" size={17} color={inputText.trim() || attachedVisual ? "#010305" : theme.colors.mutedForeground} />
                      )}
                    </Pressable>
                  </Reanimated.View>
                ) : (
                  <View key="attachment-actions" style={{ flexDirection: "row", alignItems: "center" }}>
                    <Pressable
                      onPress={handlePickImage}
                      hitSlop={{ top: 8, bottom: 8, left: 4, right: 4 }}
                      accessibilityRole="button"
                      accessibilityLabel={t("comments.attachMedia", { defaultValue: "Attach a photo, video or audio" })}
                      style={BARE_TOOL}
                    >
                      <Icon name="Paperclip" size={20} color={theme.colors.mutedForeground} />
                    </Pressable>
                    <Pressable
                      onPress={handleStartRecording}
                      hitSlop={{ top: 8, bottom: 8, left: 4, right: 8 }}
                      accessibilityRole="button"
                      accessibilityLabel={t("comments.recordVoice")}
                      style={BARE_TOOL}
                    >
                      <Icon name="Mic" size={20} color={theme.colors.mutedForeground} />
                    </Pressable>
                  </View>
                )}
              </Reanimated.View>
            </View>
            </View>
          )}
        </View>
        </Reanimated.View>
        </Animated.View>
      )}

      {/* GIF picker modal */}
      {attachSheet}
      <WhenOpened open={gifPickerVisible}>
        {() => (
          <GifPicker
            visible={gifPickerVisible}
            onClose={handleCloseGifPicker}
            onPick={handleGifPicked}
          />
        )}
      </WhenOpened>

      <WhenOpened open={emojiPickerVisible}>
        {() => (
          <EmojiSheet
            visible={emojiPickerVisible}
            onClose={handleCloseEmojiPicker}
            onSelect={handleEmojiSelected}
          />
        )}
      </WhenOpened>

      {/* WhatsApp/IG-style context menu */}
      <CommentMenuHost
        controller={commentMenu}
        tokenId={tokenId}
        keyboardInset={inputLift}
        aboveTabBar={bottomInset > 0}
        onReply={handleReplyPress}
        onEdit={handleStartEdit}
        onDelete={handleDeleteComment}
        onReport={address ? handleReportComment : undefined}
        onPin={isOwnThread ? handlePinComment : undefined}
        onHide={isOwnThread ? handleHideReply : undefined}
        onLike={handleContextLike}
        onDislike={handleContextDislike}
        onShowLikers={setLikersCommentId}
        onLift={holdLift.onLift}
        liftTop={holdLift.top}
      />

      {/* Report somebody else's comment. One sheet for the whole screen,
          aimed at whichever comment's Report row was picked. */}
      <WhenOpened open={reportTarget !== null}>
        {() => (
          <ReportModal
            visible={reportTarget !== null}
            onClose={() => setReportTarget(null)}
            type="comment"
            commentId={reportTarget?.id}
            tokenId={tokenId}
          />
        )}
      </WhenOpened>

      {/* Tip a comment's author. Always the EVM DHB flow — comment authors
          are tipped as people, whatever chain the post lives on. */}
      <GlassTipSheet
        visible={tipComment !== null}
        onClose={() => setTipComment(null)}
        toAddress={tipComment?.user?.address || tipComment?.address || ""}
        tokenId={Number(tokenId) || 0}
        recipientName={
          tipComment?.user?.displayName || tipComment?.user?.username
        }
        recipientAvatar={getAvatarUrl(tipComment?.user?.avatarImageUrl)}
        tipContext="user"
        commentId={tipComment ? Number(tipComment.id) : undefined}
        onSuccess={(amount) => {
          if (tipComment) bumpTipTotal(Number(tipComment.id), amount);
        }}
      />

      <WhenOpened open={likersCommentId !== null}>
        {() => (
          <CommentLikersSheet
            visible={likersCommentId !== null}
            onClose={() => setLikersCommentId(null)}
            commentId={likersCommentId}
          />
        )}
      </WhenOpened>

      {showCommentSheet && tokenId != null && (
        <CommentBottomSheet
          visible={showCommentSheet}
          onClose={() => {
            setShowCommentSheet(false);
            // Pick up anything posted in the drawer.
            void fetchData();
          }}
          tokenId={tokenId}
          commentsDisabled={commentsDisabled}
          replyPolicy={(item as any)?.replyPolicy}
          forKids={!!(item as any)?.forKids}
          postCreator={postCreator}
          split={stageLayout && !videoPost}
        />
      )}
      </View>
    </View>
  );
}

/** The co-author ask above a post the reader was invited onto. */
function PostCoAuthorInvite({ tokenId, item }: { tokenId: string | number; item: any }) {
  const { invited } = useCoAuthorState(tokenId, item);
  return <CoAuthorInviteCard tokenId={tokenId} invited={!!invited} creatorName={item?.minterDisplayName || item?.minterUsername} />;
}
