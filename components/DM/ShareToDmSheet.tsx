/**
 * "Send in a message", and "Share to" for something shared from another app.
 * A tap picks a person or a group (another tap lets go), several can be
 * picked, and the button at the bottom sends to all of them at once.
 * A row with an arrow opens instead: a new post, or Public chat, which is sent
 * from its own box. It rests while others are picked, so a pick is never lost.
 */
import Icon, { type IconName } from "../ui/Icon";
import LoadErrorState from "../ui/LoadErrorState";
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import { useSearchFieldMaterial, SEARCH_INPUT_CLEAR } from '../../hooks/useSearchFieldMaterial';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  TextInput,
} from "react-native";
import SmartImage from "../common/SmartImage";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { usersSearch } from "../../services/user.service";
import { useDebounceCallback } from "../../hooks/useDebounceCallback";
import Avatar from "../common/Avatar";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import { getAvatarUrl, toastError, toastSuccess } from "../../libs";
import { KitButton } from "../page/PageKit";
import { ButtonLoader } from "../DeHubLoader";
import { BulkTick, CHECKED_FILL } from "./BulkChatBar";
import { prepareShareFiles, sendShare, shareTargetKey, ShareFileError, ShareProgress, type ShareTarget } from "../../services/dm/share-send";
import { useWebSocketApi } from "../../context/WebSocketContext";
import { roomChatId } from "../../services/dm/dm.api";
import { dmSendQueue } from "../../services/dm/dm.send";
import { getBadgeUrlFor } from "../../libs/misc";
import { useDmContacts } from "../../store/dm.store";
import { getOtherParticipant } from "../../services/dm/dm.types";
import { ScreenNames } from "../../navigation/ScreenNames";
import { WEBSITE_LINK } from "../../config";
import { useUser } from "../../context/AuthContext";
import { useRetryContacts } from "../../context/DMContext";
import type { DmConversation, DmUser } from "../../services/dm/dm.types";
import { useQuery } from "@tanstack/react-query";
import { getUserCommunities } from "../../services/communities.service";
import { useChatPrefs } from "../../hooks/useChatPrefs";
import { chatsFromMemberships, communityKindOf } from "../../libs/community-kinds";
import type { Community } from "../../types/community";
import { personName } from "../../libs/person-name";
import { groupCanTake, isBareShareUrl, postCanTake, type SharedIn, type SharedInKind } from "../../libs/shared-in";
import NameBadge from "../common/NameBadge";
import PageContentSkeleton from "../common/PageContentSkeleton";
import SheetEmpty from "../ui/SheetEmpty";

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

