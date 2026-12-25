import Icon from "../ui/Icon";
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import { useSearchFieldMaterial, SEARCH_INPUT_CLEAR } from '../../hooks/useSearchFieldMaterial';
import BadgeArtwork from "../common/BadgeArtwork";
import { PremiumMark } from "../Premium/PremiumMark";
import { getBadgeHoverOpticalStyle } from "../../libs/misc";
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  TextInput,
  ActivityIndicator,
} from "react-native";
import SmartImage from "../common/SmartImage";
import { useNavigation } from "@react-navigation/native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { usersSearch } from "../../services/user.service";
import { useDebounceCallback } from "../../hooks/useDebounceCallback";
import Avatar from "../common/Avatar";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import { getAvatarUrl, toastError, toastSuccess } from "../../libs";
import { useWebSocketApi } from "../../context/WebSocketContext";
import { getDmUserStatus, roomChatId } from "../../services/dm/dm.api";
import { dmSendQueue } from "../../services/dm/dm.send";
import { getBadgeUrlFor } from "../../libs/misc";
import { useDmContacts } from "../../store/dm.store";
import { getOtherParticipant } from "../../services/dm/dm.types";
import { ScreenNames } from "../../navigation/ScreenNames";
import { WEBSITE_LINK } from "../../config";
import { useUser } from "../../context/AuthContext";
import type { DmConversation } from "../../services/dm/dm.types";
import { useQuery } from "@tanstack/react-query";
import { getUserCommunities } from "../../services/communities.service";
import { sendCommunityLine } from "../../services/dm/bulk-reply";
import { useChatPrefs } from "../../hooks/useChatPrefs";
import { chatsFromMemberships, communityKindOf } from "../../libs/community-kinds";
import type { Community } from "../../types/community";
import { personName } from "../../libs/person-name";
import { groupCanTake, postCanTake, type SharedIn, type SharedInKind } from "../../libs/shared-in";

/** Someone found by name who may not be in the inbox yet. */
type Person = {
  username?: string;
  displayName?: string;
  walletAddress?: string;
  address?: string;
  avatarImageUrl?: string;
  dmSettings?: unknown;
  dmSetting?: unknown;
};
/** Where something shared from another app should go. */
export type SharePick =
  | { to: "post" }
  | { to: "public" }
  | { to: "group"; slug: string }
  | { to: "chat"; conversationId: string }
  | { to: "person"; address: string; person: Person };

const KIND_ICON: Record<SharedInKind, React.ComponentProps<typeof Ionicons>["name"]> = {
  image: "image-outline",
  video: "videocam-outline",
  audio: "musical-notes-outline",
  file: "document-outline",
};

type Row =
  | { kind: "newPost" }
  | { kind: "publicChat" }
  | { kind: "conv"; conv: DmConversation }
  | { kind: "header" }
  | { kind: "groupsHeader" }
  | { kind: "group"; group: Community }
  | { kind: "person"; person: Person };

const NO_GROUPS: Community[] = [];

const addrOf = (u: Person | undefined | null) => String(u?.walletAddress || u?.address || "").toLowerCase();

function dmOff(u: Person) {
  const raw: any = u.dmSettings || u.dmSetting;
  const s = Array.isArray(raw) ? raw[0] : raw;
  return !!(s?.disables?.includes("NEW_DM") || s?.disables?.includes("all"));
}

type ShareToDmSheetProps = {
  visible: boolean;
  onClose: () => void;
  postTitle?: string;
  onSystemShare?: () => void;
} & (
  | { tokenId: number | string; url?: never; incoming?: never; onPick?: never }
  | { url: string; tokenId?: never; incoming?: never; onPick?: never }
  /** Shared from another app: rows only choose the place, nothing is sent here. */
  | { incoming: SharedIn; onPick: (pick: SharePick) => void; url?: never; tokenId?: never }
);

