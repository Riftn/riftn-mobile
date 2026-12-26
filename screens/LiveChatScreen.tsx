import { readRecentPins, writeRecentPins } from "../libs/livechat-cache";
import { openSignInPage } from "../libs/signInPage";
import { useReactionJump } from "../hooks/useReactionJump";
import { outsidePosition } from "../libs/global-chat-reactions";
import { isAuthorBlocked, useBlockedAuthorsVersion } from "../libs/blocked-authors";
import * as DocumentPicker from "expo-document-picker";
import { isAllowedAttachment } from "../libs/attachments";
import { usePanelScrollEvents } from "../hooks/useFeedScrollLifecycle";
import { createUnreadJumpCount } from "../libs/unreadJumpCount";
import { chatListWindow } from "../libs/chatListWindow";
import { FEED_PAGE_LEAD } from "../libs/pageLead";
import LiveChatSearch, { LiveChatSearchPill, chatSearchPerson, rememberChatSearch, useChatSearch, type ChatSearchPerson } from "../components/LiveChat/LiveChatSearch";
import { copyChatMessageLink, useLinkedMessage } from "../libs/chatMessageLink";
import { useDraftState } from "../hooks/useDraftState";
import { FlatList, GestureHandlerRootView } from "react-native-gesture-handler";
import SwipeToReply from "../components/Chat/SwipeToReply";
import { MessageMenuHost, useMessageMenu } from "../components/Chat/MessageMenuHost";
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
  Pressable,
  StyleSheet,
} from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { ChatLinesSkeleton } from "../components/LiveChat/ChatLinesSkeleton";
import Icon from "../components/ui/Icon";
import GroupCallButtons from "../components/Call/GroupCallButtons";
import { PUBLIC_CHAT_CALL_ID } from "../libs/groupCall";
import { useFocusEffect, useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import MessageSurface from "../components/DM/MessageSurface";
import ScreenHeader from "../components/ScreenHeader";
import ConfirmModal from "../components/common/ConfirmModal";
import LiveChatMessage from "../components/LiveChat/LiveChatMessage";
import GlassTipSheet from "../components/Tip/GlassTipSheet";
import { isAssistantAddress } from "../libs/assistant";
import CommunityMuteNotice from "../components/LiveChat/CommunityMuteNotice";
import { ChatFrost } from "../components/theme/CardFrost";
import { ReactionArrivalScope } from "../components/ChatReactions/ReactionArrival";
import { LiveChatLens } from "../components/LiveChat/LiveChatLens";
import { memberCountLabel } from "../libs/member-count";
import { formatCount } from "../libs/format-count";
import ChatTextSizeButton from "../components/LiveChat/ChatTextSizeButton";
import PublicChatHeaderMenu from "../components/LiveChat/PublicChatHeaderMenu";
import { useWhaleChat, WhaleChatButton, WhaleChatTabs, WhaleLocked } from "../components/LiveChat/WhaleChat";
import { CommunityChatPanel } from "../components/Communities/CommunityChatPanel";
import { whaleSwipe } from "../libs/whale-chat";
import CatchUpSheet, { runCatchUp } from "../components/Communities/CatchUpSheet";
import { isCatchUpCommand, type CatchUpPeriod } from "../libs/community-recap";
import LiveChatInput from "../components/LiveChat/LiveChatInput";
import LiveChatContextMenu, { canPickLine } from "../components/LiveChat/LiveChatContextMenu";
import MessageSelectBar from "../components/DM/MessageSelectBar";
import { BulkTick, CHECKED_FILL } from "../components/DM/BulkChatBar";
import { copyToClipboard } from "../libs/clipboard.utils";
import ChatBubbleColorSheet from "../components/DM/ChatBubbleColorSheet";
import { PUBLIC_CHAT_BUBBLE_ID } from "../libs/chat-bubble-color";
import type { TranslateToggle } from "../components/ui/TranslateButton";
import ImageTranslationSheet from "../components/common/ImageTranslationSheet";
import { useImageTranslation } from "../hooks/useImageTranslation";
import type { MessageLayout } from "../components/LiveChat/LiveChatContextMenu";
import PinnedMessagesBar from "../components/LiveChat/PinnedMessagesBar";
import { useKeyboardRide } from "../hooks/useKeyboardRide";
import WhenOpened from "../components/ui/WhenOpened";
import GroupGiftSheet from "../components/Communities/GroupGiftSheet";
import { useAppTokensEnabled } from "../hooks/useAppTokens";
import { GROUP_GIFT_MESSAGE_TYPE } from "../libs/group-gift";
import { useVideoPoster } from "../components/DM/DmVideoTile";
import { pickWithVideoExport } from "../libs/video-pick-export";
import { useLiveChat } from "../hooks/useLiveChat";
import { useAuthActions, useUser } from "../context/AuthContext";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import {
  banUser as banUserApi,
  unbanUser as unbanUserApi,
  pinMessage as pinMessageApi,
  unpinMessage as unpinMessageApi,
  uploadLiveChatImage,
} from "../services/livechat.service";
import * as ImagePicker from "expo-image-picker";
import { optionalSkia } from "../libs/skia";
import { fileTooBigMessage, shrinkPickedPhoto } from "../libs/photo-upload-prep";
import { clipboardImageFile } from "../libs/clipboard-image";
import { runWithPermissions } from "../libs/permissions.util";
import { toastError, toastInfo, toastSuccess } from "../libs/toast";
import { takeShare } from "../libs/shared-in";
import ForwardPickerModal from "../components/DM/ForwardPickerModal";
import { forwardPublicChatLine } from "../services/dm/dm.api";
import { useDmContacts } from "../store/dm.store";
import type { LiveChatMessageData, LiveChatUser, SendMessagePayload } from "../services/livechat.service";
import { UnreadMarker, ThreadJumpButton, MentionJumpButton } from "../components/DM/UnreadJump";
import type { UnreadAnchor } from "../libs/chatUnreadAnchor";
import { anchorFromReadSpot } from "../libs/chatReadPosition";
import { useChatReadPosition } from "../hooks/useChatReadPosition";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackParamList } from "../navigation/types";
import { ShareLinks } from "../navigation/linking.config";
import { getNFT } from "../services/nft.service";
import { videoNeedsAccess } from "../libs/video-access";
import { setPublicChatOpen, usePublicChatReader } from "../libs/public-chat-alerts";
import { hideLineForMe, useHiddenLines } from "../libs/public-chat-hidden";
import DeleteMessageSheet, { resolveDelete, type DeleteRequest } from "../components/DM/DeleteMessageSheet";
import { publicChatUnread } from "../hooks/usePublicChatUnread";
import { HOLD_LIFT_TIMING, HOLD_SETTLE_TIMING } from "../components/ui/HoldSheet";
import { personName } from "../libs/person-name";
import { wallRows } from "../components/common/RowWall";
import EmptyArt from "../components/ui/EmptyArt";

/** How a message author is named in the ban and unban prompts. */
const senderName = (msg: LiveChatMessageData) =>
  personName(msg.sender, "");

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

// While reading history, hold the visible row when newer messages arrive.
const MAINTAIN_POSITION = { minIndexForVisible: 0 } as const;

