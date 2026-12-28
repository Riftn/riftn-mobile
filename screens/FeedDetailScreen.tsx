import { MenuViewport } from "../components/Chat/MenuViewport";
import LoadErrorState from "../components/ui/LoadErrorState";
import { PageEmpty, ScenePane } from "../components/page/PageKit";
import { usePanelScrollEvents } from "../hooks/useFeedScrollLifecycle";
import { useCoAuthorState } from "../libs/coAuthors";
import { CoAuthorInviteCard } from "../components/common/CoAuthorSheet";
import { RouteBusyMark } from '../context/RouteBusyContext';
import { useCommentCount, updateCommentCount } from '../libs/comment-count-store';
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { SwipeBackList } from "../components/common/SwipeBackScroll";
import { View, FlatList, Keyboard, Platform, StyleSheet, Alert, useWindowDimensions, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRoute, useNavigation, useIsFocused, CommonActions } from "@react-navigation/native";
import { opensWatchPage } from "../libs/immersiveWatch";
import { storedVideoAspect } from "../libs/video-aspect";
import PostFeedNav from "../components/Home/PostFeedNav";
import { FEED_SIDE, FEED_TOP } from "../components/Home/feedLayout";
import { getNFT, type Comment, likeComment, type LikeCommentResult, dislikeComment, type DislikeCommentResult, reactComment, type ReactCommentResult, deleteComment, pinComment, hideReply, setThreadOrder } from "../services/nft.service";
import CommentLikersSheet from "../components/Comments/CommentLikersSheet";
import FeedCard, { resolveContentType } from "../components/Home/FeedCard";
import { FEED_BENTO_RADIUS } from "../libs/feed-image-layout";
import { PostBgLayer, ProfilePostBgArtContext } from "../components/Profile/PostBackground";
import { gridTileKind } from "../components/Profile/ProfileGridTile";
import { seenPercent, useReadTime } from "../libs/read-time";
import { useAuthorPostBg } from "../components/Profile/useAuthorPostBg";
import { byThreadOrder, isAuthorThreadRoot, selectAuthorThreadIds } from "../libs/author-thread";
import AuthorThreadBlock from "../components/Comments/AuthorThreadBlock";
import PostCommentsPeek, { firstWrittenComment } from "../components/Comments/PostCommentsPeek";
import type { CommentStart } from "../components/Comments/CommentSection";
import { isAuthorBlocked } from "../libs/blocked-authors";
import { CommentBottomSheet, CommentItem } from "../components/Comments";
import { takePendingFeedComments } from "../libs/feedPostHost";
import CommentMenuHost, { useCommentMenu } from "../components/Comments/CommentMenuHost";
import { useHoldLift } from "../components/ui/HoldSheet";
import Reanimated, { runOnJS, useAnimatedStyle, useSharedValue, withSpring, withTiming } from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { DrawerOpenOverride, useDrawerActions } from "../context/DrawerContext";
import WhenOpened from "../components/ui/WhenOpened";
import GlassTipSheet from "../components/Tip/GlassTipSheet";
import ReportModal from "../components/common/ReportModal";
import { useUser, useAuthActions } from "../context/AuthContext";
import { TAB_BAR_PAGE_END } from "../navigation/tabBarPageEnd";
import { useCommentTipTotals } from "../hooks/useCommentTipTotals";
import { ProfileOpenOverride, useUserProfileSheet } from "../context/UserProfileSheetContext";
import type { UnifiedFeedItem } from "../services/feed.unified.service";
import { getAvatarUrl, toastError, toastSuccess } from "../libs";
import { ScreenNames } from "../navigation/ScreenNames";
import type { PostReaction } from "../libs/reactions";
import PostDetailContinuation from "../components/Advertising/PostDetailContinuation";
import { createDrawGate } from "../libs/drawGate";
import { createSectionPlace } from "../libs/sectionPlace";
import { DarkRoomProvider, useAppTheme } from "../context/ThemeContext";
import { peekPostDetailSeed, postWarmKey, takeWarmRequest } from "../libs/navPrefetch";
import { useTransitionSettled } from "../hooks/useTransitionSettled";
import PostStageMiniPlayer from "../components/Home/PostStageMiniPlayer";
import { useStageBack } from "../components/Home/PostStage";
import { androidFrostSupported, FrostedContent } from "../components/ui/FrostedBackdrop";
import { peekProfileFeedOrigin } from "../libs/profileFeedOrigin";
import { PostCreatorPlaceholder, usePostPageLogo } from "../components/Home/PostPageOpening";
import EarnNftStrip from "../components/Earn/EarnNft";
import { useVideoTimeTag } from "../libs/videoTimeTag";
import { PAGE_LEAD } from "../libs/pageLead";