const KIND_ICON: Record<SharedInKind, IconName> = {
  image: "Image",
  video: "Video",
  audio: "Music",
  file: "File",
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

/** A chosen row, and the person behind it when they are not in the inbox. */
type Picked = { to: ShareTarget; person?: Person };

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
  | { tokenId: number | string; url?: never; incoming?: never; onPick?: never; onSending?: never }
  | { url: string; tokenId?: never; incoming?: never; onPick?: never; onSending?: never }
  /**
   * Shared from another app. `onPick` opens a place with everything waiting in
   * its box, `onSending` says the files are in use from here on.
   */
  | { incoming: SharedIn; onPick: (pick: SharePick) => void; onSending?: () => void; url?: never; tokenId?: never }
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
      {!pictures.length ? <Icon name={file ? KIND_ICON[file.kind] : "Link"} size={20} color="#D4D4D8" /> : null}
      {label ? (
        <Text
          className="flex-1 text-theme-neutrals-100 text-sm"
          numberOfLines={isBareShareUrl(share.text) ? 1 : 2}
          ellipsizeMode="tail"
          style={{ minWidth: 0 }}
        >
          {label}
        </Text>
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
  onSending,
}) => {
  const navigation = useNavigation<any>();
  const { t } = useTranslation();
  const user = useUser();
  const ws = useWebSocketApi();
  const [picked, setPicked] = useState<Map<string, Picked>>(() => new Map());
  const [sending, setSending] = useState(false);
  const progress = useRef<ShareProgress | null>(null);
  const [captionOpen, setCaptionOpen] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setPicked(new Map());
    setCaptionOpen(false);
    progress.current = new ShareProgress();
    return () => { progress.current = null; };
  }, [visible, tokenId, url]);
  const conversations = useDmContacts();
  const retryContacts = useRetryContacts();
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
    const me = String(myAddress || "").toLowerCase();
    const shown = new Set(
      filtered.map((c) => String(getOtherParticipant(c, myUserId, myAddress)?.address || "").toLowerCase()),
    );
    // Someone picked from a search stays in reach once the search is cleared.
    const found = search.trim() ? people : [...picked.values()].flatMap(({ person }) => (person ? [person] : []));
    const extra = found.filter((p) => {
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
  }, [showNewPost, showPublicChat, groupsShown, filtered, people, picked, search, myUserId, myAddress]);

  const content = useMemo(() => {
    if (incoming) return incoming.text ?? "";
    const link = url ?? `${WEBSITE_LINK || ""}/app/post/${tokenId}`;
    const message = caption.trim() || postTitle;
    return message ? `${message}\n${link}` : link;
  }, [incoming, url, tokenId, caption, postTitle]);

  const handlePublicChat = useCallback(() => {
    if (onPick) return onPick({ to: "public" });
    onClose();
    navigation.navigate(ScreenNames.LiveChat as never, { sharedText: content } as never);
  }, [content, onClose, navigation, onPick]);

  const toggle = useCallback((to: ShareTarget, person?: Person) => {
    if (sending) return;
    const key = shareTargetKey(to);
    setPicked((now) => {
      const next = new Map(now);
      if (!next.delete(key)) next.set(key, { to, person });
      return next;
    });
  }, [sending]);

  /** Costs tokens per message: that is paid for in the chat, with everything filled in. */
  const openPaidChat = ({ to, person }: Picked) => {
    if (to.kind !== "person") return;
    if (onPick) {
      onPick(to.conversationId ? { to: "chat", conversationId: to.conversationId } : { to: "person", address: to.address, person: person ?? {} });
      return;
    }
    onClose();
    navigation.navigate(ScreenNames.Chat as never, (to.conversationId
      ? { conversationId: to.conversationId, sharedText: content }
      : { targetAddress: to.address, title: to.name, targetUser: person, sharedText: content }) as never);
  };

  const sendToPicked = async () => {
    const run = progress.current;
    if (sending || !run || !picked.size || !myUserId || !myAddress) return;
    // Closed, or opened again for something else meanwhile: say how it went, touch nothing.
    const here = () => progress.current === run;
    const chosen = [...picked.values()];
    const u = user as any;
    setSending(true);
    try {
      const files = incoming ? await prepareShareFiles(incoming.files) : [];
      dmSendQueue.init(ws);
      onSending?.();
      const outcomes = await sendShare({
        words: content,
        files,
        targets: chosen.map(({ to }) => to),
        me: {
          userId: myUserId,
          address: myAddress,
          username: u?.username,
          displayName: u?.displayName,
          avatarUrl: u?.avatarImageUrl || u?.avatarUrl,
          badgeBalance: u?.badgeBalance,
        },
        progress: run,
      });
      const left = chosen.filter(({ to }) => outcomes.get(shareTargetKey(to)) !== "sent");
      const ok = chosen.length - left.length;
      if (!left.length) {
        toastSuccess(ok > 1 ? t("chatBulk.sent", { count: ok }) : t("tip.sentTo", { name: chosen[0].to.name }));
        if (here()) {
          setCaption("");
          onClose();
        }
        return;
      }
      // Whoever it did not reach stays picked, so the same button tries again.
      if (here()) setPicked(new Map(left.map((one) => [shareTargetKey(one.to), one])));
      if (ok > 0) toastError(t("chatBulk.partSent", { ok, total: chosen.length }));
      if (here() && left.length === 1 && outcomes.get(shareTargetKey(left[0].to)) === "paid") openPaidChat(left[0]);
      else if (!ok) toastError(t("chatBulk.notSent"));
    } catch (error) {
      toastError(error instanceof ShareFileError ? error.message : t("chatBulk.notSent"));
    } finally {
      setSending(false);
    }
  };

  /** One row to pick: the whole of it is the button, the tick at its end says so. */
  const pickRow = useCallback((to: ShareTarget, face: React.ReactNode, person?: Person) => {
    const on = picked.has(shareTargetKey(to));
    return (
      <TouchableOpacity
        onPress={() => {
          if (person && dmOff(person)) toastError(t("dm.newDrawer.dmsOff"));
          else toggle(to, person);
        }}
        activeOpacity={0.7}
        className="flex-row items-center px-4 py-3 gap-3"
        accessibilityRole="button"
        accessibilityLabel={to.name}
        accessibilityState={{ selected: on }}
        testID={`share-row-${shareTargetKey(to)}`}
      >
        {on && <View style={CHECKED_FILL} />}
        {face}
        <BulkTick checked={on} />
      </TouchableOpacity>
    );
  }, [picked, toggle, t]);

  const renderGroup = useCallback(
    (group: Community) => {
      const kind = communityKindOf(group);
      return pickRow({ kind: "group", id: group.id, name: group.name }, (
        <>
          <Avatar uri={group.avatar_url || undefined} size={40} name={group.name} />
          <View className="flex-1" style={{ minWidth: 0 }}>
            <Text className="text-[15px] text-white font-medium" numberOfLines={1}>{group.name}</Text>
            {kind !== "group" && (
              <Text className="text-[12px] text-theme-neutrals-400" numberOfLines={1}>
                {t(kind === "channel" ? "dm.shareKindChannel" : "dm.shareKindCommunity")}
              </Text>
            )}
          </View>
        </>
      ));
    },
    [pickRow, t],
  );

  const renderPerson = useCallback(
    (person: Person) => {
      const name = personName(person);
      const avatar = getAvatarUrl(person.avatarImageUrl);
      return pickRow({ kind: "person", address: addrOf(person), name, person: person as Partial<DmUser> }, (
        <>
          <Avatar uri={avatar && avatar !== "default-avatar" ? avatar : undefined} size={40} name={name} />
          <View className="flex-1" style={{ minWidth: 0 }}>
            <View className="flex-row items-center" style={{ gap: 4, minWidth: 0 }}>
              <Text className="text-[15px] text-white font-medium" numberOfLines={1} style={{ flexShrink: 1 }}>
                {name}
              </Text>
              <NameBadge address={addrOf(person)} badge={getBadgeUrlFor(person as any)} size={15} lineHeight={21} rowGap={4} />
            </View>
            {person.username ? (
              <Text className="text-theme-neutrals-500 text-[12px]" numberOfLines={1}>@{person.username}</Text>
            ) : null}
          </View>
        </>
      ), person);
    },
    [pickRow],
  );

  const renderConversation = useCallback(
    (item: DmConversation) => {
      const other = getOtherParticipant(item, myUserId, myAddress);
      const name = other?.displayName || other?.username || t("settings.unknown");
      const avatar = getAvatarUrl(other?.avatarImageUrl);
      return pickRow({ kind: "person", address: other?.address || "", name, conversationId: item._id }, (
        <>
          <Avatar uri={avatar && avatar !== "default-avatar" ? avatar : undefined} size={40} name={name} />
          {/* Name and badge share a row of their own: the outer row's 12px gap
              is meant for the tick at the end, not for the badge. */}
          <View className="flex-1 flex-row items-center" style={{ gap: 4, minWidth: 0 }}>
            <Text className="text-[15px] text-white font-medium" numberOfLines={1} style={{ flexShrink: 1 }}>
              {name}
            </Text>
            <NameBadge address={addrOf(other)} badge={getBadgeUrlFor(other as any)} size={15} lineHeight={21} rowGap={4} />
          </View>
        </>
      ));
    },
    [myUserId, myAddress, pickRow, t],
  );

  const renderRow = useCallback(
    ({ item }: { item: Row }) => {
      if (item.kind === "header") {
        return (
          <Text className="text-theme-neutrals-500 text-[12px] font-semibold px-4 pt-3 pb-1">
            {t("explore.people")}
          </Text>
        );
      }
      if (item.kind === "groupsHeader") {
        return (
          <Text className="text-theme-neutrals-500 text-[12px] font-semibold px-4 pt-1 pb-1">
            {t("dm.shareGroups")}
          </Text>
        );
      }
      if (item.kind === "newPost" || item.kind === "publicChat") {
        const post = item.kind === "newPost";
        const label = post ? newPostName : publicChatName;
        const resting = picked.size > 0;
        return (
          <TouchableOpacity
            onPress={post ? () => onPick?.({ to: "post" }) : handlePublicChat}
            disabled={resting}
            activeOpacity={0.7}
            className="flex-row items-center px-4 py-3 gap-3"
            style={{ opacity: resting ? 0.45 : 1 }}
            accessibilityRole="button"
            accessibilityLabel={label}
            accessibilityState={{ disabled: resting }}
            testID={post ? "share-in-new-post" : "share-dm-public-chat"}
          >
            <View className="w-10 h-10 items-center justify-center">
              <Icon name={post ? "SquarePen" : "Globe"} size={20} color="#D4D4D8" />
            </View>
            <View className="flex-1" style={{ minWidth: 0 }}>
              <Text className="text-[15px] text-white font-medium" numberOfLines={1}>{label}</Text>
            </View>
            <Icon name="ChevronRight" size={18} color="#D4D4D8" />
          </TouchableOpacity>
        );
      }
      if (item.kind === "group") return renderGroup(item.group);
      if (item.kind === "person") return renderPerson(item.person);
      return renderConversation(item.conv);
    },
    [renderPerson, renderConversation, renderGroup, handlePublicChat, publicChatName, newPostName, onPick, picked, t],
  );

  return (
    <GlassModal surface="theme" visible={visible} onClose={onClose} presentation="bottom" dragFromContent>
      <View className="pb-4" style={{ flexShrink: 1 }}>
        <View className="flex-row items-center justify-between px-4 pt-1 pb-3">
          <Text className="text-lg font-semibold text-white">{t(incoming ? "shareIn.title" : "dm.sendToDm")}</Text>
          <TouchableOpacity
            onPress={onClose}
            className="w-11 h-11 items-center justify-center -mr-2"
            accessibilityRole="button"
            accessibilityLabel={t("common.close")}
          >
            <Icon name="X" size={22} color="#A6A9AC" />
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
          <Icon name={captionOpen ? "ChevronUp" : "ChevronDown"} size={16} color="#A6A9AC" />
          <Text numberOfLines={1} className="flex-1 text-theme-neutrals-100 text-sm">
            {captionOpen ? t("dm.addCaption") : caption.trim() || t("dm.addCaption")}
          </Text>
        </TouchableOpacity>}
        {captionOpen && (
          <View className="mx-4 mb-3 border border-white/10 bg-white/5 rounded-xl px-3 py-2">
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
        <View className="mx-4 mb-3 border border-white/10 bg-white/5 rounded-xl px-3 py-2 flex-row items-center gap-2" style={searchMaterial.surface}>
          <Icon name="Search" size={16} color="#A1A1AA" />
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

        {rows.length === 0 && !search.trim() && retryContacts ? (
          <LoadErrorState compact onRetry={retryContacts} />
        ) : rows.length === 0 && !search.trim() ? (
          <SheetEmpty icon="messages" text={`${t("dm.noConversationsYet")}\n${t("dm.startDmToShare")}`} />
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
            style={{ maxHeight: 400, flexShrink: 1 }}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={
              searching ? (
                <PageContentSkeleton section count={5} style={{ paddingVertical: 12 }} />
              ) : (
                <SheetEmpty icon="search" text={t("dm.noMatchingConversations")} />
              )
            }
          />
        )}
        <View className="px-4 pt-3" testID="share-send">
          <KitButton
            label={picked.size > 1 ? t("chatBulk.sendAll", { count: picked.size }) : t("dm.send")}
            disabled={!picked.size || sending}
            icon={sending ? <ButtonLoader /> : undefined}
            onPress={() => void sendToPicked()}
          />
        </View>
      </View>
    </GlassModal>
  );
};

export const ShareToDmSheet = memo(ShareToDmSheetComponent);
export default ShareToDmSheet;