/** Older pages Public Chat may pull in at open to reach where you left off. */
const MAX_READ_SPOT_PAGES = 10;

/** The public chat upload takes pictures up to 10 MB (dm-upload-media). */
const CHAT_IMAGE_MAX_BYTES = 10 * 1024 * 1024;

/** Build's photo editor, for crop & draw before a picture is sent. Skia, so older installs skip it. */
const PhotoStudio = optionalSkia(
  () => require("../components/Upload/PhotoStudio").default as typeof import("../components/Upload/PhotoStudio").default,
);
/** Longest the list stays hidden waiting for the unread line before it opens at the newest. */
const REVEAL_CAP_MS = 1800;
/** The message box's height when it was last measured, so the lines above it start in the right place. */
let lastComposerHeight = 115;

type ListItem =
  | { type: "message"; data: LiveChatMessageData }
  | { type: "date"; label: string; key: string };

const buildListItems = (
  messages: LiveChatMessageData[],
  t: TFunction,
  lang?: string,
): ListItem[] => {
  const items: ListItem[] = [];
  // A reaction replaces just one message. Localize the separator once per
  // day instead of formatting every timestamp in the loaded history again.
  let lastDate = "";
  for (const msg of messages) {
    const day = new Date(msg.createdAt).toDateString();
    if (day !== lastDate) {
      items.push({ type: "date", label: getDateLabel(msg.createdAt, t, lang), key: `date-${day}` });
      lastDate = day;
    }
    items.push({ type: "message", data: msg });
  }
  // Build date separators chronologically, then invert only the display rows.
  return items.reverse();
};

type ChatViewProps =
  | { inCall: true; params?: never }
  | { inCall?: false; params?: AppStackParamList[ScreenNames.LiveChat] };