/** A comment plus how deep it sits in the thread (0 = top-level, 1 = direct reply, …). */
type ThreadedComment = Comment & { depth: number };
/** The list holds no rows: the post heads it, more posts end it, and the comments are the drawer's. */
const NO_ROWS: never[] = [];
/** "More posts" is drawn this many screens ahead of what the reader can see. */
const MORE_POSTS_AHEAD = 1.5;
/** The same once the reader is moving: one hard flick covers three to five screens. */
const MORE_POSTS_AHEAD_MOVING = 4;


/** Post types that open immersive: media edge to edge at the top, no top bar. */
const IMMERSIVE_TYPES = new Set<ReturnType<typeof resolveContentType>>(["video", "short", "image"]);

const styles = StyleSheet.create({
  threadPane: { marginTop: 8 },
  postBgHost: { borderRadius: FEED_BENTO_RADIUS, overflow: "hidden" },
  postBgVeil: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.6)" },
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
  const { skin, theme: themeName } = useAppTheme();
  const island = themeName === "immersive" && !skin;
  const withLogo = usePostPageLogo();
  const route = useRoute<any>();
  // A pushed post page has the app-wide bottom bar floating over it, so the
  // list ends above the bar the same way it does inside Home. A post opened
  // over the notifications on iPhone covers that bar, so it keeps no room for it.
  const overBar = !embedded && Platform.OS === "ios" && !!route?.params?.overDrawer;
  const bottomInset = embedded ? embeddedBottomInset : overBar ? 0 : TAB_BAR_PAGE_END;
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
  // The posts run on under the home indicator. Padding the page instead cut the
  // list off in a hard line.
  const homeIndicator = ownSafeArea ? safeInsets.bottom : 0;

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

  // The comments drawer, as on home. It is where every comment is read and
  // written; `start` is what the reader came to write.
  // A feed card's comment button opens the post with its comments already up.
  const [commentSheet, setCommentSheet] = useState<{ start?: CommentStart; highlight?: string } | null>(() => (embedded && tokenId != null && takePendingFeedComments(tokenId) ? {} : null));
  const openCommentSheet = useCallback((start?: CommentStart) => setCommentSheet({ start }), []);
  const readComments = useCallback(() => openCommentSheet(), [openCommentSheet]);
  // Tapping the time on the post's video starts the reply with that moment.
  // An open drawer takes it itself.
  useVideoTimeTag(commentSheet ? undefined : tokenId, (seconds) => openCommentSheet({ time: seconds }));
  const { showUserProfile } = useUserProfileSheet();
  const commentsDisabled = !!(item as any)?.commentsDisabled;
  const listBottomPadding = 24 + bottomInset + homeIndicator;

  // Where "More posts" starts is worked out from the end of the list: it is the
  // last thing in the footer, above only the bottom padding.
  const scrollGeom = useRef({ y: 0, viewport: 0, content: 0, continuation: 0 });
  // Set once the read-time hook below exists; scrolling counts as reading.
  const markReadActiveRef = useRef<() => void>(() => {});
  // Where the post's media ends; past it the mini player pins on top.
  const stageAnchorRef = useRef(0);
  const [showMini, setShowMini] = useState(false);
  // "More posts" under the post is up to seven feed cards. They are drawn
  // as the reader nears them, not all at once behind a post that just opened.
  const morePostsGate = useRef(createDrawGate()).current;
  const [morePostsPlace] = useState(createSectionPlace);
  const [readingDown] = useState(() => createDrawGate(false));
  const trackMorePosts = useCallback(() => {
    const g = scrollGeom.current;
    if (g.viewport && g.content) {
      if (g.y > 40) readingDown.set(true);
      const ahead = readingDown.get() ? MORE_POSTS_AHEAD_MOVING : MORE_POSTS_AHEAD;
      morePostsGate.set(g.content - listBottomPadding < g.y + g.viewport * (1 + ahead));
      if (g.continuation) morePostsPlace.set(g.y - (g.content - listBottomPadding - g.continuation), g.viewport);
    }
  }, [listBottomPadding, morePostsGate, morePostsPlace, readingDown]);
  const handleListScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    scrollGeom.current.y = e.nativeEvent.contentOffset.y;
    markReadActiveRef.current();
    trackMorePosts();
    const y = e.nativeEvent.contentOffset.y;
    const mini = stageAnchorRef.current > 0 && y > stageAnchorRef.current - 8;
    setShowMini((prev) => (prev === mini ? prev : mini));
  }, [trackMorePosts]);
  const handleListLayout = useCallback((e: LayoutChangeEvent) => {
    scrollGeom.current.viewport = e.nativeEvent.layout.height;
    trackMorePosts();
  }, [trackMorePosts]);
  const handleContentSize = useCallback((_w: number, h: number) => {
    scrollGeom.current.content = h;
    trackMorePosts();
  }, [trackMorePosts]);
  const handleContinuationLayout = useCallback((e: LayoutChangeEvent) => {
    scrollGeom.current.continuation = e.nativeEvent.layout.height;
    trackMorePosts();
  }, [trackMorePosts]);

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

  const handleReplyPress = useCallback((cm: Comment) => openCommentSheet({ replyTo: cm }), [openCommentSheet]);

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
    // The post ends where "More posts" starts.
    const bodyEnd = g.content > 0 ? g.content - listBottomPadding - g.continuation : 0;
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

  const handleStartEdit = useCallback((comment: Comment) => openCommentSheet({ edit: comment }), [openCommentSheet]);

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
    onAddPart: () => openCommentSheet({}),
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
  } : undefined), [isPostAuthor, threadCreator, tokenId, comments, openCommentSheet, t]);
  const listRef = useRef<FlatList<never> | null>(null);
  const closeCommentMenu = commentMenu.menu.close;
  const commentScrollEvents = usePanelScrollEvents({ onScrollBeginDrag: closeCommentMenu }, screenFocused);

  // One object for every row: a fresh literal per row per render defeated
  // CommentItem's memo.
  // Keyed on the strings, not `item`, which changes with every comment count.
  const creatorAddress: string | undefined = item?.minter || (item as any)?.minterUser?.address;
  const creatorDisplayName: string | undefined = (item as any)?.minterUser?.displayName || (item as any)?.minterDisplayName;
  const creatorUsername: string | undefined = (item as any)?.minterUser?.username || (item as any)?.minterUsername;
  const postCreator = useMemo(
    () => ({ address: creatorAddress, displayName: creatorDisplayName, username: creatorUsername }),
    [creatorAddress, creatorDisplayName, creatorUsername],
  );

  // A part of the author's own thread, under the post.
  const renderThreadPart = useCallback((c: ThreadedComment) => (
    <View className="px-8">
      <CommentItem
        comment={c}
        isReply={c.depth > 0}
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
  ), [handleReplyPress, handleUserPress, openTipComment, tipTotals, tipTippers, viewerWallet, handleLikeComment, handleDislikeComment, handleReactComment, handleStartEdit, isOwnThread, handlePinComment, handleHideReply, address, handleReportComment, handleDeleteComment, handleCommentLongPress, tokenId, postCreator]);

  // Video and image posts open immersive, like YouTube and the web post page:
  // no top bar, the media edge to edge at the very top, and a floating back
  // button.
  // A text post also resolves to "image"; only one that carries a photo goes
  // immersive, or the back button would float over the caption.
  const immersive = !!item && IMMERSIVE_TYPES.has(resolveContentType(item)) &&
    (resolveContentType(item) !== "image" || (Array.isArray(item.imageUrls) && item.imageUrls.length > 0) || !!item.imageUrl || !!item.thumbnailUrl);

  // A text post opens on its author's post background, the look its profile
  // tile has (its own backdrop first, else the profile's).
  const textBg = useAuthorPostBg(item && !(item as any).isRepost && gridTileKind(item) === "text" ? (item as any) : null);
  const onBackdrop = useCallback((card: React.ReactElement) => {
    if (!textBg.bg || !item) return card;
    return (
      <ProfilePostBgArtContext.Provider value={textBg.art}>
        {/* The card is drawn as in System (white words, clear card) on the
            backdrop in every theme. A light backdrop gets a veil so they read. */}
        <DarkRoomProvider>
          <View className="dark-surface" style={styles.postBgHost}>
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
  // The post, a row into its comments, then more posts as the reader scrolls.
  // The comments and the typing box are the drawer's, on every kind of post: on
  // the page they ran on behind the box and the bottom bar.
  // The author's own parts still follow a text or video post, as on web.
  const threadOnPage = videoPost || (!immersive && authorThreadEntries.length > 0);
  // Arrived for one comment (a notification, a shared link): the drawer opens
  // on it, once. A part of the author's thread is already on the page.
  const arrivedRef = useRef<string | null>(null);
  const arrivalReady = !!item && restReady && !loading;
  const onAuthorPart = !!focusCommentId && threadOnPage && authorThreadIds.has(focusCommentId);
  useEffect(() => {
    if (!arrivalReady || !focusCommentId || arrivedRef.current === focusCommentId) return;
    arrivedRef.current = focusCommentId;
    if (!onAuthorPart) setCommentSheet({ highlight: focusCommentId });
  }, [arrivalReady, focusCommentId, onAuthorPart]);
  // The film stays in view above the drawer.
  const watching = !!commentSheet && videoPost;
  useEffect(() => {
    if (watching) listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, [watching]);
  const peekComment = useMemo(
    () => firstWrittenComment(comments, (c) => (threadOnPage && authorThreadIds.has(String(c.id))) || isAuthorBlocked(c.address)),
    [comments, threadOnPage, authorThreadIds],
  );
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
  const watchPage = island && !embedded && !!item &&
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
  const scrollToMedia = useCallback(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: true });
  }, []);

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
          onCommentPress={readComments}
        />
      ) : item ? (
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
              onCommentPress={readComments}
            />,
          )}
        </View>
      ) : loading ? (
        <View>
          <RouteBusyMark />
          <PostCreatorPlaceholder />
        </View>
      ) : privateError ? (
        <PageEmpty icon="lock" title={t("feed.privateContent")} body={t("feed.privateContentBody")} />
      ) : loadError === "failed" ? (
        <LoadErrorState art="posts" onRetry={() => fetchData()} />
      ) : loadError ? (
        <PageEmpty icon="posts" title={t("common.postNotFound")} />
      ) : null}
      {/* The author's thread is comment rows: it joins the post once the push
          has finished, with the rest of the comments, even when the comments
          arrived during the slide. */}
      {videoPost && (transitionSettled || embedded) && /^\d+$/.test(String(tokenId ?? "")) ? (
        <EarnNftStrip action="like_post" targetId={String(tokenId)} style={{ paddingHorizontal: 12, paddingTop: 12 }} />
      ) : null}
      {!!item && threadOnPage && (transitionSettled || embedded) && (authorThreadEntries.length > 0 || isPostAuthor) && (
        <ScenePane edge style={styles.threadPane}>
          <AuthorThreadBlock
            entries={authorThreadEntries}
            renderRow={renderThreadPart}
            summarize={(c) => (c.content || "").trim() || (c.imageUrl || c.gifUrl ? t("dm.photo") : c.videoUrl ? t("dm.video") : c.audioUrl ? t("dm.voiceNote") : "")}
            author={authorThreadTools}
          />
        </ScenePane>
      )}
      {!!item && !(commentsDisabled && displayCommentCount === 0) && (
        <PostCommentsPeek count={displayCommentCount} first={peekComment} onOpen={readComments} />
      )}
    </View>
  ), [item, authorThreadEntries, authorThreadTools, renderThreadPart, watchPage, watchBack, loading, privateError, loadError, fetchData, readComments, t, handleStageAnchor, transitionSettled, embedded, tokenId, onBackdrop, videoPost, threadOnPage, isPostAuthor, commentsDisabled, displayCommentCount, peekComment]);

  // The list is a pure component: it redraws whenever one of its props is a new
  // object, so each is rebuilt only when what it shows changes.
  const listHeader = useMemo(() => renderHeader(), [renderHeader]);
  const hasItem = !!item;
  const continuationLoadSignal = autoMorePosts ? morePostsSignal : undefined;
  const listFooter = useMemo(() => (
    <View>
      {hasItem && tokenId != null && transitionSettled && (
        <View onLayout={handleContinuationLayout}>
          <PostDetailContinuation currentPostId={String(tokenId)} profileFeed={profileFeed} loadMoreSignal={continuationLoadSignal} drawGate={morePostsGate} place={morePostsPlace} reading={readingDown} />
        </View>
      )}
    </View>
  ), [hasItem, tokenId, transitionSettled, handleContinuationLayout, profileFeed, continuationLoadSignal, morePostsGate, morePostsPlace, readingDown]);
  const listContentStyle = useMemo(() => ({ paddingHorizontal: 0, paddingBottom: listBottomPadding }), [listBottomPadding]);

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
      <SwipeBackList>
      <FlatList
        ref={listRef}
        scrollEnabled={!commentMenu.lifting}
        showsVerticalScrollIndicator={false}
        data={NO_ROWS}
        renderItem={null}
        // An element, not the function: FlatList treats a function as a
        // component type, so every new renderHeader identity (loading flips,
        // comment count changes) remounted the whole post card — a live post
        // restarted its stream and dropped an open reaction picker.
        ListHeaderComponent={listHeader}
        ListFooterComponent={listFooter}
        onEndReached={handleEndReached}
        onEndReachedThreshold={PAGE_LEAD}
        contentContainerStyle={listContentStyle}
        keyboardShouldPersistTaps="handled"
        onScroll={handleListScroll}
        {...commentScrollEvents}
        onTouchStart={closeCommentMenu}
        scrollEventThrottle={16}
        onLayout={handleListLayout}
        onContentSizeChange={handleContentSize}
      />
      </SwipeBackList>
      </Reanimated.View>
      </FrostedContent>
      </MenuViewport>
      {!!item && !embedded && <PostStageMiniPlayer tokenId={item?.tokenId ?? (item as any)?.id ?? tokenId} visible={showMini} onPress={scrollToMedia} />}
      {/* WhatsApp/IG-style context menu */}
      <CommentMenuHost
        controller={commentMenu}
        tokenId={tokenId}
        keyboardInset={0}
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

      {commentSheet && tokenId != null && (
        <CommentBottomSheet
          visible
          onClose={() => {
            setCommentSheet(null);
            // Pick up anything posted in the drawer.
            void fetchData();
          }}
          tokenId={tokenId}
          commentsDisabled={commentsDisabled}
          replyPolicy={(item as any)?.replyPolicy}
          forKids={!!(item as any)?.forKids}
          postCreator={postCreator}
          // The author's own straight comment is the next part of their thread.
          placeholder={isPostAuthor ? t("comments.threadParts.addPlaceholder") : undefined}
          split
          start={commentSheet.start}
          highlightCommentId={commentSheet.highlight}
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