/** What is about to be shared: the pictures, or the first file's name, or the words. */
function IncomingPreview({ share }: { share: SharedIn }) {
  const pictures = share.files.filter((f) => f.kind === "image").slice(0, 4);
  const file = share.files.find((f) => f.kind !== "image");
  const more = share.files.length - pictures.length;
  const label = share.text || (pictures.length ? "" : file?.name);
  return (
    <View className="mx-4 mb-3 flex-row items-center" style={{ gap: 8, minHeight: 48 }} testID="share-in-preview">
      {pictures.map((f) => (
        <SmartImage key={f.uri} source={{ uri: f.uri }} style={{ width: 48, height: 48, borderRadius: 8 }} contentFit="cover" />
      ))}
      {!pictures.length ? <Ionicons name={file ? KIND_ICON[file.kind] : "link-outline"} size={20} color="#D4D4D8" /> : null}
      {label ? (
        <Text className="flex-1 text-theme-neutrals-100 text-sm" numberOfLines={2} style={{ minWidth: 0 }}>{label}</Text>
      ) : null}
      {(pictures.length ? more : share.files.length - 1) > 0 ? (
        <Text className="text-theme-neutrals-400 text-sm">{`+${pictures.length ? more : share.files.length - 1}`}</Text>
      ) : null}
    </View>
  );
}