function LiveChatScreen({ params, inCall = false }: ChatViewProps) {
  const { t, i18n } = useTranslation();
  const user = useUser();
  const account = user?.walletAddress || user?.address || "";
  const whale = useWhaleChat(inCall ? "" : account);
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
  const sharedTokenId = params?.sharedLiveTokenId;
  const roomId = params?.roomId || 'global';
  const pendingShareId = account && typeof sharedTokenId === "string" && /^[1-9]\d*$/.test(sharedTokenId)
    ? sharedTokenId : undefined;
  const [confirmedShare, setConfirmedShare] = useState<{ tokenId: string; account: string } | null>(null);
  // "Send in a message" -> Public chat: the share sheet hands over the link
  // (caption above it). It lands typed in the composer, not sent, so nothing
  // goes out to the whole room without one more look.
  const sharedTextParam = params?.sharedText;
  const sharedText = account && typeof sharedTextParam === "string" && sharedTextParam.trim()
    ? sharedTextParam.trim().slice(0, 500) : undefined;
  const sharedLiveUrl = confirmedShare && pendingShareId === confirmedShare.tokenId && confirmedShare.account === account
    ? ShareLinks.post(confirmedShare.tokenId)
    : pendingShareId ? undefined : sharedText;
  const clearSharedLive = useCallback(() => {
    setConfirmedShare(null);
    navigation.setParams({ sharedLiveTokenId: undefined, sharedText: undefined });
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
  // End the list above the composer so covered rows never count as read.
  const [composerHeight, setComposerHeight] = useState(lastComposerHeight);

  const [reader] = useState(() => Symbol());
  const readingChat = usePublicChatReader(reader);
  useFocusEffect(
    useCallback(() => {
      if (roomId !== "global") return;
      const sync = () => setPublicChatOpen(AppState.currentState === "active", reader, inCall);
      sync();
      const subscription = AppState.addEventListener("change", sync);
      return () => {
        subscription.remove();
        setPublicChatOpen(false, reader);
      };
    }, [reader, roomId, inCall]),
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
    jumpToMessage: loadMessage,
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
  // Last visit's pins until the room answers, so the bar never drops in late.
  const [savedPins] = useState(() => (isPublicRoom ? readRecentPins() : []));
  const pins = room?.roomId === roomId ? room.pinnedMessages : savedPins;
  useEffect(() => {
    if (isPublicRoom && room?.roomId === roomId) writeRecentPins(room.pinnedMessages || []);
  }, [isPublicRoom, room, roomId]);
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

  // Tip whoever wrote a Public Chat line. The sheet keeps the line while it closes.
  const [tipLine, setTipLine] = useState<LiveChatMessageData | null>(null);
  const [tipOpen, setTipOpen] = useState(false);
  const { requireAuth } = useAuthActions();
  const handleTip = useCallback((msg: LiveChatMessageData) => requireAuth(() => {
    setTipLine(msg);
    setTipOpen(true);
  }), [requireAuth]);
  const tipFor = useCallback(
    (msg: LiveChatMessageData) =>
      isPublicRoom && canPickLine(msg) && msg.messageType !== "system" && !isAssistantAddress(msg.senderAddress) ? handleTip : undefined,
    [isPublicRoom, handleTip],
  );

  const [replyingTo, setReplyingTo] = useDraftState<LiveChatMessageData | null>("public:reply", null);
  const [showGifPicker, setShowGifPicker] = useState(false);
  const [showCatchUp, setShowCatchUp] = useState(false);
  const [bubbleOpen, setBubbleOpen] = useState(false);
  const requestRecap = useCallback((choice: { period: CatchUpPeriod } | { text: string }) => {
    if (!account) return;
    void runCatchUp({ communityId: "global", walletAddress: account, t, lang: i18n.language, navigation, ...choice });
  }, [account, i18n.language, navigation, t]);
  /**
   * A picture chosen from the library. `url` appears once it has uploaded —
   * the send is held until then, so a failed upload costs the picture and not
   * the caption the reader had already typed.
   */
  const [attachment, setAttachment] = useState<{ uri: string; url?: string; name?: string; mime?: string } | null>(null);
  const attachedVideo = attachment?.mime?.startsWith("video/") ? attachment.uri : null;
  const { poster: attachedPoster } = useVideoPoster(attachedVideo);
  const [attachmentBusy, setAttachmentBusy] = useState(false);
  /** The picked picture is open in the photo editor. */
  const [editingPhoto, setEditingPhoto] = useState(false);
  /** Identifies the pick an upload belongs to, so a replaced one cannot win. */
  const attachmentToken = useRef(0);
  const messageMenu = useMessageMenu<{
    message: LiveChatMessageData; layout: MessageLayout; translate?: TranslateToggle; keyboardInset: number;
  }>();
  const [liftingList, setLiftingList] = useState(false);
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
  const listTouchRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const onListTouchStart = useCallback((e: GestureResponderEvent) => {
    listTouchRef.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY, time: e.timeStamp };
  }, []);
  const onListTouchEnd = useCallback((e: GestureResponderEvent) => {
    const start = listTouchRef.current;
    listTouchRef.current = null;
    // Releasing a hold can beat the asynchronous row measurement.
    if (!start || (Platform.OS === "android" && e.timeStamp - start.time >= 300)) return;
    if (Math.abs(e.nativeEvent.pageX - start.x) > 10 || Math.abs(e.nativeEvent.pageY - start.y) > 10) return;
    if (Keyboard.isVisible()) Keyboard.dismiss();
  }, []);
  // Empty space under the last line (a short chat): that much keyboard can
  // rise before the list has to move.
  const listSlack = useSharedValue(0);
  const [nearBottom, setNearBottom] = useState(true);
  const atBottom = nearBottom && !hasNewer;
  const messagesRef = useRef<LiveChatMessageData[]>([]);
  messagesRef.current = messages;
  const contentHeightRef = useRef(0);
  const layoutHeightRef = useRef(0);
  const scrollOffsetRef = useRef(0);
  const [listReady, setListReady] = useState(false);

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
  // Only the stretch being read. A pin from another day mixed in here sat right
  // beside an opened search result and pulled the chat to itself.
  const listItems = useMemo(
    () => buildListItems(shownMessages, t, i18n.language),
    [shownMessages, t, i18n.language],
  );

  const scrollEpoch = useRef(0);
  /** On the way to an opened line: newer pages wait, or they push it off screen. */
  const openingLine = useRef(false);
  const jumpToMessage = useCallback<typeof loadMessage>(async (id, accept) => {
    openingLine.current = true;
    const found = await loadMessage(id, accept);
    if (!found) openingLine.current = false;
    return found;
  }, [loadMessage]);
  useFocusEffect(useCallback(() => () => { scrollEpoch.current++; }, []));

  // The newest row lives at native offset zero. Only explicit navigation or
  // sending may move us there. Measuring a row or resizing the composer cannot.
  const scrollToBottom = useCallback((animated = true) => {
    const epoch = ++scrollEpoch.current;
    const lead = Math.round(layoutHeightRef.current * 1.25);
    if (animated && lead > 0 && scrollOffsetRef.current > lead) {
      flatListRef.current?.scrollToOffset({ offset: lead, animated: false });
      requestAnimationFrame(() => {
        if (epoch === scrollEpoch.current) flatListRef.current?.scrollToOffset({ offset: 0, animated: true });
      });
      return;
    }
    flatListRef.current?.scrollToOffset({ offset: 0, animated });
  }, []);

  const handleContentSizeChange = useCallback((_w: number, height: number) => {
    contentHeightRef.current = height;
    listSlack.value = Math.max(0, layoutHeightRef.current - height);
  }, [listSlack]);

  const handleLayout = useCallback((e: { nativeEvent: { layout: { height: number } } }) => {
    const height = e.nativeEvent.layout.height;
    layoutHeightRef.current = height;
    if (contentHeightRef.current > 0) listSlack.value = Math.max(0, height - contentHeightRef.current);
    if (height > 0) setListReady(true);
  }, [listSlack]);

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
  const [jumpCount] = useState(createUnreadJumpCount);
  const [unreadMarkerAbove, setUnreadMarkerAbove] = useState(false);
  const [unreadMarkerSeen, setUnreadMarkerSeen] = useState(false);
  // The list stays hidden until it is where it opens: at the newest line, or
  // on the unread line once that is known. Showing it at the newest line and
  // then jumping up to the unread line made the chat jolt on every open.
  // Capped, so a slow read spot still opens at the newest line.
  const [landed, setLanded] = useState(false);
  const hasRows = listItems.length > 0;

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offset = event.nativeEvent.contentOffset.y;
    const atStart = offset <= 2;
    if (atStart !== (scrollOffsetRef.current <= 2)) setNearBottom(atStart);
    scrollOffsetRef.current = offset;
    if (hasNewer && offset < 300 && !openingLine.current) void loadNewerMessages();
  }, [hasNewer, loadNewerMessages]);

  const takeScrollControl = useCallback(() => {
    messageMenu.close();
    openingLine.current = false;
    scrollEpoch.current++;
    setPendingFocus(null);
    setReadDecided(true);
    setLanded(true);
    unreadPlacedRef.current = true;
    readTrackingRef.current = true;
  }, [messageMenu]);
  const [reading, setReading] = useState(false);
  const onDrag = useCallback(() => {
    takeScrollControl();
    setReading(true);
  }, [takeScrollControl]);
  const panelEvents = usePanelScrollEvents({
    onScrollBeginDrag: onDrag,
    onScrollEndDrag: handleScroll,
    onMomentumScrollEnd: handleScroll,
  }, !whalesOn && !liftingList);

  // The opening read marker owns pagination until the room is visible.
  const oldestId = shownMessages[0]?._id;
  const filledThrough = useRef<string | undefined>(undefined);
  const loadOlder = useCallback(() => {
    if (!landed || !hasMore || loadingMore || !oldestId) return;
    // A short page can trigger both onEndReached and the initial fill.
    // Stop if a request fails or returns the same page.
    if (contentHeightRef.current <= layoutHeightRef.current) {
      if (filledThrough.current === oldestId) return;
      filledThrough.current = oldestId;
    }
    void loadMoreMessages();
  }, [landed, hasMore, loadingMore, oldestId, loadMoreMessages]);
  useEffect(() => {
    if (contentHeightRef.current > 0 && contentHeightRef.current <= layoutHeightRef.current) loadOlder();
  }, [loadOlder]);

  useEffect(() => {
    if (!listReady || !hasRows || landed) return;
    const timer = setTimeout(() => {
      // Once the room is visible, a late read response must not pull it back.
      if (unreadPlacedRef.current) scrollEpoch.current++;
      unreadPlacedRef.current = true;
      readTrackingRef.current = true;
      setReadDecided(true);
      setLanded(true);
    }, REVEAL_CAP_MS);
    return () => clearTimeout(timer);
  }, [listReady, hasRows, landed]);
  useEffect(() => {
    if (readDecided || !listReady || !shownMessages.length || !readSpot.ready) return;
    const decide = (anchor: UnreadAnchor | null) => {
      setReadDecided(true);
      setUnreadAnchor(anchor);
      if (!anchor) {
        readTrackingRef.current = true;
        setLanded(true);
      }
    };
    if (!readSpot.opening || hasNewer) { decide(null); return; }
    const lines = shownMessages.map((m) => ({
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
  }, [readDecided, listReady, shownMessages, readSpot.ready, readSpot.opening, hasNewer, hasMore, loadingMore, loadMoreMessages, myAddress]);

  const listItemsRef = useRef(listItems);
  listItemsRef.current = listItems;
  const unreadAnchorRef = useRef(unreadAnchor);
  unreadAnchorRef.current = unreadAnchor;
  const indexOfMessage = useCallback((id: string) =>
    listItemsRef.current.findIndex((item) => item.type === "message" && item.data._id === id), []);

  const scrollRetryRef = useRef(0);
  const reportReadSpotRef = useRef(() => {});
  // Keep an unmeasured marker hidden through its bounded index retries.
  const revealMarker = useCallback((epoch: number) => {
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (epoch !== scrollEpoch.current) return;
      setLanded(true);
      readTrackingRef.current = true;
    }));
  }, []);

  // Land on the marker: its row at the top of the screen.
  useEffect(() => {
    if (!unreadAnchor || unreadPlacedRef.current) return;
    const index = indexOfMessage(unreadAnchor.id);
    if (index < 0) return;
    const timer = requestAnimationFrame(() => {
      if (unreadPlacedRef.current) return;
      const epoch = ++scrollEpoch.current;
      unreadPlacedRef.current = true;
      scrollRetryRef.current = 0;
      try {
        flatListRef.current?.scrollToIndex({ index, animated: false, viewPosition: 1 });
      } catch { /* reveal at the nearest available row */ }
      if (scrollRetryRef.current === 0) revealMarker(epoch);
    });
    return () => cancelAnimationFrame(timer);
  }, [unreadAnchor, listItems, indexOfMessage, revealMarker]);

  const visibleRangeRef = useRef<{ min: number; max: number } | null>(null);
  reportReadSpotRef.current = () => {
    const range = visibleRangeRef.current;
    if (isPublicRoom && !readingChat) return;
    if (!range || !readTrackingRef.current || AppState.currentState !== "active") return;
    const list = listItemsRef.current;
    for (let i = range.min; i <= range.max; i++) {
      const item = list[i];
      if (!item || item.type !== "message") continue;
      if (isPublicRoom) publicChatUnread.catchUp(account, Date.parse(item.data.createdAt));
      readSpot.report(item.data._id, item.data.createdAt);
      return;
    }
  };
  useEffect(() => {
    if (landed) reportReadSpotRef.current();
  }, [landed, readingChat]);

  const rowPositions = useMemo(() => {
    const below = new Array<number>(listItems.length);
    let count = 0;
    let marker = -1;
    for (let i = 0; i < listItems.length; i++) {
      below[i] = count;
      const row = listItems[i];
      if (row.type !== "message") continue;
      if (row.data._id === unreadAnchor?.id) marker = i;
      count++;
    }
    return { below, marker };
  }, [listItems, unreadAnchor]);
  const positionsRef = useRef(rowPositions);
  positionsRef.current = rowPositions;
  const refreshUnreadJump = useCallback(() => {
    const range = visibleRangeRef.current;
    if (!range) return;
    const { below, marker: at } = positionsRef.current;
    jumpCount.set(below[range.min] ?? 0);
    setUnreadMarkerAbove(at > range.max);
    if (at >= range.min && at <= range.max) setUnreadMarkerSeen(true);
  }, [jumpCount]);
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
    if (indexOfMessage(target._id) >= 0) {
      highlightAndScrollRef.current(target._id);
      return;
    }
    const epoch = ++scrollEpoch.current;
    const found = await jumpToMessage(target._id);
    if (found && epoch === scrollEpoch.current) setPendingFocus(target._id);
  }, [pings, markPingsSeen, jumpToMessage, indexOfMessage]);
  const highlightAndScrollRef = useRef<(id: string) => void>(() => {});

  const blockedVersion = useBlockedAuthorsVersion();
  const reactionPosition = useCallback((id: string) => {
    const range = visibleRangeRef.current;
    if (!range) return 'unknown';
    const index = indexOfMessage(id);
    // This list is inverted, with the most recent line at index zero.
    if (index < 0) {
      const lines = messagesRef.current;
      return outsidePosition(id, lines[0]?._id, lines[lines.length - 1]?._id, hasNewer);
    }
    if (index > range.max) return 'above';
    return index < range.min ? 'below' : 'visible';
  }, [hasNewer, indexOfMessage]);
  const reaction = useReactionJump(myAddress, roomId,
    readingChat && landed && !joining && !isBanned && !whalesOn && !searchOpen && room?.roomId === roomId,
    hiddenLines, reactionPosition, connected, id => indexOfMessage(id) >= 0, atBottom, isAuthorBlocked);
  useEffect(() => {
    if (!reaction.index || joining || room?.roomId !== roomId) return;
    for (const m of messages) {
      if (!m.roomId || m.roomId === roomId)
        reaction.index.observe(m._id, m.senderAddress || m.sender?.address || '', m.reactions, m.isDeleted || !!m.deletedAt);
    }
    reaction.refresh();
  }, [messages, roomId, room?.roomId, joining, blockedVersion, reaction.index, reaction.refresh]);
  const refreshReactions = useRef(reaction.refresh);
  refreshReactions.current = reaction.refresh;
  const onViewableItemsChanged = useRef(({ viewableItems }: { viewableItems: Array<{ index: number | null; item?: any }> }) => {
    const idx = viewableItems.map((v) => v.index).filter((i): i is number => typeof i === "number");
    visibleRangeRef.current = idx.length ? { min: Math.min(...idx), max: Math.max(...idx) } : null;
    refreshReactions.current();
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
    try {
      flatListRef.current?.scrollToIndex({ index, animated: true, viewPosition: 1 });
    } catch { /* onScrollToIndexFailed */ }
    setUnreadMarkerSeen(true);
  }, [indexOfMessage]);

  /** Leave an older stretch and show the newest lines again. */
  const goToLatest = useCallback(async () => {
    const epoch = ++scrollEpoch.current;
    await backToLatest();
    if (epoch === scrollEpoch.current) scrollToBottom(false);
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
  const attachUri = useCallback(async (uri: string, file?: { name: string; mime: string }, imageMime?: string) => {
    const token = ++attachmentToken.current;
    const picture = imageMime ? { mime: imageMime } : {};
    setAttachment({ uri, ...picture, ...file });
    setAttachmentBusy(true);
    try {
      const name = uri.split("/").pop() || "photo.jpg";
      const { url } = await uploadLiveChatImage(uri, file?.mime ?? imageMime ?? "image/jpeg", file?.name ?? name, myAddress);
      // A second pick while this one was in flight owns the composer now.
      if (token !== attachmentToken.current) return;
      setAttachment({ uri, url, ...picture, ...file });
    } catch (e) {
      console.error("[LiveChat] image upload failed", e);
      if (token !== attachmentToken.current) return;
      setAttachment(null);
      toastError(t("liveChat.fileFailed", "Could not upload this attachment."));
    } finally {
      if (token === attachmentToken.current) setAttachmentBusy(false);
    }
  }, [myAddress, t]);

  /** Check a picked file against what the room takes, then upload it. */
  const attachFile = useCallback(async ({ uri, name, mimeType, size }: { uri: string; name: string; mimeType?: string; size?: number }) => {
    const mime = mimeType === "audio/x-m4a" ? "audio/mp4" : mimeType || "application/octet-stream";
    const video = ["video/quicktime", "video/mp4", "video/webm"].includes(mime);
    const audio = ["audio/mp4", "audio/webm", "audio/mpeg", "audio/ogg"].includes(mime);
    if (!video && !audio && !isAllowedAttachment(name)) {
      toastError(t("liveChat.invalidFile", "Choose a supported video, audio file or document."));
      return;
    }
    const limit = video ? 25 : 10;
    if (size === 0) {
      toastError(t("liveChat.fileSize", { defaultValue: "Choose a non-empty file up to {{size}} MB.", size: limit }));
      return;
    }
    if (size && size > limit * 1024 * 1024) {
      toastError(fileTooBigMessage(limit * 1024 * 1024));
      return;
    }
    await attachUri(uri, { name, mime: video || audio ? mime : "application/octet-stream" });
  }, [attachUri, t]);

  const handlePickFile = useCallback(async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({ type: "*/*", copyToCacheDirectory: true });
      if (result.canceled) return;
      await attachFile(result.assets[0]);
    } catch {
      toastError(t("liveChat.fileFailed", "Could not upload this attachment."));
    }
  }, [attachFile, t]);

  /**
   * Shrink a picture the way post photos are, check it against the upload's
   * cap, and start it uploading. Shared by the picker, paste and the editor.
   */
  const attachPhoto = useCallback(async (photo: { uri: string; width?: number; height?: number; mimeType?: string | null; fileName?: string | null; fileSize?: number | null }) => {
    const out = await shrinkPickedPhoto(photo);
    if (out.fileSize && out.fileSize > CHAT_IMAGE_MAX_BYTES) {
      toastError(fileTooBigMessage(CHAT_IMAGE_MAX_BYTES));
      return;
    }
    await attachUri(out.uri, undefined, out.mimeType || "image/jpeg");
  }, [attachUri]);

  /** The same library picker as a private chat: a photo or a video. */
  const handlePickImage = useCallback(async () => {
    await runWithPermissions(["photos"], async () => {
      try {
        const pick = await pickWithVideoExport((extra) => ImagePicker.launchImageLibraryAsync({
          mediaTypes: ["images", "videos"],
          quality: 0.85,
          ...extra,
          // 720p: a chat video has to fit in 25 MB.
          ...(extra.videoExportPreset !== undefined ? { videoExportPreset: ImagePicker.VideoExportPreset.H264_1280x720 } : null),
          // iPhone photos come back as JPEG rather than HEIC.
          preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
        }));
        const asset = pick.canceled ? null : pick.assets?.[0];
        if (!asset?.uri) return;
        if (asset.type === "video") {
          const name = asset.fileName || asset.uri.split("/").pop() || "video.mp4";
          const mimeType = asset.mimeType || (/\.mov$/i.test(name) ? "video/quicktime" : "video/mp4");
          await attachFile({ uri: asset.uri, name, mimeType, size: asset.fileSize ?? undefined });
          return;
        }
        await attachPhoto({ uri: asset.uri, width: asset.width, height: asset.height, mimeType: asset.mimeType, fileName: asset.fileName, fileSize: asset.fileSize });
      } catch (e: unknown) {
        console.error("[LiveChat] image picker error", e);
      }
    });
  }, [attachPhoto, attachFile]);

  /** A copied screenshot or picture, uploaded the same way as a pick. */
  const handlePasteImage = useCallback(async () => {
    try {
      const file = await clipboardImageFile();
      if (!file) return;
      await attachPhoto({ uri: file.uri, width: file.width, height: file.height, fileSize: file.size });
    } catch (e) {
      console.error("[LiveChat] paste image error", e);
    }
  }, [attachPhoto]);

  // Shared from another app: the first file waits in the box, the words come
  // in as sharedText. This room takes one file per message.
  const sharedInParam = account ? params?.sharedIn : undefined;
  useEffect(() => {
    const share = takeShare(sharedInParam);
    const file = share?.files[0];
    if (!share || !file) return;
    void (file.kind === "image"
      ? attachPhoto({ uri: file.uri, mimeType: file.mimeType, fileName: file.name, fileSize: file.size })
      : attachFile(file));
    if (share.files.length > 1) toastInfo(t("shareIn.onlyFirst"));
  }, [sharedInParam, attachPhoto, attachFile, t]);

  const handleRemoveAttachment = useCallback(() => {
    attachmentToken.current += 1;
    setAttachment(null);
    setAttachmentBusy(false);
  }, []);

  /** Crop & draw, like Build; only for a still picture, never a GIF or a file. */
  const canEditAttachment = !!PhotoStudio && !!attachment && !attachment.name && attachment.mime !== "image/gif";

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
      const epoch = scrollEpoch.current;
      if (hasNewer) await goToLatest();
      // A picture that has finished uploading takes the send: it carries the
      // text as its caption, so the two must not go out as two messages. One
      // still uploading cannot be sent at all — the composer's send button is
      // held while attachmentBusy is true.
      if (attachment?.url) {
        const media: SendMessagePayload = {
          content,
          messageType: "media",
          media: [{ url: attachment.url, type: "image", mimeType: attachment.mime ?? "image/jpeg" }],
        };
        if (replyTo) media.replyTo = replyTo;
        if (!(await sendMessage(media))) return false;
        attachmentToken.current += 1;
        setAttachment(null);
        setReplyingTo.complete(replyingTo, null);
        if (epoch === scrollEpoch.current && !atBottom) scrollToBottom();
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
      if (epoch === scrollEpoch.current && !atBottom) scrollToBottom();
      return true;
    },
    [sendMessage, scrollToBottom, atBottom, editingMessage, editMessage, attachment, replyingTo, setReplyingTo, hasNewer, goToLatest, t, account, isBanned, requestRecap]
  );

  const giftsOn = useAppTokensEnabled();
  const [giftOpen, setGiftOpen] = useState(false);
  const postGift = async (line: string) => {
    if (hasNewer) await goToLatest();
    if (!(await sendMessage({ content: line, messageType: GROUP_GIFT_MESSAGE_TYPE }))) throw new Error("not sent");
    scrollToBottom();
  };

  const handleGifPicked = useCallback(
    async (url: string) => {
      setShowGifPicker(false);
      const epoch = scrollEpoch.current;
      if (hasNewer) await goToLatest();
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
      if (!(await sendMessage(payload))) return false;
      setReplyingTo.complete(replyingTo, null);
      if (epoch === scrollEpoch.current && !atBottom) scrollToBottom();
      return true;
    },
    [sendMessage, replyingTo, setReplyingTo, atBottom, scrollToBottom, hasNewer, goToLatest]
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

  const { isLoading: imageTranslating, error: imageTranslateError, result: imageTranslateResult, translateImage, clearResult: clearImageTranslation } = useImageTranslation();
  const [imageTranslationOpen, setImageTranslationOpen] = useState(false);
  const handleTranslateImage = useCallback((imageUrl: string) => {
    setImageTranslationOpen(true);
    void translateImage(imageUrl);
  }, [translateImage]);

  const handleLongPress = useCallback(
    (msg: LiveChatMessageData, layout: MessageLayout, translate?: TranslateToggle) => {
      if (msg.isDeleted) return;
      listTouchRef.current = null;
      cancelTabSwipe();
      if (Platform.OS === "android") {
        messageMenu.open({ message: msg, layout, translate, keyboardInset: Keyboard.metrics()?.height ?? 0 });
        return;
      }
      // The iOS sheet puts the keyboard away. Anchor to the row's resting place.
      const riding = Math.max(0, keyboard.lift.value - listSlack.value);
      messageMenu.open({
        message: msg, translate, keyboardInset: 0,
        layout: riding > 0 && layout.height > 0 ? { ...layout, y: layout.y + riding } : layout,
      });
    },
    [messageMenu, cancelTabSwipe, keyboard.lift, listSlack]
  );

  // Held line: the list slides up so it clears the hold sheet, and back after.
  // Align a short inverted thread under the header. The keyboard only moves
  // the rows once it has filled the space below them.
  const holdLift = useSharedValue(0);
  const holdLiftStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: -(holdLift.value + Math.max(listSlack.value, keyboard.lift.value)) }],
  }));
  const composerRideStyle = useAnimatedStyle(() => ({ transform: [{ translateY: -keyboard.lift.value }] }));
  const handleHoldLift = useCallback((px: number) => {
    holdLift.value = withTiming(px, px ? HOLD_LIFT_TIMING : HOLD_SETTLE_TIMING);
  }, [holdLift]);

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

  // Moderators: start a debate from a Public Chat line. The Debates screen
  // opens its form with the line as the topic, and on posting it marks the
  // line here as moved, with a link for everyone.
  const handleContextMoveToDebate = useCallback((msg: LiveChatMessageData) => {
    navigation.navigate(ScreenNames.Debates, { moveLine: msg._id, topic: msg.content || "" });
  }, [navigation]);

  // Moderator ban and unban from a message: the same /livechat/mod/ban routes web uses.
  const handleContextBan = useCallback(
    (msg: LiveChatMessageData) => {
      const address = msg.senderAddress?.toLowerCase();
      if (!address) return;
      const name = senderName(msg);
      showConfirm({
        title: t("liveChat.banConfirm", { name }),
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
        title: t("liveChat.unbanConfirm", { name }),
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
      const epoch = ++scrollEpoch.current;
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
        const target = idx * avg - layoutHeightRef.current * 0.7;
        const fromOlder = scrollOffsetRef.current > target;
        const lead = layoutHeightRef.current * 0.9 * (fromOlder ? 1 : -1);
        const maxOffset = Math.max(0, contentHeightRef.current - layoutHeightRef.current);
        const hop = Math.min(maxOffset, Math.max(0, target + lead));
        flatListRef.current?.scrollToOffset({ offset: hop, animated: false });
        delay = 60;
      }
      highlightTimersRef.current.push(setTimeout(() => {
        if (epoch !== scrollEpoch.current) return;
        const index = indexOfMessage(messageId);
        if (index < 0) return;
        try {
          flatListRef.current?.scrollToIndex({ index, animated: true, viewPosition: 0.7 });
        } catch { /* onScrollToIndexFailed */ }
      }, delay));
      // Light the line as the glide settles, then let it fade.
      highlightTimersRef.current.push(setTimeout(() => { openingLine.current = false; }, delay + 700));
      highlightTimersRef.current.push(setTimeout(() => {
        if (epoch !== scrollEpoch.current) return;
        setHighlightedId(messageId);
        highlightTimersRef.current.push(setTimeout(() => setHighlightedId(null), 2600));
      }, delay + 320));
    },
    [listItems, indexOfMessage],
  );
  useEffect(() => () => highlightTimersRef.current.forEach(clearTimeout), []);

  highlightAndScrollRef.current = highlightAndScroll;

  useEffect(() => {
    if (!pendingFocus) return;
    if (!listItems.some((item) => item.type === "message" && item.data._id === pendingFocus)) return;
    // A beat for the list to measure the page that was just swapped in.
    const epoch = scrollEpoch.current;
    const timer = setTimeout(() => {
      if (epoch === scrollEpoch.current) highlightAndScroll(pendingFocus);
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
    const epoch = ++scrollEpoch.current;
    const found = await jumpToMessage(target._id);
    setJumping(false);
    if (epoch !== scrollEpoch.current) return;
    if (!found) {
      toastError(t("chatSearch.gone", { defaultValue: "That message is no longer here" }));
      setSearchView("list");
      return;
    }
    setPendingFocus(target._id);
  }, [search.results, searchText, jumpToMessage, t]);

  const focusMessage = useCallback(async (id: string) => {
    const epoch = ++scrollEpoch.current;
    const found = await jumpToMessage(id);
    if (found && epoch === scrollEpoch.current) setPendingFocus(id);
    return found;
  }, [jumpToMessage]);

  useLinkedMessage(inCall ? null : "public", !joining && room?.roomId === roomId, focusMessage);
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

  // Select, as in private chats: pick several lines, then copy, forward or
  // delete them together from the bar in the composer's place.
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [forwardPicked, setForwardPicked] = useState(false);
  const picking = picked !== null;
  /** Oldest first; the list is newest first. */
  const pickedLines = useMemo(
    () => (picked ? messages.filter((m) => picked.has(m._id) && canPickLine(m) && !hiddenLines.has(m._id))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt)) : []),
    [picked, messages, hiddenLines],
  );
  const startPick = useCallback((msg: LiveChatMessageData) => {
    Keyboard.dismiss();
    setPicked(new Set([msg._id]));
  }, []);
  const togglePick = useCallback((id: string) => {
    setPicked((prev) => {
      const next = new Set(prev ?? []);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);
  const stopPicking = useCallback(() => setPicked(null), []);
  useEffect(() => { setPicked(null); }, [roomId, whalesOn, searchOpen]);
  useEffect(() => {
    if (!picking) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { setPicked(null); return true; });
    return () => sub.remove();
  }, [picking]);
  const copyPicked = useCallback(() => {
    const text = pickedLines.map((m) => (m.content || "").trim()).filter(Boolean).join("\n");
    if (!text) {
      toastError(t("msgSelect.nothingToCopy", { defaultValue: "Nothing to copy in the picked messages" }));
      return;
    }
    copyToClipboard(text);
    toastSuccess(t("msgSelect.copied", { defaultValue: "Copied {{count}} messages", count: pickedLines.length }));
    setPicked(null);
  }, [pickedLines, t]);
  const forwardPickedTo = useCallback(async (conversationId: string) => {
    setForwardPicked(false);
    const lines = pickedLines;
    let ok = 0;
    // One after another, so they arrive in the order they were said.
    for (const line of lines) {
      try { await forwardPublicChatLine({ conversationId, liveMessageId: String(line._id) }); ok += 1; } catch { /* counted below */ }
    }
    if (ok === lines.length) {
      toastSuccess(t("msgSelect.forwarded", { defaultValue: "{{count}} messages forwarded", count: ok }));
      setPicked(null);
    } else if (ok) toastError(t("msgSelect.partForwarded", { defaultValue: "Forwarded {{ok}} of {{total}}", ok, total: lines.length }));
    else toastError(t("publicQuote.failed", { defaultValue: "Could not forward that message" }));
  }, [pickedLines, t]);
  const deletePicked = useCallback(() => {
    const lines = pickedLines;
    const forEveryone = isModerator || lines.every((m) => !!myAddress && (m.senderAddress || m.sender?.address || "").toLowerCase() === myAddress);
    setDeleteRequest(resolveDelete({
      count: lines.length,
      canDeleteForEveryone: forEveryone,
      onDelete: (scope) => {
        for (const line of lines) {
          if (scope === "everyone" && forEveryone) deleteMessage(line._id);
          else hideLineForMe(myAddress, line._id);
        }
        setPicked(null);
      },
    }));
  }, [pickedLines, isModerator, myAddress, deleteMessage]);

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

  const handleReplyPress = useCallback(
    async (messageId: string) => {
      const hidden = hiddenLines.has(messageId);
      if (hidden || !(await focusMessage(messageId))) {
        // Signed out, only the newest stretch can be read.
        if (!hidden && !account && openSignInPage()) return;
        toastError(t("chatSearch.gone", { defaultValue: "That message is no longer here" }));
      }
    },
    [hiddenLines, focusMessage, account, t],
  );
  // A pin can be from any day, so it opens the way a quoted line does.
  const handlePinnedPress = useCallback(
    (msg: LiveChatMessageData) => { void handleReplyPress(msg._id); },
    [handleReplyPress],
  );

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
      const line = (
        <SwipeToReply onReply={handleReply} payload={msg} enabled={!msg.isDeleted && !picked} onRowTouchEnd={cancelTabSwipe}>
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
          onDownvote={downvoteFor(msg)}
          onReply={handleReply}
          onTip={tipFor(msg)}
          picking={!!picked}
        />
        </SwipeToReply>
      );
      // Picking: the whole line is one tap target with a tick on the left; its
      // own taps and holds wait until picking ends.
      const pickable = !!picked && canPickLine(msg);
      const checked = !!picked?.has(msg._id);
      const row = picked ? (
        <Pressable
          testID="public-pick-row"
          disabled={!pickable}
          onPress={() => togglePick(msg._id)}
          accessibilityRole="checkbox"
          accessibilityLabel={`${senderName(msg)}: ${msg.content || ""}`}
          accessibilityState={{ checked, disabled: !pickable }}
          style={{ flexDirection: "row", alignItems: "center", paddingLeft: 10 }}
        >
          {checked && <View pointerEvents="none" style={CHECKED_FILL} />}
          <View style={{ opacity: pickable ? 1 : 0 }}><BulkTick checked={checked} /></View>
          <View style={{ flex: 1 }} pointerEvents="none">{line}</View>
        </Pressable>
      ) : line;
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
      downvoteFor,
      tipFor,
      cancelTabSwipe,
      picked,
      togglePick,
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

  const ListFooter = useMemo(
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
        {/* Still joining: the lines' placeholder below covers it. */}
        {joining ? null : !connected ? (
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
            <EmptyArt icon="messages" />
            <Text className="text-white/60 text-sm mt-3">{t("publicChat.noMessages")}</Text>
          </>
        )}
      </View>
    ),
    [joining, connected, reconnect]
  );

  return (
    <View className="flex-1 bg-theme-background">
      {/* The lines have no bubble: over a painted scene they were lost in the trees. */}
      <ChatFrost />
      {!inCall && <ScreenHeader
        appearance={Platform.OS === "android" ? undefined : "flat"}
        title={whalesOn && whale.community ? whale.community.name : t("publicChat.title")}
        subtitle={whalesOn && whale.community
          ? memberCountLabel(t, whale.community.member_count)
          : subtitle}
        subtitleLead={!whalesOn && connected && !joining ? <LiveChatLens /> : undefined}
        rightContent={RightHeader}
      />}
      {!inCall && <WhaleChatTabs whale={whale} />}

      {whale.show && whale.community && (whalesSeen || whalesOn) ? (
        <View testID="whale-chat-pane" style={{ flex: 1, display: whalesOn ? "flex" : "none" }}
          onTouchStart={onSwipeStart} onTouchEnd={onSwipeEnd}>
          {whale.isMember
            ? <CommunityChatPanel active={whalesOn} community={whale.community} membership={whale.membership} isMember={whale.isMember} />
            : whale.membership === undefined ? null : <WhaleLocked whale={whale} />}
        </View>
      ) : null}

      <View style={{ flex: 1, display: whalesOn ? "none" : "flex" }} onTouchStart={onSwipeStart} onTouchEnd={onSwipeEnd}>

      {!!pins?.length && (
        <PinnedMessagesBar
          pinnedMessages={pins}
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
        <Animated.View style={[{ flex: 1, marginBottom: composerHeight }, holdLiftStyle]}>
        <ReactionArrivalScope style={{ flex: 1 }}>
        <FlatList
          ref={flatListRef}
          inverted
          maintainVisibleContentPosition={atBottom ? undefined : MAINTAIN_POSITION}
          data={listItems}
          // Only the iOS bottom sheet still translates the list under a held finger.
          scrollEnabled={!liftingList}
          renderItem={wallRows(renderItem, "live-chat")}
          keyExtractor={keyExtractor}
          style={{ opacity: landed || !hasRows ? 1 : 0 }}
          contentContainerStyle={hasRows ? { paddingVertical: 8 } : { flex: 1 }}
          ListFooterComponent={ListFooter}
          ListEmptyComponent={ListEmpty}
          onScroll={handleScroll}
          {...panelEvents}
          onViewableItemsChanged={onViewableItemsChanged}
          viewabilityConfig={viewabilityConfig}
          onContentSizeChange={handleContentSizeChange}
          onLayout={handleLayout}
          onEndReached={loadOlder}
          // Well ahead once a finger drags the list; opening the room asks for one page.
          onEndReachedThreshold={reading ? FEED_PAGE_LEAD : 0.3}
          scrollEventThrottle={32}
          initialNumToRender={14}
          {...chatListWindow}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          // A tap anywhere on the messages closes the keyboard, even on a
          // line (lines are pressable, so "handled" alone kept it open).
          onTouchStart={onListTouchStart}
          onTouchEnd={onListTouchEnd}
          onScrollToIndexFailed={(info) => {
            // Row not drawn yet: hop near it without animating, then glide
            // the rest once it is measured. A few tries at most, no loops.
            if (scrollRetryRef.current >= 4) return;
            const target = listItemsRef.current[info.index];
            if (target?.type !== "message") return;
            const attempt = ++scrollRetryRef.current;
            const epoch = scrollEpoch.current;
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
                  viewPosition: marker ? 1 : 0.7,
                });
              } catch { /* reveal at the nearest available row */ }
              if (!landed && marker && attempt === scrollRetryRef.current) revealMarker(epoch);
            }, 80);
          }}
        />
        </ReactionArrivalScope>
        </Animated.View>

        {(hasRows ? !landed : joining) ? (
          // One placeholder from the first frame until the lines show: joining
          // and then finding where the list opens used to be two loaders in
          // two places.
          <ChatLinesSkeleton style={{ bottom: composerHeight }} />
        ) : null}

        {(() => {
          // Same control as DMs: up to the unread line until it has been seen,
          // then down to the newest, with the unread lines still below.
          const up = !!unreadAnchor && !unreadMarkerSeen && unreadMarkerAbove;
          // Resting on the newest line there is nothing below, so the same
          // button points up at a line of yours with a new reaction. Each tap
          // steps to the next one up; after the last it goes down again.
          const toReaction = !up && (atBottom || reaction.running) && !!reaction.id;
          const show = landed && (up || !atBottom || toReaction || reaction.running);
          const jumpToReaction = () => {
            const epoch = ++scrollEpoch.current;
            void reaction.jump(
              (id, accept) => jumpToMessage(id, row => epoch === scrollEpoch.current &&
                (!row.roomId || row.roomId === roomId) && !row.isDeleted && !row.deletedAt &&
                accept(row.senderAddress || row.sender?.address || '', row.reactions)),
              id => { if (epoch === scrollEpoch.current) setPendingFocus(id); },
              () => { if (epoch === scrollEpoch.current) toastError(t("chatSearch.gone")); },
            );
          };
          return (
            <Animated.View pointerEvents="box-none" style={[{ position: "absolute", right: 16, bottom: composerHeight + 12 }, composerRideStyle]}>
              <ThreadJumpButton
                show={show}
                up={up || toReaction}
                reaction={toReaction}
                counter={jumpCount}
                hideCount={atBottom || toReaction}
                onPress={up ? scrollToUnreadMarker : toReaction ? jumpToReaction : () => {
                  reaction.cancel();
                  if (hasNewer) void goToLatest();
                  else scrollToBottom();
                }}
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
          onLayout={(e) => { lastComposerHeight = e.nativeEvent.layout.height; setComposerHeight(lastComposerHeight); }}
        >
          {/* Same as the DM composer and web: plain page colour with the
              hairline on top, no rounded frosted box. */}
          <MessageSurface material={false} />
          {/* Always there, so the line never moves the field beside it: iPhone
              put the keyboard away when it did. */}
          <View collapsable={false}>
            {typingText ? (
              <View className="px-4 py-1.5 border-b border-white/5">
                <Text className="text-white/60 text-xs italic">{typingText}</Text>
              </View>
            ) : null}
          </View>

          {picking ? (
            <MessageSelectBar
              count={pickedLines.length}
              ownCount={pickedLines.length}
              onCopy={copyPicked}
              onForward={() => setForwardPicked(true)}
              onDelete={deletePicked}
              onCancel={stopPicking}
            />
          ) : communityMuted && communityMute ? (
            <CommunityMuteNotice until={communityMute.until} />
          ) : (
          <LiveChatInput
            maxLength={isPublicRoom && isModerator ? 5000 : 500}
            onSend={handleSend}
            incomingLink={sharedLiveUrl}
            onIncomingLinkApplied={clearSharedLive}
            replyingTo={replyingTo}
            onCancelReply={handleCancelReply}
            editingMessage={editingMessage}
            onCancelEdit={() => setEditingMessage(null)}
            isBanned={isBanned}
            canSend={canSend}
            connected={connected}
            onTyping={setTyping}
            slowMode={room?.slowMode}
            slowModeSeconds={room?.slowModeSeconds}
            onGifPress={() => setShowGifPicker(true)}
            onSendGif={handleGifPicked}
            onPickFile={handlePickFile}
            onPickGift={giftsOn && isPublicRoom && account ? () => setGiftOpen(true) : undefined}
            // A video shows its first frame here, like a photo, once there is one.
            attachmentName={attachedVideo && attachedPoster ? undefined : attachment?.name}
            onPickImage={handlePickImage}
            onPasteImage={handlePasteImage}
            attachmentUri={(attachedVideo && attachedPoster?.uri) || attachment?.uri || null}
            onRemoveAttachment={handleRemoveAttachment}
            onEditAttachment={canEditAttachment ? () => setEditingPhoto(true) : undefined}
            attachmentBusy={attachmentBusy}
          />
          )}
        </Animated.View>
      </View>
      </View>

      {PhotoStudio && editingPhoto && attachment && (
        <PhotoStudio
          photos={[{ baseUri: attachment.uri, mimeType: attachment.mime }]}
          startIndex={0}
          startTab="crop"
          onClose={() => setEditingPhoto(false)}
          onDone={(results) => {
            setEditingPhoto(false);
            const r = results[0];
            if (r) void attachPhoto({ uri: r.uri, width: r.width, height: r.height, mimeType: r.mimeType, fileName: r.fileName });
          }}
        />
      )}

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

      {giftOpen && !!account && (
        <GroupGiftSheet communityId="global" walletAddress={account} post={postGift} onClose={() => setGiftOpen(false)} />
      )}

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
      <WhenOpened open={forwardPicked}>
        {() => (
          <ForwardPickerModal
            visible={forwardPicked}
            onClose={() => setForwardPicked(false)}
            onSelect={(id) => { void forwardPickedTo(String(id)); }}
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

      {bubbleOpen ? <ChatBubbleColorSheet chatId={PUBLIC_CHAT_BUBBLE_ID} visible onClose={() => setBubbleOpen(false)} /> : null}
      {!whalesOn && (
        <MessageMenuHost key={roomId} menu={messageMenu}
          onVisibilityChange={Platform.OS === "android" ? undefined : setLiftingList}>
          {(held, close) => (
            <LiveChatContextMenu
              visible={!!held}
              message={held?.message ?? null}
              layout={held?.layout ?? null}
              keyboardInset={held?.keyboardInset ?? 0}
              isMe={!!myAddress && held?.message.senderAddress?.toLowerCase() === myAddress}
              viewerAddress={myAddress}
              isModerator={isModerator}
              onClose={close}
              onReply={handleReply}
              onReact={handleSelectReaction}
              onEdit={handleContextEdit}
              onBubbleColor={() => setBubbleOpen(true)}
              onDelete={handleContextDelete}
              onPin={handleContextPin}
              onMoveToDebate={roomId === "global" ? handleContextMoveToDebate : undefined}
              onSeeMessages={handleContextSeeMessages}
              onCopyLink={handleContextCopyLink}
              onForward={myAddress ? setForwardLine : undefined}
              onSelect={myAddress ? startPick : undefined}
              isSenderBanned={!!held?.message.senderAddress && (room?.bannedUsers || []).some(
                (a) => a?.toLowerCase() === held.message.senderAddress.toLowerCase()
              )}
              onBan={handleContextBan}
              onUnban={handleContextUnban}
              translate={held?.translate}
              onTranslateImage={handleTranslateImage}
              onShowReactors={setReactorsFor}
              onLift={handleHoldLift}
              onDownvote={held && downvoteFor(held.message) ? (msg) => handleDownvote(msg._id) : undefined}
            />
          )}
        </MessageMenuHost>
      )}

      {imageTranslationOpen ? (
        <ImageTranslationSheet
          visible
          onClose={() => { setImageTranslationOpen(false); clearImageTranslation(); }}
          isLoading={imageTranslating}
          error={imageTranslateError}
          result={imageTranslateResult}
        />
      ) : null}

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

      <GlassTipSheet
        visible={tipOpen}
        onClose={() => setTipOpen(false)}
        toAddress={tipLine?.senderAddress ?? ""}
        recipientName={tipLine ? senderName(tipLine) : undefined}
        tipContext="user"
        chatMessageId={tipLine?._id}
      />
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
}

// The call modal lives outside the navigator. Never inherit a topic room,
// shared text or a pending token share from the screen behind it.
export function PublicCallChat() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <LiveChatScreen inCall />
    </GestureHandlerRootView>
  );
}

export default function AccountLiveChatScreen() {
  const route = useRoute<RouteProp<AppStackParamList, ScreenNames.LiveChat>>();
  const user = useUser();
  const account = (user?.walletAddress || user?.address || "").toLowerCase();
  return <LiveChatScreen key={account} params={route.params} />;
}
