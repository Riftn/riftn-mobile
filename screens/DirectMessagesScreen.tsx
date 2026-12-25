import { usePerfProbe, perfMark } from "../libs/perfTrace";
import { usePanelScrollEvents } from "../hooks/useFeedScrollLifecycle";
import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  FlatList,
  Text,
  TouchableOpacity,
  View,
  KeyboardAvoidingView,
  Platform,
  Alert,
  BackHandler,
  type TextInput,
} from "react-native";
import { DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import PullRefreshArea, { PullRefreshScrollView } from "../components/Feed/PullRefreshArea";

import { Image } from "expo-image";
import Icon from "../components/ui/Icon";
import DeferredTextInput from "../components/ui/DeferredTextInput";
import LoadErrorState from "../components/ui/LoadErrorState";
import { useNavigation, useRoute } from "@react-navigation/native";
import { ScreenNames } from "../navigation/ScreenNames";
import NewDMModal from "../components/DM/NewDMModal";
import ChatSearchDiscover from "../components/DM/ChatSearchDiscover";
import { chatTime, sortChats, type ChatOrder } from "../libs/chat-list-order";
import GroupChatRow from "../components/DM/GroupChatRow";
import { CHAT_ROW_MIN_HEIGHT, CHAT_ROW_PHOTO, CHAT_ROW_RADIUS, ChatCard, useChatListSpacing } from "../components/DM/ChatCard";
import { ChatListSkeleton } from "../components/DM/ChatListSkeleton";
import UnreadCountChip from "../components/DM/UnreadCountChip";
import DeleteMessageSheet, { type DeleteRequest, type DeleteScope } from "../components/DM/DeleteMessageSheet";
import { chatTimes, publicChatAt, usePublicChatLastLine, useRoomChatSummaries } from "../hooks/useRoomChatSummaries";
import { roomPreviewLine } from "../libs/room-chat-read";
import { formatShortAgo } from "../libs/date.util";
import ReactionAlertBadge, { reactionAlertLine } from "../components/DM/ReactionAlertBadge";
import { ReactionArrivalScope } from "../components/ChatReactions/ReactionArrival";
import CreateCommunitySheet from "../components/Communities/CreateCommunitySheet";
import { getUserCommunities } from "../services/communities.service";
import { chatsFromMemberships } from "../libs/community-kinds";
import { useChatPrefs, isPrefMuted, isPrefArchived, pinnedAt } from "../hooks/useChatPrefs";
import { PUBLIC_CHAT_PREF_ID, roomChatId } from "../services/dm/dm.api";
import { useQuery } from "@tanstack/react-query";
import type { Community } from "../types/community";
import DMSettingsModal from "../components/DM/DMSettingsModal";
import { ChatTextSizePicker } from "../components/LiveChat/ChatTextSizeButton";
import { useDmMute } from "../libs/dmMute";
import DMSettingsMenu from "../components/DM/DMSettingsMenu";
import ChatBubbleColorSheet from "../components/DM/ChatBubbleColorSheet";
import { ALL_CHATS_BUBBLE } from "../libs/chat-bubble-color";
import ConversationItem from "../components/DM/ConversationItem";
import { MessageMenuHost, useMessageMenu } from "../components/Chat/MessageMenuHost";
import type { MessageLayout } from "../components/Chat/measureMessageRow";
import ConversationContextMenu from "../components/DM/ConversationContextMenu";
import { useUser, useAuthState, type User } from "../context/AuthContext";
import { preloadPublicLiveChatHistory } from "../services/livechat.service";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import { truncateAddress } from "../libs/strings.util";
import { toastSuccess, toastError } from "../libs/toast";
import { setAppPref, useAppPrefs } from "../hooks/useAppPrefs";
import { toast } from "sonner-native";
import NotesSheet, { StatusRow } from "../components/DM/NotesSheet";
import type { NoteEntry } from "../services/notes.service";
import type { StoryAuthor } from "../services/stories.service";
import { scheduleDelete, undoDelete, usePendingDeletes, UNDO_WINDOW_MS } from "../libs/undoable-delete";
import { blockUser } from "../services/block.service";
import { isAuthorBlocked, useBlockedAuthorsVersion } from "../libs/blocked-authors";
import { deleteConversation, getDmUserStatus, addFreeAccess, removeFreeAccess, type DmUserStatus } from "../services/dm/dm.api";
import SignInGate from "../components/auth/SignInGate";
import type {
  DmConversation,
  DmUser,
} from "../services/dm/dm.types";
import { getOtherParticipant } from "../services/dm/dm.types";
import { useDmContacts, dmActions, dmGeneration, isDmAccount } from "../store/dm.store";
import { useKeyboardOffset } from "../hooks/useKeyboardLayout";
import { useDMContext } from "../context/DMContext";
import { FIELD_TEXT } from "../theme/inputs";
import { useAppTheme } from "../context/ThemeContext";
import { SEARCH_INPUT_CLEAR, useSearchFieldMaterial } from '../hooks/useSearchFieldMaterial';
import { usePublicChatUnreadCount } from "../hooks/usePublicChatUnread";
import { themeIconUrl } from '../theme/icons';
import BulkChatBar from "../components/DM/BulkChatBar";
import { sendToMany } from "../services/dm/bulk-reply";
import { useWebSocketApi } from "../context/WebSocketContext";
import { DMSocketEvent } from "../services/enums/dm-socket-events.enum";
import { useTabBarHide } from "../context/TabBarHideContext";
import { useChatTabs } from "../hooks/useChatTabs";
import SavedMessages from "../components/DM/SavedMessages";
import { setPendingChatLink } from "../libs/chatMessageLink";
import { ChatGroupsSwitch, ChatTabActions, ChatTabBar, ChatTabEditor, ChatTabsManager, confirmDeleteTab, type TabCandidate } from "../components/DM/ChatTabs";
import { PUBLIC_CHAT_TAB_ID } from "../services/dm/dm.api";
import { getAvatarUrl } from "../libs/misc";
import { personName } from "../libs/person-name";
const renderPullScroll = (props: React.ComponentProps<typeof PullRefreshScrollView>) => <PullRefreshScrollView {...props} />;

// Cards sit apart; no divider lines (design B).
const SEARCH_ACTION = { width: 28, height: 28, borderRadius: 6, alignItems: "center", justifyContent: "center" } as const;
const LIGHT_TOOL = { backgroundColor: "rgba(0,0,0,0.08)" } as const;
const TOOL = { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(255,255,255,0.08)" } as const;
const BARE_TOOL = { backgroundColor: "transparent" } as const;
const TOOL_HIT = { left: 3, right: 3, top: 4, bottom: 4 } as const;

/** One row of the list: a private chat, a group (channel, community) or Public Chat. */
type ChatListRow = ChatOrder & { id: string } & (
  | { kind: "dm"; conv: DmConversation }
  | { kind: "room"; room: ReturnType<typeof chatsFromMemberships>[number] }
  | { kind: "public" }
);

const DirectMessagesInner: React.FC = () => {
  usePerfProbe("DirectMessages");
  const { t } = useTranslation();
  const { theme, isLight, skin } = useAppTheme();
  const toolInk = theme === "scroller" ? "#FFFFFF" : isLight ? "#27272A" : "#D4D4D8";
  const titleIconUrl = themeIconUrl(theme, 'messages');
  const searchField = useSearchFieldMaterial();
  const navigation = useNavigation<any>();
  const user = useUser();
  const publicUnread = usePublicChatUnreadCount();
  const { isSignedIn, needsUsername } = useAuthState();

  const { contactsLoading, contactsError, refreshContacts } = useDMContext();
  const conversations = useDmContacts();
  // The conversations the inbox first has are drawn as they are; only one that
  // arrives after that fades in. Fading every row on the first open made the
  // whole list read as still loading.
  const firstIdsRef = useRef<Set<string> | null>(null);
  const searchInputRef = useRef<TextInput>(null);
  if (firstIdsRef.current === null && conversations.length > 0) {
    firstIdsRef.current = new Set(conversations.map((c) => c._id));
  }
  const pendingDeletes = usePendingDeletes();
  const { showUserProfile } = useUserProfileSheet();
  // The KeyboardAvoidingView below is this screen's outermost element, so the
  // only chrome above it is the root SafeAreaView's own inset.
  const keyboardOffset = useKeyboardOffset();

  const myUserId = (user as any)?.id as string | undefined;
  const myAddress = (
    (user as any)?.walletAddress || (user as any)?.address || ""
  ).toLowerCase();

  const [query, setQuery] = useSurfaceDraft("screens/DirectMessagesScreen.tsx:query", "");
  const [menuVisible, setMenuVisible] = useState(false);
  const clearSearch = useCallback(() => { setQuery(""); searchInputRef.current?.blur(); }, [setQuery]);
  const [newChatKind, setNewChatKind] = useState<"group" | "channel" | null>(null);
  const [notesVisible, setNotesVisible] = useState(false);
  const [startWritingStatus, setStartWritingStatus] = useState(false);
  const [notesView, setNotesView] = useState<NoteEntry | null>(null);
  const openNotes = useCallback((entry: NoteEntry | null, write = false) => { setStartWritingStatus(write); setNotesView(entry); setNotesVisible(true); }, []);
  // You, for the Status row's first tile before you have posted one.
  const statusMe = useMemo<StoryAuthor | null>(() => {
    const u = user as any;
    const address = (u?.address || u?.walletAddress || "") as string;
    if (!address) return null;
    return { address, username: u?.username ?? null, displayName: u?.displayName ?? null, avatarImageUrl: u?.avatarImageUrl || u?.avatarUrl || null };
  }, [user]);
  // Notes ride in the chat cards: a person's in their chat, members' in a group's.
  const { data: memberships } = useQuery({
    queryKey: ["communities", "user", myAddress],
    queryFn: () => getUserCommunities(myAddress),
    enabled: !!myAddress,
    staleTime: 30_000,
  });
  // Communities join the list when the member chose Show in Chats (the same
  // setting the website reads).
  const { byId: chatPrefs, update: updateChatPref, seeReactions, refresh: refreshChatPrefs } = useChatPrefs(!!myAddress);
  const publicReactions = chatPrefs.get(PUBLIC_CHAT_PREF_ID)?.reactions ?? null;
  const groupChats = useMemo(() => {
    // A group is found by its name or its @name (the slug in its link), so
    // "riftn-turkiye" or "@riftn-turkiye" finds Riftn Türkiye (Requests 483e1e5f).
    const q = query.trim().toLowerCase().replace(/^@/, "");
    return chatsFromMemberships(memberships, (id) => !!chatPrefs.get(roomChatId(id))?.listedAt)
      .filter((c) => !q || c.name.toLowerCase().includes(q) || (c.slug || "").toLowerCase().includes(q));
  }, [memberships, query, chatPrefs]);
  const openGroupChat = useCallback((c: Community, invite = false) => {
    if (chatPrefs.get(roomChatId(c.id))?.markedUnread) void updateChatPref(roomChatId(c.id), { unread: false });
    seeReactions(roomChatId(c.id));
    navigation.navigate(ScreenNames.CommunityDetail as any, { slug: c.slug, tab: "chat", ...(invite ? { invite: true } : {}) });
  }, [navigation, chatPrefs, updateChatPref, seeReactions]);
  const { muted: dnd, setMuted, disabled: dndDisabled } = useDmMute();
  const [sizeVisible, setSizeVisible] = useState(false);
  // Messages menu > Bubble colour: one colour for every chat.
  const [bubbleVisible, setBubbleVisible] = useState(false);
  const [newDmVisible, setNewDmVisible] = useState(false);
  const [dmSettingsVisible, setDmSettingsVisible] = useState(false);

  // Own DM status (for creator features like free access toggle)
  const [myDmStatus, setMyDmStatus] = useState<DmUserStatus | null>(null);

  const inboxMenu = useMessageMenu<{ conv: DmConversation; user?: DmUser; layout?: MessageLayout }>();
  const inboxMotion = usePanelScrollEvents({ onScrollBeginDrag: inboxMenu.close });

  // Fetch own DM status
  useEffect(() => {
    if (!myAddress) return;
    getDmUserStatus(myAddress)
      .then((s) => { if (s) setMyDmStatus(s); })
      .catch(() => {});
  }, [myAddress]);

  // A conversation with someone the viewer blocked leaves the list at once.
  const blockedVersion = useBlockedAuthorsVersion();

  const [showRequests, setShowRequests] = useState(false);
  const [savedOpen, setSavedOpen] = useState(false);
  const [savedDraft, setSavedDraft] = useState<{ owner: string; text?: string } | null>(null);
  const route = useRoute();
  const savedTarget = (route.params as { savedTarget?: { owner: string; text?: string } } | undefined)?.savedTarget;
  useEffect(() => {
    if (!savedTarget || !myAddress) return;
    navigation.setParams({ savedTarget: undefined });
    if (savedTarget.owner !== myAddress) return;
    setSavedDraft(savedTarget);
    setSavedOpen(true);
  }, [savedTarget, myAddress, navigation]);
  const requestChats = useMemo(
    () => conversations.filter((c) => c.isRequest && !pendingDeletes.has(c._id)
      && !isAuthorBlocked(getOtherParticipant(c, myUserId, myAddress)?.address)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [conversations, pendingDeletes, myUserId, myAddress, blockedVersion],
  );
  const requestUnread = requestChats.reduce((n, c) => n + (c.unreadCount || 0), 0);
  // The last request was accepted or deleted: nothing left to show here.
  const noRequestsLeft = requestChats.length === 0;
  useEffect(() => { if (noRequestsLeft) setShowRequests(false); }, [noRequestsLeft]);

  /*
   * Tabs at the top of the list: All, Unread, Direct, Communities, Requests
   * and the person's own tabs, the same ones riftn.com/chat shows. A search
   * looks through everything, so the tabs step aside while one is typed.
   */
  const chatTabs = useChatTabs(!!myAddress);
  const appPrefs = useAppPrefs();
  const [activeTabRaw, setActiveTab] = useState("all");
  const tabsOn = !!myAddress && !query.trim();
  const activeTabView = chatTabs.tabs.find((x) => x.id === activeTabRaw && !x.hidden);
  const showingArchive = tabsOn && activeTabRaw === "archived";
  const activeTab = showingArchive ? "archived" : tabsOn && activeTabView ? activeTabView.id : "all";
  const customTab = tabsOn && activeTabView && !activeTabView.builtin ? activeTabView : null;
  const requestsTabShown = !chatTabs.tabs.find((x) => x.id === "requests")?.hidden;
  useEffect(() => {
    if (noRequestsLeft && !contactsLoading && activeTabRaw === "requests") setActiveTab("all");
  }, [noRequestsLeft, contactsLoading, activeTabRaw]);
  const [tabEditor, setTabEditor] = useState<{ id?: string; preset?: string[] } | null>(null);
  const [tabManager, setTabManager] = useState(false);
  const [tabActions, setTabActions] = useState<{ kind: "tab"; id: string } | { kind: "chat"; id: string } | null>(null);
  const requestsMode = showRequests || activeTab === "requests";
  const inRequests = requestsMode && !query.trim();
  // Unread keeps chats with something new; Groups keeps
  // groups, channels and community chats.
  const tabFilter: "all" | "unread" | "groups" = !query.trim() && !inRequests
    ? (activeTab === "unread" ? "unread" : activeTab === "communities" ? "groups" : "all")
    : "all";
  // Groups switched off at the top of the list (web lib/messages-groups): All
  // and Unread keep one-to-one chats only. the Groups tab and your own tabs still
  // show groups, and a search still looks through everything.
  const groupsShown = appPrefs.messagesGroups;
  const groupsOff = !groupsShown && tabsOn && (activeTab === "all" || activeTab === "unread" || activeTab === "direct");
  const convInTab = useCallback((c: DmConversation) =>
    customTab ? customTab.chats.includes(c._id) : true, [customTab]);
  const roomInTab = useCallback((c: { id: string }) =>
    activeTab === "direct" || groupsOff ? false : customTab ? customTab.chats.includes(roomChatId(c.id)) : true, [activeTab, customTab, groupsOff]);
  const publicInTab = showingArchive || activeTab === "direct" || activeTab === "communities" || groupsOff ? false : customTab ? customTab.chats.includes(PUBLIC_CHAT_TAB_ID) : true;

  const archivedDm = useCallback((c: DmConversation) => isPrefArchived(
    chatPrefs.get(c._id), c.messages?.[0]?.createdAt || c.lastMessageAt || c.updatedAt,
  ), [chatPrefs]);
  const archivedRoom = useCallback((c: { id: string }) => isPrefArchived(chatPrefs.get(roomChatId(c.id))), [chatPrefs]);

  // Filtered conversations (the list below puts them in order)
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = q
      ? conversations.filter((c) => {
          const other = getOtherParticipant(c, myUserId, myAddress);
          const title = (
            other?.displayName ||
            other?.username ||
            other?.address ||
            ""
          ).toLowerCase();
          const preview =
            c.messages?.[0]?.content?.toLowerCase() || "";
          return title.includes(q) || preview.includes(q);
        })
      : conversations;
    // First messages from people you don't follow wait under Requests. A
    // search looks through both, so a request is never unfindable.
    const scoped = q ? list : list.filter((c) => !!c.isRequest === requestsMode);
    return scoped
      .filter(c => q || requestsMode || archivedDm(c) === showingArchive)
      .filter((c) => !pendingDeletes.has(c._id))
      .filter((c) => !isAuthorBlocked(getOtherParticipant(c, myUserId, myAddress)?.address));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversations, query, myUserId, myAddress, pendingDeletes, blockedVersion, requestsMode, archivedDm, showingArchive]);

  const convHasUnread = useCallback(
    (c: DmConversation) => (c.unreadCount || 0) > 0 || !!chatPrefs.get(c._id)?.markedUnread || !!chatPrefs.get(c._id)?.reactions,
    [chatPrefs],
  );
  const shown = useMemo(
    () => (tabFilter === "groups" ? [] : tabFilter === "unread" ? filtered.filter(convHasUnread) : filtered).filter((c) => inRequests || convInTab(c)),
    [filtered, tabFilter, convHasUnread, convInTab, inRequests],
  );
  // Newest line + unread number for each group row, and General Chat's newest line.
  const roomSummaries = useRoomChatSummaries(groupChats.map((c) => c.id), isSignedIn ? myAddress : null);
  const publicLastLine = usePublicChatLastLine(!!isSignedIn);
  const shownGroups = useMemo(
    () => (tabFilter === "unread" ? groupChats.filter((c) => !!chatPrefs.get(roomChatId(c.id))?.markedUnread || !!chatPrefs.get(roomChatId(c.id))?.reactions || (roomSummaries[c.id]?.unread ?? 0) > 0) : groupChats).filter(roomInTab).filter(c => query.trim() || archivedRoom(c) === showingArchive),
    [groupChats, tabFilter, chatPrefs, roomInTab, roomSummaries, archivedRoom, showingArchive, query],
  );
  const roomsUnread = groupChats.filter(c => !archivedRoom(c)).reduce((n, c) => n + (roomSummaries[c.id]?.unread ?? 0), 0);
  const inboxUnreadChats = useMemo(
    () => conversations.filter((c) => !c.isRequest && !pendingDeletes.has(c._id) && !archivedDm(c) && convHasUnread(c)).length
      + groupChats.filter((c) => !archivedRoom(c) && (chatPrefs.get(roomChatId(c.id))?.markedUnread || chatPrefs.get(roomChatId(c.id))?.reactions)).length,
    [conversations, pendingDeletes, convHasUnread, groupChats, chatPrefs, archivedDm, archivedRoom],
  );

  // Rows waiting out their undo window count as gone, so swiping away the last
  // one lands on the real empty state rather than "no matches".
  const hasConversations = (conversations || []).some((c) => !pendingDeletes.has(c._id));
  // People you already have a chat with; a chat search that misses suggests others.
  const knownAddresses = useMemo(
    () => new Set((conversations || []).map((c) => (getOtherParticipant(c, myUserId, myAddress)?.address || "").toLowerCase()).filter(Boolean)),
    [conversations, myUserId, myAddress],
  );


  const openMenu = useCallback(() => setMenuVisible(true), []);
  const closeMenu = useCallback(() => setMenuVisible(false), []);
  const toggleDnd = () => { void setMuted(!dnd); };
  const openNewDM = useCallback(() => {
    closeMenu();
    setNewDmVisible(true);
  }, [closeMenu]);
  const openDmSettings = useCallback(() => {
    closeMenu();
    setDmSettingsVisible(true);
  }, [closeMenu]);


  /*
   * Picking several chats at once: hold a chat, choose Select, then tap
   * others. The bar at the foot marks them read or unread, sends one reply to
   * all of them, or deletes them. null = not picking. Group and community
   * chats are keyed by their settings id (roomChatId), DMs by their own id.
   */
  const [bulkIds, setBulkIds] = useState<Set<string> | null>(null);
  const picking = bulkIds !== null;
  const pickingRef = useRef(false);
  pickingRef.current = picking;
  const toggleBulk = useCallback((id: string) => setBulkIds((prev) => {
    const next = new Set(prev ?? []);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  }), []);
  const endPicking = useCallback(() => setBulkIds(null), []);
  // Switching between the inbox and Requests, or searching, starts fresh.
  useEffect(() => { setBulkIds(null); }, [showRequests, activeTabRaw, myAddress]);
  // Android back leaves picking before it leaves the screen.
  useEffect(() => {
    if (!picking) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => { setBulkIds(null); return true; });
    return () => sub.remove();
  }, [picking]);
  // The bar takes the bottom nav's place while picking, as in Photos and Mail.
  const tabBarHide = useTabBarHide();
  useEffect(() => {
    if (!tabBarHide) return;
    tabBarHide.value = picking ? -100 : 0;
  }, [picking, tabBarHide]);
  useEffect(() => () => { if (tabBarHide) tabBarHide.value = 0; }, [tabBarHide]);

  const handleConvLongPress = useCallback(
    (conv: DmConversation, otherUser: DmUser | undefined, layout?: MessageLayout) => {
      if (pickingRef.current) { toggleBulk(conv._id); return; }
      inboxMenu.open({ conv, user: otherUser, layout });
    },
    [toggleBulk, inboxMenu],
  );

  const handleAvatarPress = useCallback(
    (otherUser: DmUser | undefined) => {
      const id = otherUser?.username || otherUser?.address;
      if (id) showUserProfile(id, { source: "dm-list" });
    },
    [showUserProfile],
  );

  const handleCtxOpenChat = useCallback((ctxConv: DmConversation, ctxUser?: DmUser) => {
    const title =
      ctxUser?.displayName ||
      ctxUser?.username ||
      truncateAddress(ctxUser?.address || "");
    navigation.navigate(ScreenNames.Chat as any, {
      conversationId: ctxConv._id,
      title,
    });
  }, [navigation]);

  /*
   * Block and delete are reachable two ways now — the long-press menu and the
   * left swipe on the row — so both take their target as an argument instead of
   * reading whatever the menu happens to have selected.
   */
  // Both are one swipe away and neither can be taken back from here, so each
  // asks first.
  const blockConvUser = useCallback((user: DmUser | undefined) => {
    const addr = user?.address;
    if (!addr) return;
    const name = user?.displayName || user?.username || t("dm.userFallback");
    Alert.alert(t("common.blockUserTitle"), t("common.blockUserDesc", { name }), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("common.block"),
        style: "destructive",
        onPress: async () => {
          try {
            await blockUser(addr, "Blocked from DM list");
            toastSuccess(t("postOptions.blockedUser", { name }));
          } catch (e) {
            toastError(e, t("dm.failedToBlock"));
          }
        },
      },
    ]);
  }, [t]);

  // The row goes at once, with Undo in the toast; the real delete runs when
  // that window closes. A confirm dialog after every swipe defeated the point
  // of swiping, and a mistaken swipe is exactly what Undo is for.
  const deleteConvNow = useCallback(
    (conv: DmConversation | null, scope: DeleteScope = "me") => {
      if (!conv || !isDmAccount(myAddress)) return;
      const id = conv._id;
      const owner = dmGeneration();
      scheduleDelete(id, async () => {
        if (dmGeneration() !== owner) return;
        try {
          await deleteConversation(id, myAddress, { forEveryone: scope === "everyone" });
          if (dmGeneration() === owner) dmActions.removeConversation(id);
        } catch (e) {
          if (dmGeneration() === owner) toastError(e, t("dm.failedToDeleteConversation"));
        }
      });
      const toastId = toastSuccess(t("toasts.conversation_deleted"), {
        duration: UNDO_WINDOW_MS,
        actionLabel: t("common.undo"),
        onActionPress: () => {
          if (dmGeneration() === owner) undoDelete(id);
          toast.dismiss(toastId);
        },
      });
    },
    [myAddress, t],
  );

  // Deleting a whole chat asks first: Delete for me, Delete for both (1:1
  // chats), or Cancel. Same sheet as deleting a message. Opened a beat after
  // the hold menu closes: iOS won't raise a modal over a closing one.
  const [chatDeleteRequest, setChatDeleteRequest] = useState<DeleteRequest | null>(null);
  const deleteConv = useCallback(
    (conv: DmConversation | null, afterMenu = false) => {
      if (!conv) return;
      const peer = getOtherParticipant(conv, myUserId, myAddress);
      const open = () => setChatDeleteRequest({
        subject: "chat",
        count: 1,
        canDeleteForEveryone: (conv.participants?.length ?? 0) <= 2,
        oneToOne: true,
        peerName: peer?.displayName || peer?.username || null,
        onDelete: (scope) => deleteConvNow(conv, scope),
      });
      if (afterMenu) setTimeout(open, 250); else open();
    },
    [deleteConvNow, myUserId, myAddress],
  );

  const ws = useWebSocketApi();
  // Someone reacted to one of your DMs: the list's reaction badges refresh now.
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = ws.on(DMSocketEvent.ReactionUpdated, (payload: { added?: string; by?: string }) => {
      if (!payload?.added || !payload.by || payload.by.toLowerCase() === (myAddress || "").toLowerCase()) return;
      clearTimeout(timer);
      timer = setTimeout(refreshChatPrefs, 600);
    });
    return () => { clearTimeout(timer); off?.(); };
  }, [ws, myAddress, refreshChatPrefs]);
  // The other person deleted a 1:1 chat for both of you: it leaves the list.
  useEffect(() => {
    const off = ws.on(DMSocketEvent.ConversationDeleted, (payload: { dmId?: string; forEveryone?: boolean }) => {
      if (payload?.forEveryone && payload.dmId) dmActions.removeConversation(payload.dmId);
    });
    return () => { off?.(); };
  }, [ws]);
  // Only chats still on screen count (one may have been deleted meanwhile).
  const bulkChats = useMemo(
    () => (bulkIds ? filtered.filter((c) => bulkIds.has(c._id)) : []),
    [bulkIds, filtered],
  );
  const bulkRooms = useMemo(
    () => (bulkIds && !inRequests ? groupChats.filter((c) => bulkIds.has(roomChatId(c.id))) : []),
    [bulkIds, groupChats, inRequests],
  );
  const bulkCount = bulkChats.length + bulkRooms.length;
  const bulkAllUnread = bulkCount > 0
    && bulkChats.every((c) => (c.unreadCount || 0) > 0 || !!chatPrefs.get(c._id)?.markedUnread)
    && bulkRooms.every((c) => !!chatPrefs.get(roomChatId(c.id))?.markedUnread);

  const bulkAllArchived = bulkChats.every(archivedDm) && bulkRooms.every(archivedRoom);
  const bulkAllPinned = bulkCount > 0
    && bulkChats.every((c) => pinnedAt(chatPrefs.get(c._id)) > 0)
    && bulkRooms.every((c) => pinnedAt(chatPrefs.get(roomChatId(c.id))) > 0);
  const bulkTogglePin = () => {
    const ids = [...bulkChats.map(c => c._id), ...bulkRooms.map(c => roomChatId(c.id))];
    const pinned = !bulkAllPinned;
    setBulkIds(null);
    for (const id of ids) void updateChatPref(id, { pinned });
  };
  const activeArchiveAccount = useRef(myAddress);
  activeArchiveAccount.current = myAddress;
  const bulkToggleArchive = async () => {
    const ids = [...bulkChats.map(c => c._id), ...bulkRooms.map(c => roomChatId(c.id))];
    setBulkIds(null);
    for (const id of ids) {
      if (activeArchiveAccount.current !== myAddress) break;
      await updateChatPref(id, { archived: !bulkAllArchived });
    }
  };
  const bulkToggleUnread = useCallback(() => {
    const unread = !bulkAllUnread;
    for (const c of bulkChats) {
      if (!unread && (c.unreadCount || 0) > 0) {
        // Mark read clears the server's count too, the same way opening the chat does.
        ws.emitAuthed(DMSocketEvent.markAsRead, { dmId: c._id });
        dmActions.markAllRead(c._id, myUserId);
      }
      if (unread || chatPrefs.get(c._id)?.markedUnread) void updateChatPref(c._id, { unread });
    }
    for (const c of bulkRooms) void updateChatPref(roomChatId(c.id), { unread });
    setBulkIds(null);
  }, [bulkAllUnread, bulkChats, bulkRooms, chatPrefs, updateChatPref, ws, myUserId]);

  const bulkDelete = useCallback(() => {
    if (!isDmAccount(myAddress)) return;
    const owner = dmGeneration();
    const ids = bulkChats.map((c) => c._id);
    if (!ids.length) return;
    for (const id of ids) {
      scheduleDelete(id, async () => {
        if (dmGeneration() !== owner) return;
        try {
          await deleteConversation(id, myAddress);
          if (dmGeneration() === owner) dmActions.removeConversation(id);
        } catch (e) {
          if (dmGeneration() === owner) toastError(e, t("dm.failedToDeleteConversation"));
        }
      });
    }
    const toastId = toastSuccess(
      ids.length === 1
        ? t("toasts.conversation_deleted")
        : t("chatBulk.deleted", { defaultValue: "{{count}} chats deleted", count: ids.length }),
      {
        duration: UNDO_WINDOW_MS,
        actionLabel: t("common.undo"),
        onActionPress: () => {
          if (dmGeneration() === owner) ids.forEach((id) => undoDelete(id));
          toast.dismiss(toastId);
        },
      },
    );
    setBulkIds(null);
  }, [bulkChats, myAddress, t]);

  const bulkReply = useCallback(async (text: string): Promise<number> => {
    if (!myAddress || !myUserId) return 0;
    const u = user as any;
    const { ok, total } = await sendToMany(
      bulkChats.map((c) => c._id),
      bulkRooms.map((c) => c.id),
      {
        userId: myUserId,
        address: myAddress,
        username: u?.username,
        displayName: u?.displayName,
        avatarUrl: u?.avatarImageUrl || u?.avatarUrl,
        badgeBalance: u?.badgeBalance,
      },
      text,
    );
    if (ok === total && ok > 0) {
      toastSuccess(t("chatBulk.sent", { defaultValue: "Sent to {{count}} chats", count: ok }));
      setBulkIds(null);
    } else if (ok > 0) {
      toastError(t("chatBulk.partSent", { defaultValue: "Sent to {{ok}} of {{total}} chats", ok, total }));
      setBulkIds(null);
    } else {
      toastError(t("chatBulk.notSent", { defaultValue: "Could not send. Try again." }));
    }
    return ok;
  }, [bulkChats, bulkRooms, myAddress, myUserId, user, t]);

  const handleSwipeBlock = useCallback(
    (_conv: DmConversation, user: DmUser | undefined) => blockConvUser(user),
    [blockConvUser],
  );

  const handleSwipeDelete = useCallback(
    (conv: DmConversation) => deleteConv(conv),
    [deleteConv],
  );

  const handleCtxToggleFreeAccess = useCallback(async (ctxUser?: DmUser) => {
    const addr = (ctxUser?.address || "").toLowerCase();
    if (!addr) return;
    const currentlyFree = !!(myDmStatus?.freeAccessUsers?.some(
      (a: string) => a.toLowerCase() === addr,
    ));
    try {
      if (currentlyFree) {
        await removeFreeAccess(addr);
        setMyDmStatus((prev) =>
          prev ? { ...prev, freeAccessUsers: (prev.freeAccessUsers || []).filter((a) => a.toLowerCase() !== addr) } : prev,
        );
        toastSuccess(t("dm.removedFreeAccess", { name: ctxUser?.displayName || ctxUser?.username || t("dm.userFallback") }));
      } else {
        await addFreeAccess(addr);
        setMyDmStatus((prev) =>
          prev ? { ...prev, freeAccessUsers: [...(prev.freeAccessUsers || []), addr] } : prev,
        );
        toastSuccess(t("dm.grantedFreeAccess", { name: ctxUser?.displayName || ctxUser?.username || t("dm.userFallback") }));
      }
    } catch (e) {
      toastError(e, t("dm.failedToUpdateFreeAccess"));
    }
  }, [myDmStatus, t]);

  const handleOpenConversation = useCallback(
    (conv: DmConversation, otherUser: DmUser | undefined) => {
      if (pickingRef.current) { toggleBulk(conv._id); return; }
      if (myAddress && otherUser?.address?.toLowerCase() === myAddress) {
        setSavedOpen(true);
        return;
      }
      perfMark("chat:open");
      if (chatPrefs.get(conv._id)?.markedUnread) void updateChatPref(conv._id, { unread: false });
      const title =
        otherUser?.displayName ||
        otherUser?.username ||
        truncateAddress(otherUser?.address || "");
      navigation.navigate(ScreenNames.Chat as any, {
        conversationId: conv._id,
        title,
      });
    },
    [navigation, chatPrefs, updateChatPref, toggleBulk, myAddress],
  );

  const startDMWith = useCallback(
    (u: User, autoSendText?: string) => {
      const addr = (
        (u as any).walletAddress || (u as any).address || ""
      ).toLowerCase();
      const selfAddr = myAddress;
      if (addr && addr === selfAddr) {
        setSavedDraft({ owner: myAddress, text: autoSendText });
        setSavedOpen(true);
        return;
      }
      const title =
        personName(u as any);
      // Check existing conversation
      const existing = conversations.find((c: DmConversation) =>
        c.participants?.some(
          (p) =>
            (p.participant?.address || "").toLowerCase() === addr,
        ),
      );
      if (existing) {
        navigation.navigate(ScreenNames.Chat as any, {
          conversationId: existing._id,
          title,
          focusComposer: true,
          ...(autoSendText ? { autoSendText } : {}),
        });
      } else {
        navigation.navigate(ScreenNames.Chat as any, {
          targetAddress: addr,
          title,
          targetUser: u,
          focusComposer: true,
          ...(autoSendText ? { autoSendText } : {}),
        });
      }
    },
    [navigation, conversations, myAddress],
  );


  const handleOpenLiveChat = useCallback(() => {
    seeReactions(PUBLIC_CHAT_PREF_ID);
    if (isSignedIn && myAddress) preloadPublicLiveChatHistory(myAddress);
    navigation.navigate(ScreenNames.LiveChat as any);
  }, [isSignedIn, myAddress, navigation, seeReactions]);


  const renderItem = useCallback(
    ({ item }: { item: DmConversation }) => (
      <ConversationItem
        conversation={item}
        myUserId={myUserId}
        myAddress={myAddress}
        onPress={handleOpenConversation}
        onLongPress={handleConvLongPress}
        onAvatarPress={handleAvatarPress}
        onDelete={handleSwipeDelete}
        onBlock={handleSwipeBlock}
        animateIn={!!firstIdsRef.current && !firstIdsRef.current.has(item._id)}
        selecting={picking}
        checked={!!bulkIds?.has(item._id)}
        markedUnread={!!chatPrefs.get(item._id)?.markedUnread}
        pinned={pinnedAt(chatPrefs.get(item._id)) > 0}
        markedUnreadCount={chatPrefs.get(item._id)?.markedUnreadCount ?? 0}
        reactions={chatPrefs.get(item._id)?.reactions}
      />
    ),
    [
      openNotes,
      picking,
      bulkIds,
      chatPrefs,
      myUserId,
      myAddress,
      handleOpenConversation,
      handleConvLongPress,
      handleAvatarPress,
      handleSwipeDelete,
      handleSwipeBlock,
    ],
  );

  const keyExtractor = useCallback(
    (item: ChatListRow) => item.id,
    [],
  );

  // Unread chats per tab, for the counts on the tab row.
  const inbox = useMemo(
    () => conversations.filter((c) => !c.isRequest && !pendingDeletes.has(c._id)),
    [conversations, pendingDeletes],
  );
  const inboxActive = useMemo(() => inbox.filter(c => !archivedDm(c)), [inbox, archivedDm]);
  const tabUnread = useMemo(() => {
    const sum = (list: DmConversation[]) => list.reduce((n, c) => n + (c.unreadCount || 0), 0);
    const out: Record<string, number> = {
      all: sum(inboxActive) + (groupsShown ? publicUnread + roomsUnread : 0),
      unread: sum(inboxActive) + (groupsShown ? publicUnread + roomsUnread : 0),
      direct: sum(inboxActive),
      communities: roomsUnread,
      requests: requestUnread,
    };
    for (const tab of chatTabs.tabs) {
      if (tab.builtin) continue;
      out[tab.id] = sum(inboxActive.filter((c) => tab.chats.includes(c._id))) + (tab.chats.includes(PUBLIC_CHAT_TAB_ID) ? publicUnread : 0);
    }
    return out;
  }, [inboxActive, publicUnread, requestUnread, chatTabs.tabs, roomsUnread, groupsShown]);
  // An empty Requests tab stays out of the row.
  const tabRowTabs = requestChats.length
    ? chatTabs.tabs
    : chatTabs.tabs.map((x) => (x.id === "requests" && activeTab !== "requests" ? { ...x, hidden: true } : x));
  const archiveTab = {
    id: "archived", name: t("settings.archivedChats", { defaultValue: "Archived chats" }), emoji: "", chats: [],
    builtin: true, hidden: !showingArchive && !inbox.some(archivedDm) && !groupChats.some(archivedRoom),
  };
  // Saved messages sits in the tabs row after your own tabs; it opens a sheet, not a filter.
  const savedTab = { id: "saved", name: t("dm.savedMessages", { defaultValue: "Saved messages" }), emoji: "", chats: [], builtin: true, hidden: false };
  const tabCandidates = useMemo<TabCandidate[]>(() => [
    { id: PUBLIC_CHAT_TAB_ID, name: t("publicChat.title"), source: require("../assets/web-icons/dehub-island-logo.png"), kind: t("chatTabs.kindPublic", { defaultValue: "Public" }) },
    ...chatsFromMemberships(memberships, (id) => !!chatPrefs.get(roomChatId(id))?.listedAt).map((c) => ({
      id: roomChatId(c.id),
      name: c.name,
      avatar: (c as any).avatar_url || undefined,
      kind: (c as any).kind === "channel" ? t("chatTabs.kindChannel", { defaultValue: "Channel" })
        : (c as any).kind === "group" ? t("chatTabs.kindGroup", { defaultValue: "Group" })
        : t("chatTabs.kindCommunity", { defaultValue: "Community" }),
    })),
    ...inbox.map((c) => {
      const other = getOtherParticipant(c, myUserId, myAddress);
      const avatar = getAvatarUrl(other?.avatarImageUrl);
      return {
        id: c._id,
        name: personName(other, t("settings.unknown")),
        avatar: avatar && avatar !== "default-avatar" ? avatar : undefined,
        kind: t("chatTabs.kindDirect", { defaultValue: "Direct" }),
        round: true,
      };
    }),
  ], [t, memberships, chatPrefs, inbox, myUserId, myAddress]);
  const tabBeingEdited = tabEditor?.id ? chatTabs.tabs.find((x) => x.id === tabEditor.id) : undefined;
  const tabEditorInitial = useMemo(() => (tabEditor
    ? tabBeingEdited
      ? { id: tabBeingEdited.id, name: tabBeingEdited.name, emoji: tabBeingEdited.emoji, chats: tabBeingEdited.chats }
      : { name: "", emoji: "", chats: tabEditor.preset ?? [] }
    : null), [tabEditor, tabBeingEdited]);
  const askDeleteTab = useCallback((id: string) => {
    const tab = chatTabs.tabs.find((x) => x.id === id);
    if (!tab) return;
    confirmDeleteTab(t, tab, () => {
      void chatTabs.remove(id);
      if (activeTabRaw === id) setActiveTab("all");
      toastSuccess(t("chatTabs.deleted", { defaultValue: "Deleted {{name}}", name: tab.name }));
    });
  }, [chatTabs, t, activeTabRaw]);
  const moveCustomTab = (id: string, by: -1 | 1) => {
    const ids = chatTabs.tabs.map((x) => x.id);
    const customIds = chatTabs.tabs.filter((x) => !x.builtin).map((x) => x.id);
    const other = customIds[customIds.indexOf(id) + by];
    if (!other) return;
    const a = ids.indexOf(id), b = ids.indexOf(other);
    [ids[a], ids[b]] = [ids[b], ids[a]];
    void chatTabs.reorder(ids);
  };
  const heldTab = tabActions?.kind === "tab" ? chatTabs.tabs.find((x) => x.id === tabActions.id) : undefined;
  const customTabs = chatTabs.tabs.filter((x) => !x.builtin);
  const tabActionsTitle = heldTab
    ? (heldTab.emoji ? `${heldTab.emoji} ${heldTab.name}` : heldTab.name)
    : t("chatTabs.addToTab", { defaultValue: "Add to tab" });
  const tabActionRows = !tabActions ? [] : heldTab ? (heldTab.builtin ? [
    ...(heldTab.id !== "all" ? [{ key: "hide", icon: "EyeOff", label: t("chatTabs.hide", { defaultValue: "Hide tab" }), onPress: () => { void chatTabs.setHidden(heldTab.id, true); if (activeTabRaw === heldTab.id) setActiveTab("all"); } }] : []),
    { key: "manage", icon: "SlidersHorizontal", label: t("chatTabs.edit", { defaultValue: "Edit tabs" }), onPress: () => setTabManager(true) },
  ] : [
    { key: "edit", icon: "Pencil", label: t("chatTabs.renameEdit", { defaultValue: "Rename and edit" }), onPress: () => setTabEditor({ id: heldTab.id }) },
    { key: "add", icon: "Plus", label: t("chatTabs.addChats", { defaultValue: "Add chats" }), onPress: () => setTabEditor({ id: heldTab.id }) },
    { key: "left", icon: "ChevronLeft", label: t("chatTabs.moveLeft", { defaultValue: "Move left" }), disabled: customTabs[0]?.id === heldTab.id, onPress: () => moveCustomTab(heldTab.id, -1) },
    { key: "right", icon: "ChevronRight", label: t("chatTabs.moveRight", { defaultValue: "Move right" }), disabled: customTabs[customTabs.length - 1]?.id === heldTab.id, onPress: () => moveCustomTab(heldTab.id, 1) },
    { key: "delete", icon: "Trash2", destructive: true, label: t("chatTabs.delete", { defaultValue: "Delete tab" }), onPress: () => askDeleteTab(heldTab.id) },
  ]) : [
    ...customTabs.map((tab) => ({
      key: tab.id,
      emoji: tab.emoji || "•",
      label: tab.name,
      checked: tab.chats.includes(tabActions.id),
      onPress: () => {
        const had = tab.chats.includes(tabActions.id);
        void chatTabs.toggleChat(tab.id, tabActions.id);
        toastSuccess(had
          ? t("chatTabs.removedFrom", { defaultValue: "Removed from {{name}}", name: tab.name })
          : t("chatTabs.addedTo", { defaultValue: "Added to {{name}}", name: tab.name }));
      },
    })),
    { key: "new", icon: "Plus", label: t("chatTabs.newWith", { defaultValue: "New tab…" }), onPress: () => setTabEditor({ preset: [tabActions.id] }) },
  ];

  // Cards sit 10px apart; the plain list has no gap, a line under each chat (Settings → Appearance).
  const chatSpacing = useChatListSpacing();
  const SEPARATOR = useMemo(() => ({ height: chatSpacing.gap }), [chatSpacing.gap]);

  // Public Chat's own row in the list.
  const publicRow = useMemo(
    () => (
      <ChatCard unread={publicUnread > 0 || !!publicReactions}>
      <TouchableOpacity
        onPress={handleOpenLiveChat}
        activeOpacity={0.7}
        className="flex-row items-center px-4 py-2.5 gap-3"
        style={{ minHeight: CHAT_ROW_MIN_HEIGHT }}
      >
        {/* Logo styled like the chat avatars. The mark must be a see-through
            PNG: Android fades each child on its own while the row is pressed,
            so an opaque black backdrop showed as a dark square on the tile. */}
        <View
          style={{ width: CHAT_ROW_PHOTO, height: CHAT_ROW_PHOTO, borderRadius: CHAT_ROW_RADIUS }}
          className="dark-surface bg-black items-center justify-center overflow-hidden"
        >
          <Image
            source={require("../assets/web-icons/dehub-island-logo.png")}
            style={{ width: 34, height: 34 }}
            contentFit="contain"
          />
        </View>

        {/* Name + preview (matches ConversationItem layout) */}
        <View className="flex-1 justify-center">
          <View className="flex-row items-center gap-1.5">
            <Text className="text-theme-neutrals-100 text-[16px] font-semibold flex-shrink" numberOfLines={1}>
              {t("publicChat.title")}
            </Text>
            {publicLastLine && (
              <Text testID="room-last-at" className="text-[13px] text-theme-neutrals-500" style={{ marginLeft: "auto", fontVariant: ["tabular-nums"] }}>
                {formatShortAgo(publicLastLine.created_at)}
              </Text>
            )}
            <ReactionAlertBadge reactions={publicReactions} rowKey="public" />
            {/* Same white number as a private chat. */}
            <UnreadCountChip count={publicUnread} />
          </View>
          <View className="flex-row items-center gap-1 mt-0.5">
            {publicReactions ? (
              <Text testID="reaction-alert-line" className="text-white text-[14px] font-bold flex-1" numberOfLines={1}>
                {reactionAlertLine(t as any, publicReactions, { named: true })}
              </Text>
            ) : publicLastLine && roomPreviewLine(publicLastLine, myAddress, t as any) ? (
            <Text testID="room-preview" className={`text-[14px] flex-1 ${publicUnread > 0 ? "text-white font-bold" : "text-theme-neutrals-400 font-normal"}`} style={{ lineHeight: 19 }} numberOfLines={2}>
              {roomPreviewLine(publicLastLine, myAddress, t as any)}
            </Text>
            ) : (
            <Text className="text-theme-neutrals-400 text-[14px] flex-1" numberOfLines={1}>
              {t("publicChat.subtitle")}
            </Text>
            )}
          </View>
        </View>
      </TouchableOpacity>
      </ChatCard>
    ),
    [handleOpenLiveChat, publicUnread, publicReactions, publicLastLine, myAddress, t],
  );

  // One list: pinned chats first, then newest message first. Private chats,
  // groups and Public Chat all share it (libs/chat-list-order). The first load
  // waits for the private chats, so rows never shuffle into place.
  const publicShown = !inRequests && publicInTab && (tabFilter === "all" || (tabFilter === "unread" && (publicUnread > 0 || !!publicReactions)));
  const firstLoad = !!contactsLoading && !hasConversations && !contactsError && !query.trim();
  const rows = useMemo<ChatListRow[]>(() => (firstLoad ? [] : sortChats<ChatListRow>([
    ...(publicShown ? [{ kind: "public" as const, id: PUBLIC_CHAT_PREF_ID, pinnedAt: 0, lastAt: publicChatAt(publicLastLine?.created_at) }] : []),
    ...(inRequests ? [] : shownGroups).map((c) => ({
      kind: "room" as const, id: roomChatId(c.id), room: c,
      pinnedAt: pinnedAt(chatPrefs.get(roomChatId(c.id))),
      lastAt: chatTime(roomSummaries[c.id]?.last?.created_at) || chatTimes.get(myAddress, c.id) || chatTime(c.joined_at, c.created_at),
    })),
    ...shown.map((c) => ({
      kind: "dm" as const, id: c._id, conv: c,
      pinnedAt: pinnedAt(chatPrefs.get(c._id)),
      lastAt: chatTime(c.messages?.[0]?.createdAt, c.lastMessageAt, c.updatedAt),
    })),
  ])), [firstLoad, publicShown, publicLastLine, inRequests, shownGroups, shown, chatPrefs, roomSummaries, myAddress]);

  const renderRow = useCallback(({ item }: { item: ChatListRow }) => {
    if (item.kind === "public") return publicRow;
    if (item.kind === "dm") return renderItem({ item: item.conv });
    const c = item.room;
    return (
      <GroupChatRow
        community={c}
        onPress={() => (picking ? toggleBulk(roomChatId(c.id)) : openGroupChat(c))}
        onLongPress={() => (picking ? toggleBulk(roomChatId(c.id)) : setBulkIds(new Set([roomChatId(c.id)])))}
        selecting={picking}
        checked={!!bulkIds?.has(roomChatId(c.id))}
        markedUnread={!!chatPrefs.get(roomChatId(c.id))?.markedUnread}
        markedUnreadCount={chatPrefs.get(roomChatId(c.id))?.markedUnreadCount ?? 0}
        pinned={pinnedAt(chatPrefs.get(roomChatId(c.id))) > 0}
        reactions={chatPrefs.get(roomChatId(c.id))?.reactions}
        summary={roomSummaries[c.id]}
        me={myAddress}
      />
    );
  }, [publicRow, renderItem, picking, toggleBulk, openGroupChat, bulkIds, chatPrefs, roomSummaries, myAddress]);

  const listHeader = useMemo(
    () => (
      <>
      <View style={SEPARATOR} />
      {inRequests ? (
        <>
          <Text className="text-theme-neutrals-400 text-[13px] px-4" style={{ lineHeight: 18 }}>
            {t("dmRequests.hint", { defaultValue: "Messages from people you don't follow. Accept one, reply or follow them and the chat moves to your inbox." })}
          </Text>
          <View style={SEPARATOR} />
        </>
      ) : (
      <>
      {/* Statuses from people you follow, Instagram style, above the chat cards. */}
      {!!myAddress && !showingArchive && !query.trim() && (
        <StatusRow me={statusMe} onOpen={openNotes} bottomSpacing={SEPARATOR.height} />
      )}
      {!showingArchive && requestChats.length > 0 && !query.trim() && tabFilter === "all" && !customTab && activeTab !== "direct" && (!tabsOn || !requestsTabShown) && (
        <>
          <ChatCard unread={requestUnread > 0}>
          <TouchableOpacity
            onPress={() => setShowRequests(true)}
            activeOpacity={0.7}
            accessibilityRole="button"
            testID="requests-open"
            className="flex-row items-center px-4 py-2.5 gap-3"
            style={{ minHeight: CHAT_ROW_MIN_HEIGHT }}
          >
            <View
              style={{ width: CHAT_ROW_PHOTO, height: CHAT_ROW_PHOTO, borderRadius: CHAT_ROW_RADIUS, backgroundColor: "rgba(127,127,127,0.16)" }}
              className="items-center justify-center"
            >
              <Icon name="Mail" size={22} color="#A1A1AA" />
            </View>
            <View className="flex-1 justify-center">
              <Text className="text-theme-neutrals-100 text-[16px] font-semibold" numberOfLines={1}>
                {t("dmRequests.title", { defaultValue: "Requests" })}
              </Text>
              <Text className="text-theme-neutrals-400 text-[14px] mt-0.5" numberOfLines={1}>
                {t("dmRequests.rowHint", { defaultValue: "{{n}} from people you don't follow", n: requestChats.length })}
              </Text>
            </View>
            {requestUnread > 0 && <UnreadCountChip count={requestUnread} />}
          </TouchableOpacity>
          </ChatCard>
          <View style={SEPARATOR} />
        </>
      )}
      </>
      )}
      </>
    ),
    [myAddress, t, inRequests, requestChats.length, requestUnread, query, tabsOn, activeTab, tabFilter, customTab, showingArchive, requestsTabShown, SEPARATOR, openNotes, statusMe],
  );

  const itemSeparator = useCallback(() => <View style={SEPARATOR} />, [SEPARATOR]);

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={Platform.OS === "ios" ? keyboardOffset : 0}
      style={{ flex: 1 }}
    >
      <View className="flex-1 bg-theme-neutrals-900">
        {/* The clean list (2026-11-24): a big title with the menu and new chat
            next to it, the search field always there under it, then the tabs
            on their own row with the underline. */}
        <View testID="dm-top-row" style={theme === "winter" && skin
          ? [skin.card, { paddingVertical: 6, marginHorizontal: chatSpacing.inset, marginTop: 4 }]
          : { paddingTop: 4 }}>
          <View testID="dm-title-row" style={{ flexDirection: "row", alignItems: "center", height: 48, paddingLeft: theme === "scroller" ? 96 : 16, paddingRight: theme === "scroller" ? 6 : 12, gap: 6 }}>
            {/* Scroller: the title in the middle and bare icons, like its other pages. */}
            {titleIconUrl && theme !== "scroller" ? (
              <Image source={{ uri: titleIconUrl }} style={{ width: 32, height: 32, marginRight: 4, flexShrink: 0 }} contentFit="contain" cachePolicy="disk" accessible={false} />
            ) : null}
            <Text className="flex-1 text-theme-neutrals-100" style={theme === "scroller" ? { fontSize: 17, fontWeight: "700", letterSpacing: -0.2, textAlign: "center" } : { fontSize: 30, fontWeight: "800", letterSpacing: -0.6 }} numberOfLines={1}>
              {t("messages.title")}
            </Text>
            <View testID="dm-top-tools" style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 4, paddingHorizontal: 3 }}>
              <TouchableOpacity testID="dm-tool-menu" onPress={openMenu} style={[TOOL, isLight && LIGHT_TOOL, theme === "scroller" && BARE_TOOL, picking && { backgroundColor: isLight ? "rgba(0,0,0,0.16)" : "rgba(255,255,255,0.16)" }]} hitSlop={TOOL_HIT}
                accessibilityRole="button" accessibilityLabel={t("chatTabs.menu")}>
                <Icon name="SlidersHorizontal" size={18} color={toolInk} />
              </TouchableOpacity>
              <TouchableOpacity testID="dm-tool-new" onPress={openNewDM} style={[TOOL, isLight && LIGHT_TOOL, theme === "scroller" && BARE_TOOL]} hitSlop={TOOL_HIT}
                accessibilityRole="button" accessibilityLabel={t("dm.newDm")}>
                <Icon name="Plus" size={18} color={toolInk} />
              </TouchableOpacity>
            </View>
          </View>
          <View testID="dm-search-row" className="flex-row items-center" style={[{ height: 40, borderRadius: 12, marginHorizontal: 16, marginTop: 6 }, searchField.surface]}>
            <View className="pl-3 pr-2"><Icon name="Search" size={16} color="#71717A" /></View>
            <DeferredTextInput ref={searchInputRef} value={query} onChangeText={setQuery}
              accessibilityLabel={t("messages.searchConversations")} placeholder={t("messages.searchConversations")} placeholderTextColor="#71717A"
              className="flex-1 text-white text-[16px]" returnKeyType="search" style={[FIELD_TEXT, SEARCH_INPUT_CLEAR]} onFocus={searchField.onFocus} onBlur={searchField.onBlur} />
            {!!query && (
              <TouchableOpacity testID="dm-search-close" onPress={clearSearch} style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }} hitSlop={4}
                accessibilityRole="button" accessibilityLabel={t("common.clear")}>
                <Icon name="X" size={16} color="#A1A1AA" />
              </TouchableOpacity>
            )}
          </View>
          {tabsOn ? (
            <View testID="dm-tabs-row" style={{ flexDirection: "row", marginTop: 8, paddingBottom: 2 }}>
              <ChatTabBar
                bare
                after={{ id: "saved", node: <ChatGroupsSwitch on={groupsShown} onChange={(next) => {
                  setAppPref("messagesGroups", next);
                  toastSuccess(next
                    ? t("chatTabs.groupsShown", { defaultValue: "Group chats shown" })
                    : t("chatTabs.groupsHidden", { defaultValue: "Group chats hidden. The Groups tab still has them" }));
                }} /> }}
                tabs={[...tabRowTabs, savedTab, archiveTab]}
                active={activeTab}
                unread={tabUnread}
                onSelect={(id) => { if (id === "saved") { setSavedOpen(true); return; } setShowRequests(false); setActiveTab(id); }}
                onNew={() => setTabEditor({})}
                onManage={() => setTabManager(true)}
                onHold={(tab) => { if (tab.id !== "archived" && tab.id !== "saved") setTabActions({ kind: "tab", id: tab.id }); }}
              />
            </View>
          ) : <View style={{ height: 8 }} />}
        </View>

        {/* A pull at the top of the list lowers it and refreshes (PullRefreshArea):
            the hidden native spinner showed nothing and needed a very long pull. */}
        {/* New reactions fly onto a row's badge over the list (ReactionAlertBadge). */}
        <ReactionArrivalScope style={{ flex: 1 }}>
        <PullRefreshArea refreshing={!!contactsLoading} onRefresh={refreshContacts}>
        <FlatList
          data={rows}
          keyExtractor={keyExtractor}
          renderItem={renderRow}
          keyboardShouldPersistTaps="handled"
          {...inboxMotion}
          contentContainerStyle={{ paddingHorizontal: chatSpacing.inset, paddingTop: 6, paddingBottom: picking ? 150 : 80 }}
          extraData={bulkIds}
          className="flex-1"
          ListHeaderComponent={listHeader}
          renderScrollComponent={renderPullScroll}
          // Under the rows, so a new account with only Public Chat still gets Start a chat.
          ListFooterComponent={
            shown.length > 0 ? null : firstLoad ? <ChatListSkeleton /> : showingArchive && shownGroups.length ? null : query.trim().length >= 2 && groupChats.length === 0 ? (
              <ChatSearchDiscover
                query={query}
                myAddress={myAddress}
                knownAddresses={knownAddresses}
                onMessageUser={(u) => startDMWith(u)}
                onNewChat={openNewDM}
                onNewGroup={() => setNewChatKind("group")}
              />
            ) : tabFilter === "groups" ? null : customTab ? (
              !publicInTab && !shownGroups.length ? (
                <View className="items-center mt-12 px-8" testID="chat-tab-empty">
                  <Text style={{ fontSize: 26, marginBottom: 10 }}>{customTab.emoji || "🗂️"}</Text>
                  <Text className="text-theme-neutrals-100 text-base font-semibold">
                    {t("chatTabs.emptyTitle", { defaultValue: "{{name}} is empty", name: customTab.name })}
                  </Text>
                  <Text className="text-theme-neutrals-400 text-sm mt-1 text-center">
                    {t("chatTabs.emptyBody", { defaultValue: "Add chats here and they stay in All too." })}
                  </Text>
                  <TouchableOpacity onPress={() => setTabEditor({ id: customTab.id })} accessibilityRole="button" className="mt-4 px-5 py-2.5 rounded-xl bg-white">
                    <Text className="text-black text-sm font-bold">{t("chatTabs.addChats", { defaultValue: "Add chats" })}</Text>
                  </TouchableOpacity>
                </View>
              ) : null
            ) : hasConversations ? (rows.length ? null : (
              <View className="items-center mt-10">
                <Text className="text-theme-neutrals-400">{t("dm.noConversationsFound")}</Text>
              </View>
            )) : contactsError ? (
              <LoadErrorState message={t("messages.failedToLoad")} onRetry={refreshContacts} />
            ) : contactsLoading ? (
              <ChatListSkeleton />
            ) : (
              <View className="items-center mt-16 px-8">
                <View className="w-16 h-16 items-center justify-center mb-4">
                  <Image source={{ uri: themeIconUrl(theme, 'messages') }} style={{ width: 64, height: 64 }} contentFit="contain" cachePolicy="disk" />
                </View>
                <Text className="text-theme-neutrals-400 text-base font-medium mb-1">
                  {t("dm.noConversationsYet")}
                </Text>
                <TouchableOpacity onPress={openNewDM} accessibilityRole="button" className="mt-3 px-5 py-2 rounded-xl bg-theme-neutrals-800">
                  <Text className="text-theme-neutrals-100 text-sm font-medium">{t("dm.newDm")}</Text>
                </TouchableOpacity>
              </View>
            )
          }
          ItemSeparatorComponent={itemSeparator}
          showsVerticalScrollIndicator={false}
        />
        </PullRefreshArea>
        </ReactionArrivalScope>

        <DMSettingsMenu
          visible={menuVisible}
          onClose={closeMenu}
          offsetTop={52}
          onNewTab={myAddress ? () => { closeMenu(); setTabEditor({}); } : undefined}
          onEditTabs={myAddress ? () => { closeMenu(); setTabManager(true); } : undefined}
          onSelect={myAddress ? () => { closeMenu(); setBulkIds((prev) => (prev ? null : new Set())); } : undefined}
          onRefresh={() => { closeMenu(); void refreshContacts(); }}
          onOpenDmSettings={openDmSettings}
          dnd={dnd}
          onToggleDnd={myAddress ? toggleDnd : undefined}
          dndDisabled={dndDisabled}
          picking={picking}
          refreshing={!!contactsLoading}
          onTextSize={() => { closeMenu(); setSizeVisible(true); }}
          onBubbleColor={myAddress ? () => { closeMenu(); setBubbleVisible(true); } : undefined}
        />
        {sizeVisible && <ChatTextSizePicker visible onClose={() => setSizeVisible(false)} />}
        {bubbleVisible && <ChatBubbleColorSheet chatId={ALL_CHATS_BUBBLE} visible onClose={() => setBubbleVisible(false)} />}


        <CreateCommunitySheet
          kind={newChatKind ?? "group"}
          visible={!!newChatKind}
          walletAddress={myAddress}
          onClose={() => setNewChatKind(null)}
          onCreated={(c) => openGroupChat(c, true)}
        />

        <DeleteMessageSheet request={chatDeleteRequest} onClose={() => setChatDeleteRequest(null)} />

        <NewDMModal
          open={newDmVisible}
          onOpenChange={setNewDmVisible}
          onSaved={() => setSavedOpen(true)}
          onSelect={(u) => startDMWith(u)}
          onNote={() => openNotes(null, true)}
          onGroup={() => setNewChatKind("group")}
          onChannel={() => setNewChatKind("channel")}
        />

        <NotesSheet
          visible={notesVisible}
          initialView={notesView}
          startWriting={startWritingStatus}
          onClose={() => setNotesVisible(false)}
          onMessage={(a, reply) => startDMWith({ ...a, walletAddress: a.address } as unknown as User, reply)}
        />

        <DMSettingsModal
          open={dmSettingsVisible}
          onOpenChange={setDmSettingsVisible}
        />

        {!!myAddress && (
          <SavedMessages key={myAddress} address={myAddress} chats={tabCandidates} open={savedOpen}
            initialText={savedDraft && savedDraft.owner === myAddress ? savedDraft.text : undefined}
            onClose={() => { setSavedOpen(false); setSavedDraft(null); }} onMessage={(id, messageId) => {
            setPendingChatLink({ kind: "dm", conversationId: id }, messageId);
            navigation.navigate(ScreenNames.Chat as any, { conversationId: id, title: tabCandidates.find(chat => chat.id === id)?.name });
          }} />
        )}

        <ChatTabEditor
          visible={!!tabEditor}
          initial={tabEditorInitial}
          candidates={tabCandidates}
          onClose={() => setTabEditor(null)}
          onDelete={tabBeingEdited ? () => { const tab = tabBeingEdited; setTabEditor(null); setTimeout(() => askDeleteTab(tab.id), 300); } : undefined}
          onSave={(tab) => {
            if (tabBeingEdited) void chatTabs.update(tabBeingEdited.id, tab);
            else {
              if (!chatTabs.canAdd) { toastError(t("chatTabs.tooMany", { defaultValue: "You can have up to 10 tabs" })); return; }
              setActiveTab(chatTabs.create(tab));
            }
            setTabEditor(null);
          }}
        />
        <ChatTabsManager
          visible={tabManager && !tabEditor}
          tabs={chatTabs.tabs}
          canAdd={chatTabs.canAdd}
          onReorder={(ids) => void chatTabs.reorder(ids)}
          onHide={(id, hidden) => { void chatTabs.setHidden(id, hidden); if (hidden && activeTabRaw === id) setActiveTab("all"); }}
          onEdit={(id) => setTabEditor({ id })}
          onDelete={askDeleteTab}
          onNew={() => setTabEditor({})}
          onClose={() => setTabManager(false)}
        />
        <ChatTabActions
          visible={!!tabActions}
          title={tabActionsTitle}
          rows={tabActionRows}
          onClose={() => setTabActions(null)}
        />

        <MessageMenuHost menu={inboxMenu} key={`${myAddress}:${activeTabRaw}:${showRequests}`}>
          {(held, close) => {
            if (!held) return null;
            const { conv, user, layout } = held;
            const archived = archivedDm(conv);
            const muted = isPrefMuted(chatPrefs.get(conv._id));
            const pinned = pinnedAt(chatPrefs.get(conv._id)) > 0;
            return (
              <ConversationContextMenu
                visible conversation={conv} otherUser={user} layout={layout} onClose={close}
                onOpenChat={() => handleCtxOpenChat(conv, user)}
                onBlock={() => blockConvUser(user)}
                onDelete={() => deleteConv(conv, Platform.OS !== "android")}
                onSelectMany={() => setBulkIds(new Set([conv._id]))}
                onAddToTab={conv.isRequest ? undefined : () => setTabActions({ kind: "chat", id: conv._id })}
                archived={archived}
                onToggleArchive={conv.isRequest ? undefined : () => void updateChatPref(conv._id, { archived: !archived })}
                pinned={pinned}
                onTogglePin={conv.isRequest || archived ? undefined : () => void updateChatPref(conv._id, { pinned: !pinned })}
                muted={muted}
                onToggleMute={conv.isRequest ? undefined : () => void updateChatPref(conv._id, { mutedUntil: muted ? null : "forever" })}
                onToggleFreeAccess={() => void handleCtxToggleFreeAccess(user)}
                peerHasFreeAccess={!!myDmStatus?.freeAccessUsers?.some(
                  (a: string) => a.toLowerCase() === (user?.address || "").toLowerCase(),
                )}
                isCreator={!!(myDmStatus?.perMessageFee && myDmStatus.perMessageFee > 0)}
              />
            );
          }}
        </MessageMenuHost>
      </View>
      {picking && (
        <BulkChatBar
          count={bulkCount}
          deletableCount={bulkChats.length}
          allUnread={bulkAllUnread}
          onToggleUnread={bulkToggleUnread}
          allArchived={bulkAllArchived}
          onToggleArchive={bulkChats.some(c => c.isRequest) || inRequests ? undefined : bulkToggleArchive}
          allPinned={bulkAllPinned}
          onTogglePin={bulkChats.some(c => c.isRequest) || inRequests || showingArchive ? undefined : bulkTogglePin}
          onDelete={bulkDelete}
          onReply={bulkReply}
          onCancel={endPicking}
        />
      )}
      <DeHubRefreshMark refreshing={!!contactsLoading} />
    </KeyboardAvoidingView>
  );
};

const DirectMessagesScreen: React.FC = () => (
  <SignInGate>
    <DirectMessagesInner />
  </SignInGate>
);

export default DirectMessagesScreen;