const ShareToDmSheetComponent: React.FC<ShareToDmSheetProps> = ({
  visible,
  onClose,
  tokenId,
  url,
  postTitle,
  onSystemShare,
  incoming,
  onPick,
}) => {
  const navigation = useNavigation<any>();
  const { t } = useTranslation();
  const user = useUser();
  const ws = useWebSocketApi();
  const sendingRef = useRef(false);
  const [sendingId, setSendingId] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Set<string>>(() => new Set());
  // A paper plane promises a message went; picking a place only opens it.
  const rowIcon = incoming ? "chevron-forward" : "send-outline";
  const [captionOpen, setCaptionOpen] = useState(false);
  useEffect(() => {
    if (visible) {
      setSentIds(new Set());
      setCaptionOpen(false);
    }
  }, [visible, tokenId, url]);
  const conversations = useDmContacts();
  const [search, setSearch] = useSurfaceDraft("components/DM/ShareToDmSheet.tsx:search", "");
  const [caption, setCaption] = useSurfaceDraft("components/DM/ShareToDmSheet.tsx:caption", "", String(url ?? tokenId ?? incoming?.id));
  const searchMaterial = useSearchFieldMaterial();

  const myUserId = (user as any)?._id || (user as any)?.id;
  const myAddress = (user as any)?.walletAddress || (user as any)?.address;

  // Groups, channels the viewer runs, and communities shown in Chats: the
  // post goes in as a line in the room, which shows the link's card.
  const { data: memberships } = useQuery({
    queryKey: ["communities", "user", String(myAddress || "").toLowerCase()],
    queryFn: () => getUserCommunities(myAddress),
    enabled: visible && !!myAddress,
    staleTime: 30_000,
  });
  const { byId: chatPrefs } = useChatPrefs(visible && !!myAddress);
  const groups = useMemo(() => {
    const canPost = new Set(
      (memberships ?? [])
        .filter((m: any) => communityKindOf(m.communities) !== "channel" || m.role === "owner" || m.role === "admin")
        .map((m: any) => m.community_id),
    );
    const q = search.trim().toLowerCase();
    return chatsFromMemberships(memberships, (id) => !!chatPrefs.get(roomChatId(id))?.listedAt)
      .filter((c) => canPost.has(c.id) && (!q || c.name.toLowerCase().includes(q) || (c.slug || "").toLowerCase().includes(q.replace(/^@/, ""))));
  }, [memberships, chatPrefs, search]);

  const filtered = useMemo(() => {
    if (!search.trim()) return conversations;
    const q = search.toLowerCase();
    return conversations.filter((c) => {
      const other = getOtherParticipant(c, myUserId, myAddress);
      const name = (
        other?.displayName || other?.username || other?.address || ""
      ).toLowerCase();
      return name.includes(q);
    });
  }, [conversations, search, myUserId, myAddress]);

  // The inbox alone is not enough: anyone can be found by name or @username,
  // the same search as the New message drawer.
  const [people, setPeople] = useState<Person[]>([]);
  const [searching, setSearching] = useState(false);
  const searchIdRef = useRef(0);
  const runSearch = useCallback(async (text: string) => {
    const term = (text || "").trim().replace(/^@/, "");
    const reqId = ++searchIdRef.current;
    if (term.length < 2) { setPeople([]); setSearching(false); return; }
    setSearching(true);
    try {
      const res: any = await usersSearch(term);
      if (searchIdRef.current !== reqId) return;
      const arr = (res?.data?.result || res?.result || []) as Person[];
      setPeople(Array.isArray(arr) ? arr : []);
    } catch {
      if (searchIdRef.current === reqId) setPeople([]);
    } finally {
      if (searchIdRef.current === reqId) setSearching(false);
    }
  }, []);
  const debouncedSearch = useDebounceCallback(runSearch, 250);
  useEffect(() => { if (visible) debouncedSearch(search); }, [search, visible, debouncedSearch]);

  const publicChatName = t("publicChat.title");
  const newPostName = t("shareIn.newPost");
  const showNewPost = !!incoming && postCanTake(incoming) && (!search.trim() || newPostName.toLowerCase().includes(search.trim().toLowerCase()));
  const groupsShown = !incoming || groupCanTake(incoming) ? groups : NO_GROUPS;
  const showPublicChat = !search.trim() || publicChatName.toLowerCase().includes(search.trim().toLowerCase());

  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    // Public chat sits first: it opens the room with the link typed in the
    // composer, and the sender posts it from there.
    if (showNewPost) out.push({ kind: "newPost" });
    if (showPublicChat) out.push({ kind: "publicChat" });
    if (groupsShown.length) {
      out.push({ kind: "groupsHeader" });
      for (const group of groupsShown) out.push({ kind: "group", group });
    }
    if ((groupsShown.length || showPublicChat || showNewPost) && filtered.length) out.push({ kind: "header" });
    for (const conv of filtered) out.push({ kind: "conv", conv });
    if (!search.trim()) return out;
    const me = String(myAddress || "").toLowerCase();
    const shown = new Set(
      filtered.map((c) => String(getOtherParticipant(c, myUserId, myAddress)?.address || "").toLowerCase()),
    );
    const extra = people.filter((p) => {
      const a = addrOf(p);
      if (!a || a === me || shown.has(a)) return false;
      shown.add(a);
      return true;
    });
    if (extra.length) {
      if (!out.some((r) => r.kind === "header")) out.push({ kind: "header" });
      for (const person of extra.slice(0, 20)) out.push({ kind: "person", person });
    }
    return out;
  }, [showNewPost, showPublicChat, groupsShown, filtered, people, search, myUserId, myAddress]);

  const handlePublicChat = useCallback(() => {
    if (onPick) return onPick({ to: "public" });
    const postUrl = url ?? `${WEBSITE_LINK || ""}/app/post/${tokenId}`;
    const message = caption.trim() || postTitle;
    onClose();
    navigation.navigate(ScreenNames.LiveChat as never, {
      sharedText: message ? `${message}\n${postUrl}` : postUrl,
    } as never);
  }, [url, tokenId, caption, postTitle, onClose, navigation, onPick]);

  const handleSelect = useCallback(
    async (conv: DmConversation) => {
      if (onPick) return onPick({ to: "chat", conversationId: conv._id });
      if (sendingRef.current || sentIds.has(conv._id)) return;
      sendingRef.current = true;
      setSendingId(conv._id);
      const postUrl = url ?? `${WEBSITE_LINK || ""}/app/post/${tokenId}`;
      const message = caption.trim() || postTitle;
      const prefill = message
        ? `${message}\n${postUrl}`
        : postUrl;
      try {
        const other = getOtherParticipant(conv, myUserId, myAddress);
        if (!other?.address || !myUserId || !myAddress) throw new Error(t("common.somethingWentWrong"));
        const rawStatus = await getDmUserStatus(other.address);
        const status = (rawStatus as any)?.data ?? (rawStatus as any)?.result ?? rawStatus;
        const hasFreeAccess = status.freeAccessUsers?.some(
          (address: string) => address.toLowerCase() === myAddress.toLowerCase(),
        );
        if (Number(status.perMessageFee) > 0 && !hasFreeAccess) {
          onClose();
          navigation.navigate(ScreenNames.Chat as never, {
            conversationId: conv._id,
            sharedText: prefill,
          } as never);
          return;
        }
        dmSendQueue.init(ws);
        const tempId = dmSendQueue.sendText({
          conversationId: conv._id,
          userId: myUserId,
          address: myAddress,
          content: prefill,
        });
        if (!(await dmSendQueue.waitForDelivery(tempId))) throw new Error(t("dm.failedToSend"));
        setSentIds((previous) => new Set(previous).add(conv._id));
        toastSuccess(t("toasts.message_sent"));
      } catch (error) {
        toastError(error instanceof Error ? error.message : t("common.somethingWentWrong"));
      } finally {
        sendingRef.current = false;
        setSendingId(null);
      }
    },
    [navigation, tokenId, url, postTitle, caption, onClose, t, sentIds, myUserId, myAddress, ws, onPick],
  );

  const handleGroup = useCallback(
    async (group: Community) => {
      if (onPick) return onPick({ to: "group", slug: group.slug });
      const key = `g:${group.id}`;
      if (sendingRef.current || sentIds.has(key) || !myAddress) return;
      sendingRef.current = true;
      setSendingId(key);
      const postUrl = url ?? `${WEBSITE_LINK || ""}/app/post/${tokenId}`;
      const message = caption.trim() || postTitle;
      const u = user as any;
      try {
        await sendCommunityLine(
          group.id,
          {
            userId: myUserId,
            address: myAddress,
            username: u?.username,
            displayName: u?.displayName,
            avatarUrl: u?.avatarImageUrl || u?.avatarUrl,
            badgeBalance: u?.badgeBalance,
          },
          message ? `${message}\n${postUrl}` : postUrl,
        );
        setSentIds((previous) => new Set(previous).add(key));
        toastSuccess(t("toasts.message_sent"));
      } catch {
        toastError(t("dm.failedToSend"));
      } finally {
        sendingRef.current = false;
        setSendingId(null);
      }
    },
    [sentIds, myAddress, myUserId, url, tokenId, caption, postTitle, user, t, onPick],
  );

  const renderGroup = useCallback(
    (group: Community) => {
      const key = `g:${group.id}`;
      const kind = communityKindOf(group);
      return (
        <TouchableOpacity
          onPress={() => void handleGroup(group)}
          disabled={sendingId !== null || sentIds.has(key)}
          activeOpacity={0.7}
          className="flex-row items-center px-4 py-3 gap-3"
          accessibilityRole="button"
          accessibilityLabel={group.name}
        >
          <Avatar uri={group.avatar_url || undefined} size={40} name={group.name} />
          <View className="flex-1" style={{ minWidth: 0 }}>
            <Text className="text-[15px] text-white font-medium" numberOfLines={1}>{group.name}</Text>
            <Text className="text-[12px] text-theme-neutrals-400" numberOfLines={1}>
              {t(kind === "channel" ? "dm.shareKindChannel" : kind === "group" ? "dm.shareKindGroup" : "dm.shareKindCommunity")}
            </Text>
          </View>
          {sendingId === key ? (
            <ActivityIndicator size="small" color="#D4D4D8" />
          ) : (
            <Ionicons name={sentIds.has(key) ? "checkmark" : rowIcon} size={18} color="#D4D4D8" />
          )}
        </TouchableOpacity>
      );
    },
    [handleGroup, sendingId, sentIds, rowIcon, t],
  );

  const handlePerson = useCallback(
    (person: Person) => {
      const addr = addrOf(person);
      if (!addr) return;
      if (dmOff(person)) {
        toastError(t("dm.newDrawer.dmsOff"));
        return;
      }
      const existing = conversations.find((c) =>
        c.participants?.some((p) => String(p.participant?.address || "").toLowerCase() === addr),
      );
      if (existing) {
        handleSelect(existing);
        return;
      }
      if (onPick) return onPick({ to: "person", address: addr, person });
      // No chat with them yet: open a new one with the post ready to send.
      const postUrl = url ?? `${WEBSITE_LINK || ""}/app/post/${tokenId}`;
      const message = caption.trim() || postTitle;
      onClose();
      navigation.navigate(ScreenNames.Chat as never, {
        targetAddress: addr,
        title: personName(person),
        targetUser: person,
        sharedText: message ? `${message}\n${postUrl}` : postUrl,
      } as never);
    },
    [conversations, handleSelect, url, tokenId, caption, postTitle, onClose, navigation, t, onPick],
  );

  const renderPerson = useCallback(
    (person: Person) => {
      const name = personName(person);
      const avatar = getAvatarUrl(person.avatarImageUrl);
      const badgeImg = getBadgeUrlFor(person as any);
      return (
        <TouchableOpacity
          onPress={() => handlePerson(person)}
          disabled={sendingId !== null}
          activeOpacity={0.7}
          className="flex-row items-center px-4 py-3 gap-3"
          testID={`share-dm-person-${person.username || addrOf(person)}`}
        >
          <Avatar uri={avatar && avatar !== "default-avatar" ? avatar : undefined} size={40} name={name} />
          <View className="flex-1" style={{ minWidth: 0 }}>
            <View className="flex-row items-center" style={{ gap: 4, minWidth: 0 }}>
              <Text className="text-[15px] text-white font-medium" numberOfLines={1} style={{ flexShrink: 1 }}>
                {name}
              </Text>
              <PremiumMark address={addrOf(person)} size={15} style={{ height: 21 }}>
                {badgeImg ? (
                  <BadgeArtwork source={badgeImg} style={getBadgeHoverOpticalStyle(badgeImg, 15, 0, 21)} contentFit="contain" />
                ) : null}
              </PremiumMark>
            </View>
            {person.username ? (
              <Text className="text-theme-neutrals-500 text-[12px]" numberOfLines={1}>@{person.username}</Text>
            ) : null}
          </View>
          <Ionicons name={rowIcon} size={18} color="#D4D4D8" />
        </TouchableOpacity>
      );
    },
    [handlePerson, sendingId, rowIcon],
  );

  const renderConversation = useCallback(
    (item: DmConversation) => {
      const other = getOtherParticipant(item, myUserId, myAddress);
      const name = other?.displayName || other?.username || t("settings.unknown");
      const avatar = getAvatarUrl(other?.avatarImageUrl);
      const badgeImg = getBadgeUrlFor(other as any);
      return (
        <TouchableOpacity
          onPress={() => handleSelect(item)}
          disabled={sendingId !== null || sentIds.has(item._id)}
          activeOpacity={0.7}
          className="flex-row items-center px-4 py-3 gap-3"
        >
          <Avatar
            uri={avatar && avatar !== "default-avatar" ? avatar : undefined}
            size={40}
            name={name}
          />
          {/* Name and badge share a row of their own — the outer row's 12px gap
              is meant for the icon at the end, not for the badge. */}
          <View className="flex-1 flex-row items-center" style={{ gap: 4, minWidth: 0 }}>
            <Text
              className="text-[15px] text-white font-medium"
              numberOfLines={1}
              style={{ flexShrink: 1 }}
            >
              {name}
            </Text>
            {badgeImg ? (
              <BadgeArtwork source={badgeImg} style={getBadgeHoverOpticalStyle(badgeImg, 15, 0, 21)} contentFit="contain" />
            ) : null}
          </View>
          {sendingId === item._id ? (
            <ActivityIndicator size="small" color="#D4D4D8" />
          ) : (
            <Ionicons name={sentIds.has(item._id) ? "checkmark" : rowIcon} size={18} color="#D4D4D8" />
          )}
        </TouchableOpacity>
      );
    },
    [myUserId, myAddress, handleSelect, t, sendingId, sentIds, rowIcon],
  );

  const renderRow = useCallback(
    ({ item }: { item: Row }) => {
      if (item.kind === "header") {
        return (
          <Text className="text-theme-neutrals-500 text-[12px] font-semibold uppercase px-4 pt-3 pb-1">
            {t("explore.people")}
          </Text>
        );
      }
      if (item.kind === "groupsHeader") {
        return (
          <Text className="text-theme-neutrals-500 text-[12px] font-semibold uppercase px-4 pt-1 pb-1">
            {t("dm.shareGroups")}
          </Text>
        );
      }
      if (item.kind === "newPost") {
        return (
          <TouchableOpacity
            onPress={() => onPick?.({ to: "post" })}
            activeOpacity={0.7}
            className="flex-row items-center px-4 py-3 gap-3"
            accessibilityRole="button"
            accessibilityLabel={newPostName}
            testID="share-in-new-post"
          >
            <View className="w-10 h-10 rounded-full items-center justify-center bg-theme-neutrals-800">
              <Ionicons name="create-outline" size={20} color="#D4D4D8" />
            </View>
            <View className="flex-1" style={{ minWidth: 0 }}>
              <Text className="text-[15px] text-white font-medium" numberOfLines={1}>{newPostName}</Text>
              <Text className="text-[12px] text-theme-neutrals-400" numberOfLines={1}>{t("shareIn.newPostHint")}</Text>
            </View>
            <Ionicons name={rowIcon} size={18} color="#D4D4D8" />
          </TouchableOpacity>
        );
      }
      if (item.kind === "publicChat") {
        return (
          <TouchableOpacity
            onPress={handlePublicChat}
            disabled={sendingId !== null}
            activeOpacity={0.7}
            className="flex-row items-center px-4 py-3 gap-3"
            accessibilityRole="button"
            accessibilityLabel={publicChatName}
            testID="share-dm-public-chat"
          >
            <View className="w-10 h-10 rounded-full items-center justify-center bg-theme-neutrals-800">
              <Ionicons name="globe-outline" size={20} color="#D4D4D8" />
            </View>
            <View className="flex-1" style={{ minWidth: 0 }}>
              <Text className="text-[15px] text-white font-medium" numberOfLines={1}>{publicChatName}</Text>
              <Text className="text-[12px] text-theme-neutrals-400" numberOfLines={1}>{t("publicChat.subtitle")}</Text>
            </View>
            <Ionicons name="chatbubbles-outline" size={18} color="#D4D4D8" />
          </TouchableOpacity>
        );
      }
      if (item.kind === "group") return renderGroup(item.group);
      if (item.kind === "person") return renderPerson(item.person);
      return renderConversation(item.conv);
    },
    [renderPerson, renderConversation, renderGroup, handlePublicChat, publicChatName, newPostName, onPick, rowIcon, sendingId, t],
  );

  return (
    <GlassModal surface="theme" visible={visible} onClose={onClose} presentation="bottom" dragFromContent>
      <View className="pb-6">
        <View className="flex-row items-center justify-between px-4 pt-1 pb-3">
          <Text className="text-lg font-semibold text-white">{t(incoming ? "shareIn.title" : "dm.sendToDm")}</Text>
          <TouchableOpacity
            onPress={onClose}
            className="w-11 h-11 items-center justify-center -mr-2"
            accessibilityRole="button"
            accessibilityLabel={t("common.close")}
          >
            <Ionicons name="close" size={22} color="#A6A9AC" />
          </TouchableOpacity>
        </View>

        {onSystemShare && (
          <TouchableOpacity onPress={onSystemShare} accessibilityRole="button" className="mx-4 mb-3 flex-row items-center py-2">
            <Icon name="Share2" size={18} color="#A6A9AC" />
            <Text className="ml-2 text-theme-neutrals-100">{t("feedCard.moreShare")}</Text>
          </TouchableOpacity>
        )}
        {incoming ? <IncomingPreview share={incoming} /> : <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel={t("dm.addCaption")}
          accessibilityState={{ expanded: captionOpen }}
          accessibilityValue={!captionOpen && caption.trim() ? { text: caption.trim() } : undefined}
          onPress={() => setCaptionOpen(open => !open)}
          hitSlop={{ top: 10, bottom: 10 }}
          className="mx-4 mb-3 flex-row items-center gap-2 min-h-6"
        >
          <Ionicons name={captionOpen ? "chevron-up" : "chevron-down"} size={16} color="#A6A9AC" />
          <Text numberOfLines={1} className="flex-1 text-theme-neutrals-100 text-sm">
            {captionOpen ? t("dm.addCaption") : caption.trim() || t("dm.addCaption")}
          </Text>
        </TouchableOpacity>}
        {captionOpen && (
          <View className="mx-4 mb-3 bg-theme-neutrals-800 rounded-xl px-3 py-2">
            <TextInput
              autoFocus
              value={caption}
              onChangeText={setCaption}
              maxLength={500}
              multiline
              style={{ maxHeight: 100 }}
              accessibilityLabel={t("dm.addCaption")}
              placeholder={t("dm.addCaption")}
              placeholderTextColor="#8B8D90"
              className="text-theme-neutrals-100 text-sm p-0 m-0"
            />
          </View>
        )}
        <View className="mx-4 mb-3 bg-theme-neutrals-800 rounded-xl px-3 py-2 flex-row items-center gap-2" style={searchMaterial.surface}>
          <Ionicons name="search" size={16} color="#A1A1AA" />
          <TextInput
            value={search}
            onChangeText={setSearch}
            style={SEARCH_INPUT_CLEAR}
            onFocus={searchMaterial.onFocus}
            onBlur={searchMaterial.onBlur}
            placeholder={t("dm.newDrawer.placeholder")}
            placeholderTextColor="#8B8D90"
            className="flex-1 text-white text-sm p-0 m-0"
          />
        </View>

        {rows.length === 0 && !search.trim() ? (
          <View className="items-center py-10 px-6">
            <Icon name="MessageEnvelope" size={40} color="#4B5563" />
            <Text className="text-theme-neutrals-500 text-sm text-center mt-3">
              {t("dm.noConversationsYet")}{"\n"}{t("dm.startDmToShare")}
            </Text>
          </View>
        ) : (
          <FlatList
            renderScrollComponent={(props) => <SheetScrollView {...props} />}
            data={rows}
            keyExtractor={(row) =>
              row.kind === "publicChat"
                ? "publicChat"
                : row.kind === "conv"
                ? row.conv._id
                : row.kind === "group"
                ? `g:${row.group.id}`
                : row.kind === "person"
                ? `p:${addrOf(row.person)}`
                : row.kind
            }
            renderItem={renderRow}
            style={{ maxHeight: 400 }}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              searching ? (
                <ActivityIndicator size="small" color="#D4D4D8" style={{ paddingVertical: 32 }} />
              ) : (
                <Text className="text-theme-neutrals-500 text-center py-8 text-sm">
                  {t("dm.noMatchingConversations")}
                </Text>
              )
            }
          />
        )}
      </View>
    </GlassModal>
  );
};

export const ShareToDmSheet = memo(ShareToDmSheetComponent);
export default ShareToDmSheet;
