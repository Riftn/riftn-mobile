import LiveChatSearch, { LiveChatSearchPill, chatSearchPerson, rememberChatSearch, useChatSearch, type ChatSearchPerson } from "../components/LiveChat/LiveChatSearch";
import { copyChatMessageLink, useLinkedMessage } from "../libs/chatMessageLink";
import { useDraftState } from "../hooks/useDraftState";
import { FlatList } from "react-native-gesture-handler";
import SwipeToReply from "../components/Chat/SwipeToReply";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import {
  View,
  Text,
  ActivityIndicator,
  TouchableOpacity,
  ListRenderItemInfo,
  NativeSyntheticEvent,
  NativeScrollEvent,
  AppState,
  BackHandler,
  Keyboard,
  type GestureResponderEvent,
  Platform,
  StyleSheet,
} from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { DeHubLoader } from "../components/DeHubLoader";
import Icon from "../components/ui/Icon";
import GroupCallButtons from "../components/Call/GroupCallButtons";
import { PUBLIC_CHAT_CALL_ID } from "../libs/groupCall";
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import MessageSurface from "../components/DM/MessageSurface";
import ScreenHeader from "../components/ScreenHeader";
import ConfirmModal from "../components/common/ConfirmModal";
import LiveChatMessage from "../components/LiveChat/LiveChatMessage";
import { isAssistantAddress } from "../libs/assistant";
import CommunityMuteNotice from "../components/LiveChat/CommunityMuteNotice";
import { ReactionArrivalScope } from "../components/ChatReactions/ReactionArrival";
import { LiveChatLens } from "../components/LiveChat/LiveChatLens";
import { formatCount } from "../libs/format-count";
import ChatTextSizeButton from "../components/LiveChat/ChatTextSizeButton";
import PublicChatHeaderMenu from "../components/LiveChat/PublicChatHeaderMenu";
import { useWhaleChat, WhaleChatButton, WhaleChatTabs, WhaleLocked } from "../components/LiveChat/WhaleChat";
import { CommunityChatPanel } from "../components/Communities/CommunityChatPanel";
import { whaleSwipe } from "../libs/whale-chat";
import CatchUpSheet, { runCatchUp } from "../components/Communities/CatchUpSheet";
import { isCatchUpCommand, type CatchUpPeriod } from "../libs/community-recap";
import LiveChatInput from "../components/LiveChat/LiveChatInput";
import LiveChatContextMenu from "../components/LiveChat/LiveChatContextMenu";
import type { TranslateToggle } from "../components/ui/TranslateButton";
import type { MessageLayout } from "../components/LiveChat/LiveChatContextMenu";
import PinnedMessagesBar from "../components/LiveChat/PinnedMessagesBar";
import { useKeyboardRide } from "../hooks/useKeyboardRide";
import WhenOpened from "../components/ui/WhenOpened";
import { useLiveChat } from "../hooks/useLiveChat";
import { useUser } from "../context/AuthContext";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import {
  banUser as banUserApi,
  unbanUser as unbanUserApi,
  pinMessage as pinMessageApi,
  unpinMessage as unpinMessageApi,
  uploadLiveChatImage,
} from "../services/livechat.service";
import { openCroppedImagePicker } from "../libs/assets.util";
import { clipboardImageFile } from "../libs/clipboard-image";
import { runWithPermissions } from "../libs/permissions.util";
import { toastError, toastSuccess } from "../libs/toast";
import ForwardPickerModal from "../components/DM/ForwardPickerModal";
import { forwardPublicChatLine } from "../services/dm/dm.api";
import { useDmContacts } from "../store/dm.store";
import type { LiveChatMessageData, LiveChatUser, SendMessagePayload } from "../services/livechat.service";
import { UnreadMarker, UnreadJumpButton, MentionJumpButton } from "../components/DM/UnreadJump";
import type { UnreadAnchor } from "../libs/chatUnreadAnchor";
import { anchorFromReadSpot } from "../libs/chatReadPosition";
import { useChatReadPosition } from "../hooks/useChatReadPosition";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackParamList } from "../navigation/types";
import { ShareLinks } from "../navigation/linking.config";
import { getNFT } from "../services/nft.service";
import { videoNeedsAccess } from "../libs/video-access";
import { setPublicChatOpen } from "../libs/public-chat-alerts";
import { hideLineForMe, useHiddenLines } from "../libs/public-chat-hidden";
import DeleteMessageSheet, { resolveDelete, type DeleteRequest } from "../components/DM/DeleteMessageSheet";
import { publicChatUnread } from "../hooks/usePublicChatUnread";
import { HOLD_LIFT_TIMING, HOLD_SETTLE_TIMING } from "../components/ui/HoldSheet";

/** How a message author is named in the ban and unban prompts. */
const senderName = (msg: LiveChatMessageData) =>
  msg.sender?.displayName || msg.sender?.username || msg.senderAddress?.slice(0, 8) || "";

/** Returns a readable date label for message grouping */
const getDateLabel = (iso: string, t: TFunction, lang?: string): string => {
  const d = new Date(iso);
  const now = new Date();
  const isToday = d.toDateString() === now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(yesterday.getDate() - 1);
  const isYesterday = d.toDateString() === yesterday.toDateString();
  if (isToday) return t("explorePage.today");
  if (isYesterday) return t("common.yesterday");
  return d.toLocaleDateString(lang || undefined, { month: "short", day: "numeric", year: "numeric" });
};

/** Insert date separators between messages from different days */
/** Older pages Public Chat may pull in at open to reach where you left off. */
/** Holds the line being read when older history is added above it. */
const MAINTAIN_POSITION = { minIndexForVisible: 0 } as const;

const MAX_READ_SPOT_PAGES = 10;
/** Longest the list stays hidden waiting for the unread line before it opens at the newest. */
const REVEAL_CAP_MS = 1800;

type ListItem =
  | { type: "message"; data: LiveChatMessageData }
  | { type: "date"; label: string; key: string };

const buildListItems = (
  messages: LiveChatMessageData[],
  t: TFunction,
  lang?: string,
  pinnedMessages?: LiveChatMessageData[],
): ListItem[] => {
  // Merge any pinned messages not already in the main messages array so they
  // can be scrolled to even if they're older than the loaded message window.
  const messageIds = new Set(messages.map((m) => m._id));
  const extraPinned = (pinnedMessages || []).filter((m) => !messageIds.has(m._id));
  const allMessages =
    extraPinned.length > 0
      ? [...messages, ...extraPinned].sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
        )
      : messages;

  const items: ListItem[] = [];
  let lastDate = "";
  for (const msg of allMessages) {
    const dateLabel = getDateLabel(msg.createdAt, t, lang);
    if (dateLabel !== lastDate) {
      const d = new Date(msg.createdAt);
      items.push({ type: "date", label: dateLabel, key: `date-${d.toDateString()}` });
      lastDate = dateLabel;
    }
    items.push({ type: "message", data: msg });
  }
  return items;
};

const LiveChatScreen: React.FC = () => {
  const { t, i18n } = useTranslation();
  const user = useUser();
  const account = user?.walletAddress || user?.address || "";
  const whale = useWhaleChat(account);
  const whalesOn = whale.tab === "whales";
  const [whalesSeen, setWhalesSeen] = useState(false);
  useEffect(() => { if (whalesOn) setWhalesSeen(true); }, [whalesOn]);
  // A sideways flick on either chat switches tabs while both are open.
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const onSwipeStart = useCallback((e: { nativeEvent: { pageX: number; pageY: number; touches?: unknown[] } }) => {
    swipeStart.current = whale.show && (e.nativeEvent.touches?.length ?? 1) === 1 ? { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY } : null;
  }, [whale.show]);
  const cancelTabSwipe = useCallback(() => { swipeStart.current = null; }, []);
  const onSwipeEnd = useCallback((e: { nativeEvent: { pageX: number; pageY: number } }) => {
    const s0 = swipeStart.current;
    swipeStart.current = null;
    if (!s0 || !whale.show) return;
    const next = whaleSwipe(e.nativeEvent.pageX - s0.x, e.nativeEvent.pageY - s0.y);
    if (next) whale.setTab(next);
  }, [whale]);
  const { showUserProfile } = useUserProfileSheet();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<AppStackParamList, ScreenNames.LiveChat>>();
  const sharedTokenId = route.params?.sharedLiveTokenId;
  const roomId = route.params?.roomId || 'global';
  const pendingShareId = account && typeof sharedTokenId === "string" && /^[1-9]\d*$/.test(sharedTokenId)
    ? sharedTokenId : undefined;
  const [confirmedShare, setConfirmedShare] = useState<{ tokenId: string; account: string } | null>(null);
  const sharedLiveUrl = confirmedShare && pendingShareId === confirmedShare.tokenId && confirmedShare.account === account
    ? ShareLinks.post(confirmedShare.tokenId)
    : undefined;
  const clearSharedLive = useCallback(() => {
    setConfirmedShare(null);
    navigation.setParams({ sharedLiveTokenId: undefined });
  }, [navigation]);
  useFocusEffect(useCallback(() => {
    if (!pendingShareId) return;
    let cancelled = false;
    const unavailable = () => {
      if (cancelled) return;
      toastError(t("profile.replyThread.postUnavailable"));
      clearSharedLive();
    };
    void getNFT(pendingShareId).then(({ result: post }) => {
      if (cancelled) return;
      if (String(post?.tokenId) !== pendingShareId || post.isDeleted || post.isHidden
        || (post.visibility && post.visibility !== "public")
        || post.plans?.length || post.plansDetails?.length || videoNeedsAccess(post)) {
        unavailable();
        return;
      }
      setConfirmedShare({ tokenId: pendingShareId, account });
    }, unavailable);
    return () => { cancelled = true; };
  }, [account, clearSharedLive, pendingShareId, t]));
  // The composer rides the keys frame by frame (hooks/useKeyboardRide) and
  // the list rides with it, so the newest lines go up with the keyboard
  // instead of disappearing under it.
  const keyboard = useKeyboardRide();
  // The composer grows with a reply strip, an attachment preview or multiline
  // text, so the list pads by its measured height rather than a fixed guess
  // that let the newest messages slide under it.
  const [composerHeight, setComposerHeight] = useState(80);
  const listBottomPadding = composerHeight + 8;

  // Tell the alert engine the room is on screen. It drops its own connection
  // while this is true: there is nothing to announce to someone already
  // reading, and a second socket into the room this screen holds is waste.
  useFocusEffect(
    useCallback(() => {
      const sync = () => {
        const reading = AppState.currentState === "active";
        setPublicChatOpen(reading);
      };
      sync();
      const subscription = AppState.addEventListener("change", sync);
      return () => {
        subscription.remove();
        setPublicChatOpen(false);
      };
    }, []),
  );

  const {
    connected,
    joining,
    messages,
    room,
    isBanned,
    isModerator,
    canSend,
    typingUsers,
    onlineCount,
    loadingMore,
    hasMore,
    sendMessage,
    editMessage,
    deleteMessage,
    addReaction,
    removeReaction,
    setTyping,
    loadMoreMessages,
    hasNewer,
    jumpToMessage,
    loadNewerMessages,
    backToLatest,
    reconnect,
    updateBannedList,
    communityMute,
    staff,
    toggleDownvote,
  } = useLiveChat(roomId === 'global' ? undefined : roomId);
  // Community moderation (downvotes) is Public Chat's only, never a topic room.
  const isPublicRoom = roomId === 'global';
  const communityMuted = isPublicRoom && !!communityMute && communityMute.until > Date.now();
  const handleDownvote = useCallback((messageId: string) => toggleDownvote(messageId), [toggleDownvote]);
  // Signed out, a line has no downvote button (the server would refuse it).
  const downvoteFor = useCallback(
    (msg: LiveChatMessageData) =>
      account && isPublicRoom && !isAssistantAddress(msg.senderAddress) && !staff.includes((msg.senderAddress || "").toLowerCase())
        ? handleDownvote
        : undefined,
    [account, isPublicRoom, staff, handleDownvote],
  );

  const [replyingTo, setReplyingTo] = useDraftState<LiveChatMessageData | null>("public:reply", null);
  const [showReactionPicker, setShowReactionPicker] = useState<string | null>(null);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [showCatchUp, setShowCatchUp] = useState(false);
  const requestRecap = useCallback((choice: { period: CatchUpPeriod } | { text: string }) => {
    if (!account) return;
    void runCatchUp({ communityId: "global", walletAddress: account, t, lang: i18n.language, navigation, ...choice });
  }, [account, i18n.language, navigation, t]);
  /**
   * A picture chosen from the library. `url` appears once it has uploaded —
   * the send is held until then, so a failed upload costs the picture and not
   * the caption the reader had already typed.
   */
  const [attachment, setAttachment] = useState<{ uri: string; url?: string } | null>(null);
  const [attachmentBusy, setAttachmentBusy] = useState(false);
  /** Identifies the pick an upload belongs to, so a replaced one cannot win. */
  const attachmentToken = useRef(0);
  const [contextMenuVisible, setContextMenuVisible] = useState(false);
  const [contextMenuMessage, setContextMenuMessage] = useState<LiveChatMessageData | null>(null);
  const [contextMenuLayout, setContextMenuLayout] = useState<MessageLayout | null>(null);
  const [contextMenuTranslate, setContextMenuTranslate] = useState<TranslateToggle | undefined>(undefined);
  const [editingMessage, setEditingMessage] = useState<LiveChatMessageData | null>(null);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  // Search: one box for people and text. "list" covers the chat with what it
  // found; "chat" is the room opened on one result, with a pill to step on.
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [searchPerson, setSearchPerson] = useState<ChatSearchPerson | null>(null);
  const [searchView, setSearchView] = useState<"list" | "chat">("list");
  const [activeHit, setActiveHit] = useState(-1);
  const [jumping, setJumping] = useState(false);
  /** A line to scroll to and flash once the list holds it. */
  const [pendingFocus, setPendingFocus] = useState<string | null>(null);
  const search = useChatSearch(searchOpen, searchText, searchPerson?.address ?? null);
  const [confirmModal, setConfirmModal] = useState<{
    visible: boolean;
    title: string;
    description?: string;
    confirmText: string;
    confirmKind: "primary" | "danger" | "neutral";
    onConfirm: () => void;
  }>({ visible: false, title: "", confirmText: "", confirmKind: "primary", onConfirm: () => {} });
  const flatListRef = useRef<FlatList>(null);
  const listTouchRef = useRef<{ x: number; y: number } | null>(null);
  const onListTouchStart = useCallback((e: GestureResponderEvent) => {
    listTouchRef.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
  }, []);
  const onListTouchEnd = useCallback((e: GestureResponderEvent) => {
    const start = listTouchRef.current;
    listTouchRef.current = null;
    if (!start) return;
    if (Math.abs(e.nativeEvent.pageX - start.x) > 10 || Math.abs(e.nativeEvent.pageY - start.y) > 10) return;
    if (Keyboard.isVisible()) Keyboard.dismiss();
  }, []);
  // Empty space under the last line (a short chat): that much keyboard can
  // rise before the list has to move.
  const listSlack = useSharedValue(0);
  const isAtBottomRef = useRef(true);
  // Mirrors isAtBottomRef for the jump-to-latest button: a ref alone never
  // re-renders, so scrolling up did not show the button until something else did.
  const [atBottom, setAtBottom] = useState(true);
  const messagesRef = useRef<LiveChatMessageData[]>([]);
  messagesRef.current = messages;
  const contentHeightRef = useRef(0);
  const measuredFirstMessage = useRef<string | undefined>(undefined);
  const layoutHeightRef = useRef(0);
  const scrollOffsetRef = useRef(0);
  const hasInitialScrolledRef = useRef(false);
  const initialRevealFrame = useRef<number | null>(null);
  const [initialScrollDone, setInitialScrollDone] = useState(false);

  const myAddress = useMemo(
    () => (user?.walletAddress || user?.address || "").toLowerCase(),
    [user]
  );

  // Lines deleted "for me" only (libs/public-chat-hidden).
  const hiddenLines = useHiddenLines(myAddress);
  const shownMessages = useMemo(
    () => (hiddenLines.size ? messages.filter((m) => !hiddenLines.has(m._id)) : messages),
    [messages, hiddenLines],
  );
  const listItems = useMemo(
    () => buildListItems(shownMessages, t, i18n.language, room?.pinnedMessages),
    [shownMessages, room?.pinnedMessages, t, i18n.language],
  );

  const scrollEpoch = useRef(0);
  useEffect(() => () => { scrollEpoch.current++; }, []);
  const scrollToBottom = useCallback((animated = true) => {
    const epoch = ++scrollEpoch.current;
    const maxOffset = contentHeightRef.current - layoutHeightRef.current;
    if (maxOffset > 0) {
      // From far up an animated scroll crawls through unmeasured rows and
      // stutters: hop to just over a screen above the end, then glide.
      const lead = Math.round(layoutHeightRef.current * 1.25);
      if (animated && maxOffset - scrollOffsetRef.current > lead) {
        flatListRef.current?.scrollToOffset({ offset: maxOffset - lead, animated: false });
        requestAnimationFrame(() => {
          if (epoch === scrollEpoch.current) flatListRef.current?.scrollToOffset({ offset: maxOffset, animated: true });
        });
        return;
      }
      flatListRef.current?.scrollToOffset({ offset: maxOffset, animated });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Content measurement owns following the tail. A second delayed animated
  // scroll here used to race it when cached and server history both arrived.
  useEffect(() => () => {
    if (initialRevealFrame.current !== null) cancelAnimationFrame(initialRevealFrame.current);
  }, []);

  const handleContentSizeChange = useCallback((_w: number, h: number) => {
    contentHeightRef.current = h;
    listSlack.value = Math.max(0, layoutHeightRef.current - h);
    const firstId = messagesRef.current[0]?._id;
    const prepended = measuredFirstMessage.current !== undefined &&
      measuredFirstMessage.current !== firstId;
    measuredFirstMessage.current = firstId;

    // ── Phase 1: initial setup (list hidden via opacity 0) ──
    if (!hasInitialScrolledRef.current) {
      if (messagesRef.current.length === 0 || layoutHeightRef.current === 0) return;
      if (initialRevealFrame.current !== null) {
        cancelAnimationFrame(initialRevealFrame.current);
        initialRevealFrame.current = null;
      }

      // History that fits on one screen is already "at the bottom". Content
      // size only reports again when it changes, so returning here left the
      // list at opacity 0 for good.
      if (h <= layoutHeightRef.current) {
        hasInitialScrolledRef.current = true;
        scrollOffsetRef.current = 0;
        setInitialScrollDone(true);
        return;
      }

      flatListRef.current?.scrollToOffset({ offset: h - layoutHeightRef.current, animated: false });

      // Give the list a frame to apply the offset, then reveal after the final
      // measured size has stayed stable for a frame.
      initialRevealFrame.current = requestAnimationFrame(() => {
        initialRevealFrame.current = requestAnimationFrame(() => {
          initialRevealFrame.current = null;
          hasInitialScrolledRef.current = true;
          const finalOffset = Math.max(0, contentHeightRef.current - layoutHeightRef.current);
          flatListRef.current?.scrollToOffset({ offset: finalOffset, animated: false });
          scrollOffsetRef.current = finalOffset;
          setInitialScrollDone(true);
        });
      });
      return;
    }

    // ── Phase 2: normal operation ──
    if (composerGrowth.current) {
      applyComposerGrowth();
      return;
    }
    // Older lines loaded above a reader who scrolled up are held in place by
    // the list itself (maintainVisibleContentPosition). Correcting the offset
    // here as well only caught the first measure: the rest of the page was
    // drawn in later batches, so on Android the view still jumped to the top.
    if (prepended && !isAtBottomRef.current) return;
    if (isAtBottomRef.current) {
      scrollToBottom(false);
    }
  }, [scrollToBottom]);

  // A first page that fits on one screen can never be scrolled up from: keep
  // reading back until it fills the screen or the history runs out.
  useEffect(() => {
    if (!initialScrollDone || !hasMore || loadingMore || messages.length === 0) return;
    if (contentHeightRef.current > 0 && contentHeightRef.current <= layoutHeightRef.current) loadMoreMessages();
  }, [initialScrollDone, hasMore, loadingMore, messages.length, loadMoreMessages]);

  const handleLayout = useCallback((e: { nativeEvent: { layout: { height: number } } }) => {
    layoutHeightRef.current = e.nativeEvent.layout.height;
    listSlack.value = Math.max(0, layoutHeightRef.current - contentHeightRef.current);
  }, [listSlack]);

  // The reply strip (or an attachment, or a second line of text) makes the
  // composer taller. Scroll by the same amount so the lines that were just
  // above it stay just above it, rather than the newest one going under it.
  const prevComposerHeight = useRef(composerHeight);
  const composerGrowth = useRef(0);
  const applyComposerGrowth = useCallback(() => {
    const delta = composerGrowth.current;
    if (!delta) return;
    composerGrowth.current = 0;
    // Not clamped to the measured content: the list may not have reported its
    // new padding yet, and the scroll view clamps to the real end itself.
    const next = Math.max(0, scrollOffsetRef.current + delta);
    flatListRef.current?.scrollToOffset({ offset: next, animated: false });
    scrollOffsetRef.current = next;
  }, []);
  useEffect(() => {
    const delta = composerHeight - prevComposerHeight.current;
    prevComposerHeight.current = composerHeight;
    if (!delta || !hasInitialScrolledRef.current) return;
    // Applied once the list has measured its new padding (the content-size
    // callback below), with a fallback for a size change it never reports.
    composerGrowth.current += delta;
    const timer = setTimeout(applyComposerGrowth, 80);
    return () => clearTimeout(timer);
  }, [composerHeight, applyComposerGrowth]);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      // Programmatic positioning during the hidden initial render is not a
      // reader scrolling up. In particular, it must not fetch older history.
      if (!hasInitialScrolledRef.current) return;
      const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
      scrollOffsetRef.current = contentOffset.y;
      const distanceFromBottom = contentSize.height - layoutMeasurement.height - contentOffset.y;
      // An older stretch opened from search has no "bottom" to follow: its
      // end reads the next lines on, it does not pin the list there.
      const nextAtBottom = distanceFromBottom <= 12 && !hasNewer;
      // Same-value sets bail out in React, so this re-renders only on a flip.
      setAtBottom(nextAtBottom);
      isAtBottomRef.current = nextAtBottom;
      if (hasNewer && distanceFromBottom < 300) loadNewerMessages();

      // Load more when scrolled near top (not during initial setup)
      if (hasInitialScrolledRef.current && contentOffset.y < 100 && hasMore && !loadingMore) {
        loadMoreMessages();
      }
    },
    [hasMore, loadingMore, loadMoreMessages, hasNewer, loadNewerMessages]
  );

  // ─── Where you left off ──────────────────────────────────────────────────
  // Signed in, Public Chat opens on the first line you haven't seen (saved on
  // the server, same spot as the website) under an "Unread messages" line.
  const readSpot = useChatReadPosition(myAddress ? `live:${roomId}` : null);
  const openedAtRef = useRef(Date.now());
  const [unreadAnchor, setUnreadAnchor] = useState<UnreadAnchor | null>(null);
  const [readDecided, setReadDecided] = useState(false);
  const readSpotPagesRef = useRef(0);
  const readTrackingRef = useRef(false);
  const unreadPlacedRef = useRef(false);
  // Every message below the screen: the number on the scroll-down button.
  const [linesBelow, setLinesBelow] = useState(0);
  const [unreadMarkerAbove, setUnreadMarkerAbove] = useState(false);
  const [unreadMarkerSeen, setUnreadMarkerSeen] = useState(false);
  // The list stays hidden until it is where it opens: at the newest line, or
  // on the unread line once that is known. Showing it at the newest line and
  // then jumping up to the unread line made the chat jolt on every open.
  // Capped, so a slow read spot still opens at the newest line.
  const [landed, setLanded] = useState(false);
  useEffect(() => {
    if (!initialScrollDone || landed) return;
    const timer = setTimeout(() => setLanded(true), REVEAL_CAP_MS);
    return () => clearTimeout(timer);
  }, [initialScrollDone, landed]);
  useEffect(() => {
    if (readDecided || !initialScrollDone || !messages.length || !readSpot.ready) return;
    const decide = (anchor: UnreadAnchor | null) => {
      setReadDecided(true);
      setUnreadAnchor(anchor);
      if (anchor) isAtBottomRef.current = false;
      else {
        readTrackingRef.current = true;
        setLanded(true);
      }
    };
    if (!readSpot.opening || hasNewer) { decide(null); return; }
    const lines = messages.map((m) => ({
      id: m._id,
      mine: !!myAddress && (m.senderAddress || m.sender?.address || "").toLowerCase() === myAddress,
      at: m.createdAt,
      skip: !!m.isDeleted || m.messageType === "system",
    }));
    const found = anchorFromReadSpot(lines, readSpot.opening, hasMore, openedAtRef.current);
    if (found.kind === "older") {
      if (readSpotPagesRef.current < MAX_READ_SPOT_PAGES) {
        if (!loadingMore) {
          readSpotPagesRef.current += 1;
          loadMoreMessages();
        }
        return;
      }
      const theirs = lines.filter((l) => !l.mine && !l.skip);
      decide(theirs.length ? { id: theirs[0].id, ids: theirs.map((l) => l.id), count: theirs.length } : null);
      return;
    }
    decide(found.kind === "anchor" ? found.anchor : null);
  }, [readDecided, initialScrollDone, messages, readSpot.ready, readSpot.opening, hasNewer, hasMore, loadingMore, loadMoreMessages, myAddress]);

  const listItemsRef = useRef(listItems);
  listItemsRef.current = listItems;
  const unreadAnchorRef = useRef(unreadAnchor);
  unreadAnchorRef.current = unreadAnchor;
  const indexOfMessage = (id: string) => listItemsRef.current.findIndex((item) => item.type === "message" && item.data._id === id);

  // Land on the marker: its row at the top of the screen.
  useEffect(() => {
    if (!unreadAnchor || unreadPlacedRef.current) return;
    const index = indexOfMessage(unreadAnchor.id);
    if (index < 0) return;
    const timer = requestAnimationFrame(() => {
      if (unreadPlacedRef.current) return;
      scrollEpoch.current++;
      unreadPlacedRef.current = true;
      isAtBottomRef.current = false;
      setAtBottom(false);
      try {
        flatListRef.current?.scrollToIndex({ index, animated: false, viewPosition: 0 });
      } catch { /* onScrollToIndexFailed */ }
      // Shown once the rows at the marker have drawn.
      requestAnimationFrame(() => requestAnimationFrame(() => setLanded(true)));
      setTimeout(() => {
        readTrackingRef.current = true;
        reportReadSpotRef.current();
      }, 250);
    });
    return () => cancelAnimationFrame(timer);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unreadAnchor, listItems]);

  const visibleRangeRef = useRef<{ min: number; max: number } | null>(null);
  const scrollRetryRef = useRef(0);
  const reportReadSpotRef = useRef(() => {});
  reportReadSpotRef.current = () => {
    const range = visibleRangeRef.current;
    if (!range || !readTrackingRef.current || AppState.currentState !== "active") return;
    const list = listItemsRef.current;
    for (let i = range.max; i >= range.min; i--) {
      const item = list[i];
      if (!item || item.type !== "message") continue;
      publicChatUnread.catchUp(account, Date.parse(item.data.createdAt));
      readSpot.report(item.data._id, item.data.createdAt);
      return;
    }
  };
  const rowPositions = useMemo(() => {
    const after = new Array<number>(listItems.length);
    let count = 0;
    let marker = -1;
    for (let i = listItems.length - 1; i >= 0; i--) {
      after[i] = count;
      const row = listItems[i];
      if (row.type !== "message") continue;
      if (row.data._id === unreadAnchor?.id) marker = i;
      count++;
    }
    return { after, marker };
  }, [listItems, unreadAnchor]);
  const positionsRef = useRef(rowPositions);
  positionsRef.current = rowPositions;
  const refreshUnreadJump = useCallback(() => {
    const range = visibleRangeRef.current;
    if (!range) return;
    const { after, marker: at } = positionsRef.current;
    setLinesBelow(after[range.max] ?? 0);
    setUnreadMarkerAbove(at >= 0 && at < range.min);
    if (at >= range.min && at <= range.max) setUnreadMarkerSeen(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(refreshUnreadJump, [rowPositions, refreshUnreadJump]);
  // ─── Replies and mentions since you last read ────────────────────────────
  // Telegram's "@" bubble: a line that answers you or tags you, newer than
  // your read spot, stays in the bubble until it has been on screen.
  const [pingsSeen, setPingsSeen] = useState<ReadonlySet<string>>(() => new Set());
  const pingsSince = useMemo(() => {
    if (!readDecided) return null;
    const at = readSpot.opening?.at ? Date.parse(readSpot.opening.at) : NaN;
    return Number.isFinite(at) ? at : openedAtRef.current;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readDecided]);
  const pingsMe = useCallback((m: LiveChatMessageData) => {
    if (!myAddress || m.isDeleted || m.messageType === "system") return false;
    if ((m.senderAddress || m.sender?.address || "").toLowerCase() === myAddress) return false;
    if ((m.replyToSenderAddress || "").toLowerCase() === myAddress) return true;
    return !!m.mentions?.some((x) => (x.address || "").toLowerCase() === myAddress);
  }, [myAddress]);
  const pings = useMemo(() => {
    if (pingsSince === null) return [] as LiveChatMessageData[];
    return messages
      .filter((m) => pingsMe(m) && !pingsSeen.has(m._id) && (Date.parse(m.createdAt) || 0) > pingsSince)
      .sort((a, b) => (Date.parse(a.createdAt) || 0) - (Date.parse(b.createdAt) || 0));
  }, [messages, pingsMe, pingsSeen, pingsSince]);
  const pingsMeRef = useRef(pingsMe);
  pingsMeRef.current = pingsMe;
  const markPingsSeen = useCallback((ids: string[]) => {
    if (!ids.length) return;
    setPingsSeen((prev) => {
      if (ids.every((id) => prev.has(id))) return prev;
      const next = new Set(prev);
      ids.forEach((id) => next.add(id));
      return next;
    });
  }, []);
  const jumpToPing = useCallback(async () => {
    const target = pings[0];
    if (!target) return;
    markPingsSeen([target._id]);
    isAtBottomRef.current = false;
    setAtBottom(false);
    if (indexOfMessage(target._id) >= 0) {
      highlightAndScrollRef.current(target._id);
      return;
    }
    const found = await jumpToMessage(target._id);
    if (found) setPendingFocus(target._id);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pings, markPingsSeen, jumpToMessage]);
  const highlightAndScrollRef = useRef<(id: string) => void>(() => {});

  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: Array<{ index: number | null; item?: any }> }) => {
    const idx = viewableItems.map((v) => v.index).filter((i): i is number => typeof i === "number");
    visibleRangeRef.current = idx.length ? { min: Math.min(...idx), max: Math.max(...idx) } : null;
    markPingsSeen(
      viewableItems
        .map((v) => v.item)
        .filter((item) => item?.type === "message" && pingsMeRef.current(item.data))
        .map((item) => item.data._id as string),
    );
    refreshUnreadJump();
    reportReadSpotRef.current();
  }).current;
  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 10 }).current;
  const scrollToUnreadMarker = useCallback(() => {
    const anchor = unreadAnchorRef.current;
    if (!anchor) return;
    const index = indexOfMessage(anchor.id);
    if (index < 0) return;
    scrollEpoch.current++;
    scrollRetryRef.current = 0;
    isAtBottomRef.current = false;
    try {
      flatListRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0 });
    } catch { /* onScrollToIndexFailed */ }
    setUnreadMarkerSeen(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Leave an older stretch and show the newest lines again. */
  const goToLatest = useCallback(async () => {
    await backToLatest();
    isAtBottomRef.current = true;
    setAtBottom(true);
    setTimeout(() => scrollToBottom(false), 150);
  }, [backToLatest, scrollToBottom]);

  /**
   * Pick a picture. Cropped and re-encoded as JPEG on the way out, because the
   * upload function's allow-list is jpeg/png/gif/webp and a phone library is
   * full of HEIC — an uncropped pick was rejected at the edge with a message
   * nobody would have understood.
   */
  /**
   * Pick a picture, and start uploading it straight away.
   *
   * Uploading on pick rather than on send is what keeps a failure cheap: the
   * composer clears its text the moment send is pressed, so an upload that
   * fails at that point would take the caption with it. Here the picture is
   * already a URL by the time anyone presses send, and a failure lands while
   * they are still typing, with the caption untouched.
   *
   * Cropped and re-encoded as JPEG on the way out, because the upload
   * function's allow-list is jpeg/png/gif/webp and a phone library is full of
   * HEIC — an uncropped pick was rejected at the edge with a message nobody
   * would have understood.
   */
  const attachUri = useCallback(async (uri: string) => {
    const token = ++attachmentToken.current;
    setAttachment({ uri });
    setAttachmentBusy(true);
    try {
      const name = uri.split("/").pop() || "photo.jpg";
      const { url } = await uploadLiveChatImage(uri, "image/jpeg", name, myAddress);
      // A second pick while this one was in flight owns the composer now.
      if (token !== attachmentToken.current) return;
      setAttachment({ uri, url });
    } catch (e) {
      console.error("[LiveChat] image upload failed", e);
      if (token !== attachmentToken.current) return;
      setAttachment(null);
      toastError(t("liveChat.attachFailed", "Couldn't send that photo."));
    } finally {
      if (token === attachmentToken.current) setAttachmentBusy(false);
    }
  }, [myAddress, t]);

  const handlePickImage = useCallback(async () => {
    await runWithPermissions(["photos"], async () => {
      let uri: string | null = null;
      try {
        uri = await openCroppedImagePicker({
          width: 1200,
          height: 900,
          free: true,
          forceJpg: true,
          quality: 0.85,
        });
      } catch (e: unknown) {
        const err = e as { code?: string };
        if (err?.code !== "E_PICKER_CANCELLED") {
          console.error("[LiveChat] image picker error", e);
        }
        return;
      }
      if (!uri) return;
      await attachUri(uri);
    });
  }, [attachUri]);

  /** A copied screenshot or picture, uploaded the same way as a pick. */
  const handlePasteImage = useCallback(async () => {
    try {
      const file = await clipboardImageFile();
      if (!file) return;
      if (file.size && file.size > 10 * 1024 * 1024) {
        toastError(t("dm.attachTooLarge", { defaultValue: "That file is over the {{size}} MB limit.", size: 10 }));
        return;
      }
      await attachUri(file.uri);
    } catch (e) {
      console.error("[LiveChat] paste image error", e);
    }
  }, [attachUri, t]);

  const handleRemoveAttachment = useCallback(() => {
    attachmentToken.current += 1;
    setAttachment(null);
    setAttachmentBusy(false);
  }, []);

  const handleSend = useCallback(
    async (content: string, replyTo?: string, audioUrl?: string, audioDuration?: number) => {
      if (editingMessage) {
        if (!(await editMessage(editingMessage._id, content))) {
          toastError(t("liveChat.editFailed"));
          return false;
        }
        setEditingMessage(null);
        return true;
      }
      if (account && !isBanned && !attachment && !audioUrl && !replyTo && isCatchUpCommand(content)) {
        requestRecap({ text: content });
        return true;
      }
      // Writing while reading an older stretch: the new line belongs at the
      // end of the room, so go there first.
      if (hasNewer) await goToLatest();
      // A picture that has finished uploading takes the send: it carries the
      // text as its caption, so the two must not go out as two messages. One
      // still uploading cannot be sent at all — the composer's send button is
      // held while attachmentBusy is true.
      if (attachment?.url) {
        const media: SendMessagePayload = {
          content,
          messageType: "media",
          media: [{ url: attachment.url, type: "image", mimeType: "image/jpeg" }],
        };
        if (replyTo) media.replyTo = replyTo;
        if (!(await sendMessage(media))) return false;
        attachmentToken.current += 1;
        setAttachment(null);
        setReplyingTo.complete(replyingTo, null);
        isAtBottomRef.current = true;
        setTimeout(() => scrollToBottom(true), 300);
        return true;
      }
      const payload: SendMessagePayload = { content };
      if (replyTo) payload.replyTo = replyTo;
      if (audioUrl) {
        payload.messageType = "audio";
        payload.audioUrl = audioUrl;
        payload.audioDuration = audioDuration;
      }
      if (!(await sendMessage(payload))) return false;
      isAtBottomRef.current = true;
      setTimeout(() => scrollToBottom(true), 300);
      return true;
    },
    [sendMessage, scrollToBottom, editingMessage, editMessage, attachment, replyingTo, setReplyingTo, hasNewer, goToLatest, t, account, isBanned, requestRecap]
  );

  const handleGifPicked = useCallback(
    async (url: string) => {
      setShowGifPicker(false);
      const payload: SendMessagePayload = {
        messageType: "gif",
        gif: {
          provider: "giphy",
          gifId: url,
          url,
          previewUrl: url,
          width: 240,
          height: 180,
        },
      };
      if (replyingTo?._id) payload.replyTo = replyingTo._id;
      if (!(await sendMessage(payload))) return;
      setReplyingTo.complete(replyingTo, null);
      setTimeout(() => flatListRef.current?.scrollToEnd({ animated: true }), 100);
    },
    [sendMessage, replyingTo, setReplyingTo]
  );

  const handleReply = useCallback((msg: LiveChatMessageData) => {
    setReplyingTo(msg);
  }, [setReplyingTo]);

  const handleCancelReply = useCallback(() => {
    setReplyingTo.complete(replyingTo, null);
  }, [replyingTo, setReplyingTo]);

  // Your own line whose "who reacted" list is open.
  const [reactorsFor, setReactorsFor] = useState<string | null>(null);
  const closeReactors = useCallback(() => setReactorsFor(null), []);

  const handleSelectReaction = useCallback(
    (messageId: string, emoji: string) => {
      const msg = messagesRef.current.find((m) => m._id === messageId);
      const alreadyReacted = msg?.reactions?.[emoji]?.includes(myAddress);
      if (alreadyReacted) {
        removeReaction(messageId, emoji);
      } else {
        addReaction(messageId, emoji);
      }
      setShowReactionPicker(null);
    },
    [myAddress, addReaction, removeReaction]
  );

  const showConfirm = useCallback(
    (opts: {
      title: string;
      description?: string;
      confirmText: string;
      confirmKind?: "primary" | "danger" | "neutral";
      onConfirm: () => void;
    }) => {
      setConfirmModal({
        visible: true,
        title: opts.title,
        description: opts.description,
        confirmText: opts.confirmText,
        confirmKind: opts.confirmKind || "primary",
        onConfirm: opts.onConfirm,
      });
    },
    []
  );

  const dismissConfirm = useCallback(() => {
    setConfirmModal((prev) => ({ ...prev, visible: false }));
  }, []);

  // "Delete for everyone" (yours, or any line for a moderator) or "Delete for
  // me", the same sheet and saved choice as DMs and community chats.
  const [deleteRequest, setDeleteRequest] = useState<DeleteRequest | null>(null);
  const askDelete = useCallback(
    (msg: LiveChatMessageData) => {
      const mine = !!myAddress && (msg.senderAddress || msg.sender?.address || "").toLowerCase() === myAddress;
      setDeleteRequest(resolveDelete({
        count: 1,
        canDeleteForEveryone: mine || isModerator,
        onDelete: (scope) => {
          if (scope === "everyone" && (mine || isModerator)) deleteMessage(msg._id);
          else hideLineForMe(myAddress, msg._id);
        },
      }));
    },
    [myAddress, isModerator, deleteMessage]
  );

  const handleDelete = useCallback(
    (msg: LiveChatMessageData) => askDelete(msg),
    [askDelete]
  );

  const handleAvatarPress = useCallback(
    (chatUser: LiveChatUser) => {
      if (chatUser.address) {
        showUserProfile(chatUser.address);
      }
    },
    [showUserProfile]
  );

  const handleLongPress = useCallback(
    (msg: LiveChatMessageData, layout: MessageLayout, translate?: TranslateToggle) => {
      if (msg.isDeleted) return;
      // The hold puts the keyboard away, and the list rides back down with
      // it: lift the line from where it will be, not where it is now.
      const riding = Math.max(0, keyboard.lift.value - listSlack.value);
      setContextMenuMessage(msg);
      setContextMenuLayout(riding > 0 && layout.height > 0 ? { ...layout, y: layout.y + riding } : layout);
      setContextMenuTranslate(translate);
      setContextMenuVisible(true);
    },
    [keyboard.lift, listSlack]
  );

  // Held line: the list slides up so it clears the hold sheet, and back after.
  // It also rides the keyboard, past any empty space under the last line.
  const holdLift = useSharedValue(0);
  const holdLiftStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -(holdLift.value + Math.max(0, keyboard.lift.value - listSlack.value)) }],
  }));
  const composerRideStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -keyboard.lift.value }] }));
  const handleHoldLift = useCallback((px: number) => {
    holdLift.value = withTiming(px, px ? HOLD_LIFT_TIMING : HOLD_SETTLE_TIMING);
  }, [holdLift]);

  const handleContextMenuClose = useCallback(() => {
    setContextMenuVisible(false);
    setContextMenuMessage(null);
    setContextMenuLayout(null);
    setContextMenuTranslate(undefined);
  }, []);

  const handleContextReply = useCallback((msg: LiveChatMessageData) => {
    setReplyingTo(msg);
  }, [setReplyingTo]);

  const handleContextReact = useCallback(
    (messageId: string, emoji: string) => {
      const msg = messagesRef.current.find((m) => m._id === messageId);
      const alreadyReacted = msg?.reactions?.[emoji]?.includes(myAddress);
      if (alreadyReacted) {
        removeReaction(messageId, emoji);
      } else {
        addReaction(messageId, emoji);
      }
    },
    [myAddress, addReaction, removeReaction]
  );

  const handleContextEdit = useCallback((msg: LiveChatMessageData) => {
    setEditingMessage(msg);
  }, []);

  const handleContextDelete = useCallback(
    (msg: LiveChatMessageData) => askDelete(msg),
    [askDelete]
  );

  const handleContextPin = useCallback(
    async (msg: LiveChatMessageData) => {
      try {
        if (msg.isPinned) {
          await unpinMessageApi(msg._id);
        } else {
          await pinMessageApi(msg._id);
        }
      } catch (e) {
        showConfirm({
          title: t("toasts.error"),
          description: msg.isPinned ? t("liveChat.unpinFailed") : t("liveChat.pinFailed"),
          confirmText: t("common.ok"),
          onConfirm: dismissConfirm,
        });
      }
    },
    [showConfirm, dismissConfirm]
  );

  // Moderator ban and unban from a message: the same /livechat/mod/ban routes web uses.
  const handleContextBan = useCallback(
    (msg: LiveChatMessageData) => {
      const address = msg.senderAddress?.toLowerCase();
      if (!address) return;
      const name = senderName(msg);
      showConfirm({
        title: t("publicChat.banUser"),
        description: t("liveChat.banConfirm", { name }),
        confirmText: t("liveChat.ban"),
        confirmKind: "danger",
        onConfirm: async () => {
          dismissConfirm();
          try {
            await banUserApi(address);
            updateBannedList(address, true);
          } catch {
            toastError(t("liveChat.banFailed"));
          }
        },
      });
    },
    [showConfirm, dismissConfirm, updateBannedList, t]
  );

  const handleContextUnban = useCallback(
    (msg: LiveChatMessageData) => {
      const address = msg.senderAddress?.toLowerCase();
      if (!address) return;
      const name = senderName(msg);
      showConfirm({
        title: t("publicChat.unbanUser"),
        description: t("liveChat.unbanConfirm", { name }),
        confirmText: t("liveChat.unban"),
        onConfirm: async () => {
          dismissConfirm();
          try {
            await unbanUserApi(address);
            updateBannedList(address, false);
          } catch {
            toastError(t("liveChat.unbanFailed"));
          }
        },
      });
    },
    [showConfirm, dismissConfirm, updateBannedList, t]
  );

  const handleUnpinFromBar = useCallback(
    async (msg: LiveChatMessageData) => {
      try {
        await unpinMessageApi(msg._id);
      } catch {
        showConfirm({
          title: t("toasts.error"),
          description: t("liveChat.unpinFailed"),
          confirmText: t("common.ok"),
          onConfirm: dismissConfirm,
        });
      }
    },
    [showConfirm, dismissConfirm]
  );

  const highlightTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const highlightAndScroll = useCallback(
    (messageId: string) => {
      const idx = listItems.findIndex(
        (item) => item.type === "message" && item.data._id === messageId,
      );
      if (idx < 0) return;

      highlightTimersRef.current.forEach(clearTimeout);
      highlightTimersRef.current = [];
      setHighlightedId(null);
      scrollEpoch.current++;
      scrollRetryRef.current = 0;
      const range = visibleRangeRef.current;
      // Rows near the screen are already measured: one smooth glide.
      const near = !!range && idx >= range.min - 25 && idx <= range.max + 25;
      let delay = 0;
      if (!near && listItems.length > 0 && contentHeightRef.current > 0) {
        // Far away: hop (unseen) to about one screen short of the line, on
        // the side we come from, using the list's real average row height,
        // then glide the last stretch so it reads as one scroll.
        const avg = contentHeightRef.current / listItems.length;
        const target = idx * avg - layoutHeightRef.current * 0.3;
        const fromBelow = scrollOffsetRef.current > target;
        const lead = layoutHeightRef.current * 0.9 * (fromBelow ? 1 : -1);
        const maxOffset = Math.max(0, contentHeightRef.current - layoutHeightRef.current);
        const hop = Math.min(maxOffset, Math.max(0, target + lead));
        flatListRef.current?.scrollToOffset({ offset: hop, animated: false });
        delay = 60;
      }
      highlightTimersRef.current.push(setTimeout(() => {
        try {
          flatListRef.current?.scrollToIndex({ index: idx, animated: true, viewPosition: 0.3 });
        } catch { /* onScrollToIndexFailed */ }
      }, delay));
      // Light the line as the glide settles, then let it fade.
      highlightTimersRef.current.push(setTimeout(() => {
        setHighlightedId(messageId);
        highlightTimersRef.current.push(setTimeout(() => setHighlightedId(null), 2600));
      }, delay + 320));
    },
    [listItems],
  );
  useEffect(() => () => highlightTimersRef.current.forEach(clearTimeout), []);

  highlightAndScrollRef.current = highlightAndScroll;

  useEffect(() => {
    if (!pendingFocus) return;
    if (!listItems.some((item) => item.type === "message" && item.data._id === pendingFocus)) return;
    // A beat for the list to measure the page that was just swapped in.
    const timer = setTimeout(() => {
      highlightAndScroll(pendingFocus);
      setPendingFocus(null);
    }, 220);
    return () => clearTimeout(timer);
  }, [pendingFocus, listItems, highlightAndScroll]);

  const openSearch = useCallback((person?: ChatSearchPerson) => {
    setSearchPerson(person ?? null);
    setSearchText("");
    setActiveHit(-1);
    setSearchView("list");
    setSearchOpen(true);
  }, []);

  const closeSearch = useCallback(() => {
    Keyboard.dismiss();
    setSearchOpen(false);
    setSearchText("");
    setSearchPerson(null);
    setSearchView("list");
    setActiveHit(-1);
    setPendingFocus(null);
    if (hasNewer) void goToLatest();
  }, [hasNewer, goToLatest]);
  // Search belongs to Public Chat: leave it when the Whales tab comes up.
  useEffect(() => { if (whalesOn && searchOpen) closeSearch(); }, [whalesOn, searchOpen, closeSearch]);

  // Android back: out of the opened result to the list, then out of search.
  useEffect(() => {
    if (!searchOpen) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      if (searchView === "chat") setSearchView("list");
      else closeSearch();
      return true;
    });
    return () => sub.remove();
  }, [searchOpen, searchView, closeSearch]);

  /** Open the chat on one search result, reading that part of the room if needed. */
  const openHit = useCallback(async (index: number, hit?: LiveChatMessageData) => {
    const target = hit ?? search.results[index];
    if (!target) return;
    Keyboard.dismiss();
    rememberChatSearch(searchText);
    setActiveHit(index);
    setSearchView("chat");
    setJumping(true);
    isAtBottomRef.current = false;
    setAtBottom(false);
    const found = await jumpToMessage(target._id);
    setJumping(false);
    if (!found) {
      toastError(t("chatSearch.gone", { defaultValue: "That message is no longer here" }));
      setSearchView("list");
      return;
    }
    setPendingFocus(target._id);
  }, [search.results, searchText, jumpToMessage, t]);

  const focusMessage = useCallback(async (id: string) => {
    isAtBottomRef.current = false;
    setAtBottom(false);
    const found = await jumpToMessage(id);
    if (found) setPendingFocus(id);
    return found;
  }, [jumpToMessage]);

  useLinkedMessage("public", !joining && room?.roomId === roomId, focusMessage);
  const handleContextCopyLink = useCallback((msg: LiveChatMessageData) => {
    copyChatMessageLink({ kind: "public", roomId }, msg._id);
  }, [roomId]);

  // Forward a line to someone's DM: it lands there as a quote card.
  const dmContacts = useDmContacts();
  const [forwardLine, setForwardLine] = useState<LiveChatMessageData | null>(null);
  const handleForwardTo = useCallback((conversationId: string) => {
    const line = forwardLine;
    setForwardLine(null);
    if (!line) return;
    forwardPublicChatLine({ conversationId, liveMessageId: String(line._id) }).then(
      () => toastSuccess(t("publicQuote.sent", { defaultValue: "Forwarded" })),
      (e: unknown) => toastError(e instanceof Error && e.message ? e.message : t("publicQuote.failed", { defaultValue: "Could not forward that message" })),
    );
  }, [forwardLine, t]);

  const openOlderHit = useCallback(async () => {
    const next = activeHit + 1;
    if (next < search.results.length) return openHit(next);
    if (!search.hasMore) return;
    setJumping(true);
    const more = await search.loadMore();
    setJumping(false);
    if (more.length) await openHit(next, more[0]);
  }, [activeHit, search, openHit]);

  const handleContextSeeMessages = useCallback((msg: LiveChatMessageData) => {
    const address = msg.sender?.address || msg.senderAddress;
    if (!address) return;
    openSearch(chatSearchPerson({ ...(msg.sender || {}), address }));
  }, [openSearch]);

  const handlePinnedPress = useCallback(
    (msg: LiveChatMessageData) => {
      highlightAndScroll(msg._id);
    },
    [highlightAndScroll],
  );

  const handleReplyPress = useCallback(
    async (messageId: string) => {
      if (hiddenLines.has(messageId) || !(await focusMessage(messageId))) {
        toastError(t("chatSearch.gone", { defaultValue: "That message is no longer here" }));
      }
    },
    [hiddenLines, focusMessage, t],
  );

  const replyingId = replyingTo?._id;
  const renderItem = useCallback(
    ({ item }: ListRenderItemInfo<ListItem>) => {
      if (item.type === "date") {
        return (
          <View className="items-center py-3">
            <View className="bg-white/5 rounded-full px-3 py-1">
              <Text className="text-white/60 text-[11px] font-medium">{item.label}</Text>
            </View>
          </View>
        );
      }

      const msg = item.data;
      const row = (
        <SwipeToReply onReply={handleReply} payload={msg} enabled={!msg.isDeleted} onRowTouchEnd={cancelTabSwipe}>
        <LiveChatMessage
          message={msg}
          myAddress={myAddress}
          isModerator={isModerator}
          onSelectReaction={handleSelectReaction}
          onShowReactors={setReactorsFor}
          onAvatarPress={handleAvatarPress}
          onLongPress={handleLongPress}
          onReplyPress={handleReplyPress}
          highlighted={highlightedId === msg._id}
          replying={replyingId === msg._id}
          onDownvote={downvoteFor(msg)}
        />
        </SwipeToReply>
      );
      if (unreadAnchor?.id !== msg._id) return row;
      return (
        <View>
          <UnreadMarker count={unreadAnchor.count} />
          {row}
        </View>
      );
    },
    [
      handleReply,
      unreadAnchor,
      myAddress,
      isModerator,
      handleSelectReaction,
      handleAvatarPress,
      handleLongPress,
      handleReplyPress,
      highlightedId,
      replyingId,
      downvoteFor,
      cancelTabSwipe,
    ]
  );

  const keyExtractor = useCallback(
    (item: ListItem) => (item.type === "date" ? item.key : item.data._id),
    []
  );

  // Typing indicator text
  const typingText = useMemo(() => {
    if (typingUsers.length === 0) return null;
    if (typingUsers.length === 1) {
      return t("liveChat.oneTyping", {
        name: typingUsers[0].displayName || typingUsers[0].username || t("liveChat.someone"),
      });
    }
    if (typingUsers.length <= 3) {
      const names = typingUsers.map((u) => u.displayName || u.username || t("liveChat.someone"));
      return t("liveChat.fewTyping", { names: names.join(", ") });
    }
    return t("liveChat.manyTyping", { count: typingUsers.length });
  }, [typingUsers, t]);

  const participants = useMemo(() => {
    const seen = new Set<string>();
    const result: LiveChatUser[] = [];
    for (const msg of messages) {
      const addr = msg.senderAddress?.toLowerCase();
      if (!addr || seen.has(addr) || !msg.sender) continue;
      seen.add(addr);
      result.push(msg.sender);
    }
    return result;
  }, [messages]);

  const handleInfoPress = useCallback(() => {
    navigation.navigate(ScreenNames.LiveChatInfo as any, {
      room,
      isModerator,
      onlineCount,
      participants,
    });
  }, [navigation, room, isModerator, onlineCount, participants]);

  // Header right content — online count + info icon
  const RightHeader = useMemo(
    () => (
      <View className="flex-row items-center gap-1">
        <WhaleChatButton whale={whale} />
        {whalesOn ? null : (<>
        {account && !isBanned ? (
          <GroupCallButtons groupId={PUBLIC_CHAT_CALL_ID} groupName={t("publicChat.title")} joinOnly />
        ) : null}
        {/* Search and text size on the bar; voice, video and chat info behind
            +. "24 online" sits under the title (2026-11-24). */}
        <TouchableOpacity onPress={() => openSearch()} accessibilityRole="button" accessibilityLabel={t("publicChat.searchMessages")} style={{ width: 32, height: 36, alignItems: "center", justifyContent: "center" }}><Icon name="Search" size={20} color="#A1A1AA" /></TouchableOpacity>
        <ChatTextSizeButton />
        <PublicChatHeaderMenu onInfo={handleInfoPress} canCall={!!account && !isBanned}
          onCatchUp={account && !isBanned ? () => setShowCatchUp(true) : undefined} />
        </>)}
      </View>
    ),
    [handleInfoPress, t, openSearch, account, isBanned, whale, whalesOn]
  );

  // Header subtitle
  const subtitle = useMemo(() => {
    if (!connected && !joining) return t("liveChat.disconnected");
    if (joining) return t("nav.connecting");
    return t("publicChat.online", { count: formatCount(onlineCount) as unknown as number, defaultValue: "{{count}} online" });
  }, [connected, joining, t, onlineCount]);

  const ListHeader = useMemo(
    () =>
      loadingMore ? (
        <View className="py-3 items-center">
          <ActivityIndicator size="small" color="rgba(255,255,255,0.3)" />
        </View>
      ) : null,
    [loadingMore]
  );

  const ListEmpty = useMemo(
    () => (
      <View className="flex-1 items-center justify-center py-20">
        {joining ? (
          <>
            <DeHubLoader size={56} />
            <Text className="text-white/60 text-sm mt-4">{t("liveChat.joining")}</Text>
          </>
        ) : !connected ? (
          <>
            <Icon name="WifiOff" size={48} color="rgba(255,255,255,0.15)" />
            <Text className="text-white/60 text-sm mt-3">{t("settings.notConnected")}</Text>
            <TouchableOpacity
              onPress={reconnect}
              className="mt-3 px-4 py-2 bg-blue-500/20 rounded-xl"
            >
              <Text className="text-blue-400 text-sm font-medium">{t("liveChat.reconnect")}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <>
            <Icon name="MessageEnvelope" size={48} color="rgba(255,255,255,0.1)" />
            <Text className="text-white/60 text-sm mt-3">{t("publicChat.noMessages")}</Text>
            <Text className="text-white/60 text-xs mt-1">{t("publicChat.beFirst")}</Text>
          </>
        )}
      </View>
    ),
    [joining, connected, reconnect]
  );

  return (
    <View className="flex-1 bg-theme-background">
      <ScreenHeader
        appearance={Platform.OS === "android" ? undefined : "flat"}
        title={whalesOn && whale.community ? whale.community.name : t("publicChat.title")}
        subtitle={whalesOn && whale.community
          ? t("communities.memberCount", { count: formatCount(whale.community.member_count ?? 0) as unknown as number })
          : subtitle}
        subtitleLead={!whalesOn && connected && !joining ? <LiveChatLens /> : undefined}
        rightContent={RightHeader}
      />
      <WhaleChatTabs whale={whale} />

      {whale.show && whale.community && (whalesSeen || whalesOn) ? (
        <View testID="whale-chat-pane" style={{ flex: 1, display: whalesOn ? "flex" : "none" }}
          onTouchStart={onSwipeStart} onTouchEnd={onSwipeEnd}>
          {whale.isMember
            ? <CommunityChatPanel community={whale.community} membership={whale.membership} isMember={whale.isMember} />
            : whale.membership === undefined ? null : <WhaleLocked whale={whale} />}
        </View>
      ) : null}

      <View style={{ flex: 1, display: whalesOn ? "none" : "flex" }} onTouchStart={onSwipeStart} onTouchEnd={onSwipeEnd}>

      {room?.pinnedMessages && room.pinnedMessages.length > 0 && (
        <PinnedMessagesBar
          pinnedMessages={room.pinnedMessages}
          onPinnedPress={handlePinnedPress}
          isModerator={isModerator}
          onUnpin={handleUnpinFromBar}
        />
      )}

      {isBanned && (
        <View className="bg-white/10 border-b border-white/20 px-4 py-2.5">
          <View className="flex-row items-center gap-2">
            <Icon name="Ban" size={16} color="#F4F4F5" />
            <Text className="text-white/80 text-sm">{t("liveChat.banned")}</Text>
          </View>
        </View>
      )}

      {/* Clips the list where it rides up under the header. */}
      <View className="flex-1" style={{ overflow: "hidden" }}>
        <Animated.View style={[{ flex: 1 }, holdLiftStyle]}>
        <ReactionArrivalScope style={{ flex: 1 }}>
        <FlatList
          ref={flatListRef}
          // Older lines arrive above the reader: keep the line they were
          // reading where it is instead of jumping to the top of the new page.
          maintainVisibleContentPosition={MAINTAIN_POSITION}
          data={listItems}
          // Held line: the list slides up under a finger that is still down,
          // and Android scrolled it back by the whole slide, burying the
          // newest lines under the hold sheet. No scrolling until it closes.
          scrollEnabled={!contextMenuVisible}
          renderItem={renderItem}
          keyExtractor={keyExtractor}
          style={{ opacity: (initialScrollDone && landed) || listItems.length === 0 ? 1 : 0 }}
          contentContainerStyle={
            listItems.length === 0
              ? { flex: 1 }
              : { paddingVertical: 8, paddingBottom: listBottomPadding }
          }
          ListHeaderComponent={ListHeader}
          ListEmptyComponent={ListEmpty}
          onScroll={handleScroll}
              onScrollBeginDrag={() => {
                scrollEpoch.current++;
                setReadDecided(true);
                unreadPlacedRef.current = true;
                readTrackingRef.current = true;
              }}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={viewabilityConfig}
          onContentSizeChange={handleContentSizeChange}
          onLayout={handleLayout}
          scrollEventThrottle={16}
          inverted={false}
          initialNumToRender={30}
          maxToRenderPerBatch={20}
          // Keep ~7 screens mounted instead of 21: less offscreen work on the
          // JS thread while a long chat is flicked through.
          windowSize={15}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          // A tap anywhere on the messages closes the keyboard, even on a
          // line (lines are pressable, so "handled" alone kept it open).
          onTouchStart={onListTouchStart}
          onTouchEnd={onListTouchEnd}
          onScrollToIndexFailed={(info) => {
            // Row not drawn yet: hop near it without animating, then glide
            // the rest once it is measured. Two tries at most, no loops.
            if (scrollRetryRef.current >= 2) return;
                scrollRetryRef.current += 1;
                const epoch = scrollEpoch.current;
                const target = listItemsRef.current[info.index];
                if (target?.type !== "message") return;
            flatListRef.current?.scrollToOffset({
              offset: Math.max(0, info.averageItemLength * info.index - layoutHeightRef.current * 0.6),
              animated: false,
            });
            setTimeout(() => {
                  if (epoch !== scrollEpoch.current) return;
                  const index = indexOfMessage(target.data._id);
                  if (index < 0) return;
                  const marker = target.data._id === unreadAnchorRef.current?.id;
                  try {
                    flatListRef.current?.scrollToIndex({
                      index,
                      animated: !marker,
                      viewPosition: marker ? 0 : 0.3,
                });
              } catch { /* retried above */ }
            }, 80);
          }}
        />
        </ReactionArrivalScope>
        </Animated.View>

        {listItems.length > 0 && !(initialScrollDone && landed) ? (
          // Same loader as joining, while the list finds where it opens.
          <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: "center", justifyContent: "center" }]}>
            <DeHubLoader size={56} />
          </View>
        ) : null}

        {(() => {
          // Same control as DMs: up to the unread line until it has been seen,
          // then down to the newest, with the unread lines still below.
          const up = !!unreadAnchor && !unreadMarkerSeen && unreadMarkerAbove;
            const show = up || hasNewer || (!atBottom && (linesBelow > 0 || messages.length > 10));
          return (
            <Animated.View pointerEvents="box-none" style={[{ position: "absolute", right: 16, bottom: composerHeight + 12 }, composerRideStyle]}>
              <UnreadJumpButton
                show={show}
                up={up}
                count={atBottom ? 0 : linesBelow}
                onPress={up ? scrollToUnreadMarker : () => (hasNewer ? void goToLatest() : scrollToBottom())}
              />
            </Animated.View>
          );
        })()}

        {pings.length > 0 && !searchOpen ? (
          <Animated.View style={[{ position: "absolute", right: 16, bottom: composerHeight + 68 }, composerRideStyle]}>
            <MentionJumpButton count={pings.length} onPress={() => { void jumpToPing(); }} />
          </Animated.View>
        ) : null}

        {searchOpen && searchView === "chat" ? (
          <View pointerEvents="box-none" style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: composerHeight, alignItems: "center", justifyContent: "center", zIndex: 5 }}>
            <LiveChatSearchPill
              position={activeHit + 1}
              total={Math.max(search.total ?? 0, search.results.length)}
              busy={jumping}
              canOlder={activeHit < search.results.length - 1 || search.hasMore}
              canNewer={activeHit > 0}
              onList={() => setSearchView("list")}
              onOlder={() => { void openOlderHit(); }}
              onNewer={() => { void openHit(activeHit - 1); }}
              onClose={closeSearch}
            />
          </View>
        ) : null}

        <Animated.View
          // The composer steps aside while search results are being stepped
          // through; it stays mounted so its draft and height are kept.
          pointerEvents={searchOpen ? "none" : "auto"}
          style={[{ position: "absolute", left: 0, right: 0, bottom: 0, opacity: searchOpen ? 0 : 1 }, composerRideStyle]}
          ref={keyboard.ref}
          collapsable={false}
          onLayout={(e) => setComposerHeight(e.nativeEvent.layout.height)}
        >
          {/* Same as the DM composer and web: plain page colour with the
              hairline on top, no rounded frosted box. */}
          <MessageSurface material={false} />
          {pendingShareId && !sharedLiveUrl && (
            <Text accessibilityLiveRegion="polite" className="px-4 py-2 text-sm text-theme-neutrals-400">
              {t("common.loading")}
            </Text>
          )}
          {typingText && (
            <View className="px-4 py-1.5 border-b border-white/5">
              <Text className="text-white/60 text-xs italic">{typingText}</Text>
            </View>
          )}

          {communityMuted && communityMute ? (
            <CommunityMuteNotice until={communityMute.until} />
          ) : (
          <LiveChatInput
            onSend={handleSend}
            incomingLink={sharedLiveUrl}
            onIncomingLinkApplied={clearSharedLive}
            replyingTo={replyingTo}
            onCancelReply={handleCancelReply}
            editingMessage={editingMessage}
            onCancelEdit={() => setEditingMessage(null)}
            isBanned={isBanned}
            canSend={canSend && connected}
            onTyping={setTyping}
            slowMode={room?.slowMode}
            slowModeSeconds={room?.slowModeSeconds}
            onGifPress={() => setShowGifPicker(true)}
            onPickImage={handlePickImage}
            onPasteImage={handlePasteImage}
            attachmentUri={attachment?.uri ?? null}
            onRemoveAttachment={handleRemoveAttachment}
            attachmentBusy={attachmentBusy}
          />
          )}
        </Animated.View>
      </View>
      </View>

      <WhenOpened open={showGifPicker}>
        {() => {
          const GifPicker = require("../components/DM/GifPicker").default as typeof import("../components/DM/GifPicker").default;
          return (
            <GifPicker
              visible={showGifPicker}
              onClose={() => setShowGifPicker(false)}
              onPick={handleGifPicked}
            />
          );
        }}
      </WhenOpened>

      <WhenOpened open={!!forwardLine}>
        {() => (
          <ForwardPickerModal
            visible={!!forwardLine}
            onClose={() => setForwardLine(null)}
            onSelect={(id) => handleForwardTo(String(id))}
            conversations={dmContacts}
            myUserId={((user as any)?._id || (user as any)?.id) as string | undefined}
            myAddress={myAddress}
          />
        )}
      </WhenOpened>
      <WhenOpened open={!!reactorsFor}>
        {() => {
          const CommentLikersSheet = require("../components/Comments/CommentLikersSheet").default as typeof import("../components/Comments/CommentLikersSheet").default;
          return <CommentLikersSheet visible={!!reactorsFor} onClose={closeReactors} commentId={null} chatMessageId={reactorsFor} />;
        }}
      </WhenOpened>

      <WhenOpened open={contextMenuVisible}>
        {() => (
          <LiveChatContextMenu
            visible={contextMenuVisible}
            message={contextMenuMessage}
            layout={contextMenuLayout}
            isMe={
              !!myAddress &&
              contextMenuMessage?.senderAddress?.toLowerCase() === myAddress
            }
            viewerAddress={myAddress}
            isModerator={isModerator}
            onClose={handleContextMenuClose}
            onReply={handleContextReply}
            onReact={handleContextReact}
            onEdit={handleContextEdit}
            onDelete={handleContextDelete}
            onPin={handleContextPin}
            onSeeMessages={handleContextSeeMessages}
            onCopyLink={handleContextCopyLink}
            onForward={myAddress ? setForwardLine : undefined}
            isSenderBanned={
              !!contextMenuMessage?.senderAddress &&
              (room?.bannedUsers || []).some(
                (a) => a?.toLowerCase() === contextMenuMessage.senderAddress.toLowerCase()
              )
            }
            onBan={handleContextBan}
            onUnban={handleContextUnban}
            translate={contextMenuTranslate}
            onShowReactors={setReactorsFor}
            onLift={handleHoldLift}
            onDownvote={contextMenuMessage && downvoteFor(contextMenuMessage) ? (msg) => handleDownvote(msg._id) : undefined}
          />
        )}
      </WhenOpened>

      {searchOpen && searchView === "list" ? (
        <LiveChatSearch
          text={searchText}
          person={searchPerson}
          search={search}
          activeId={search.results[activeHit]?._id ?? null}
          onText={setSearchText}
          onPickPerson={(person) => { setSearchPerson(person); setSearchText(""); setActiveHit(-1); }}
          onOpenResult={(index) => { void openHit(index); }}
          onClose={closeSearch}
        />
      ) : null}

      <DeleteMessageSheet request={deleteRequest} onClose={() => setDeleteRequest(null)} />
      <WhenOpened open={showCatchUp}>
        {() => (
          <CatchUpSheet visible={showCatchUp} onClose={() => setShowCatchUp(false)} onPick={period => requestRecap({ period })} />
        )}
      </WhenOpened>
      <WhenOpened open={confirmModal.visible}>
        {() => (
          <ConfirmModal
            visible={confirmModal.visible}
            title={confirmModal.title}
            description={confirmModal.description}
            confirmText={confirmModal.confirmText}
            confirmKind={confirmModal.confirmKind}
            onConfirm={confirmModal.onConfirm}
            onCancel={dismissConfirm}
          />
        )}
      </WhenOpened>
    </View>
  );
};

export default function AccountLiveChatScreen() {
  const user = useUser();
  const account = (user?.walletAddress || user?.address || "").toLowerCase();
  return <LiveChatScreen key={account} />;
}
