/**
 * Chat media: every photo, GIF and voice note sent in your group, channel and
 * community chats, in one grid. Opened from Settings → Messages (all chats)
 * and from a chat's own header (that chat picked, `communityId`). Chips pick
 * one chat; the tabs pick a kind. Tap an item to see it big, with "Go to
 * message". Twin of riftn-web ChatMediaSheet.
 */
import React, { useMemo, useState } from "react";
import { FlatList, Modal, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { useTranslation } from "react-i18next";
import { useNavigation, useRoute } from "@react-navigation/native";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import ScreenHeader from "../components/ScreenHeader";
import { PageEmpty, PageTabs, useKitColors } from "../components/page/PageKit";
import { KeepDarkScope } from "../libs/jsx/tone";
import SmartImage from "../components/common/SmartImage";
import VoiceNotePlayer from "../components/Comments/VoiceNotePlayer";
import Icon from "../components/ui/Icon";
import { DeHubLoader } from "../components/DeHubLoader";
import { useUser } from "../context/AuthContext";
import { useAppTheme } from "../context/ThemeContext";
import { getUserCommunities } from "../services/communities.service";
import { chatsFromMemberships } from "../libs/community-kinds";
import { fetchChatMedia, type ChatMediaItem, type ChatMediaKind } from "../services/community-chat-media";
import { setPendingChatLink } from "../libs/chatMessageLink";
import { storageImage } from "../libs/cdnImage";
import { ScreenNames } from "../navigation/ScreenNames";
import { PAGE_LEAD } from "../libs/pageLead";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";
import LoadErrorState from "../components/ui/LoadErrorState";

const GAP = 6;
const SIDE = 16;

export default function ChatMediaScreen() {
  const route = useRoute<any>();
  const communityId: string | null = route.params?.communityId ?? null;
  const user = useUser() as any;
  const myAddress = ((user?.walletAddress || user?.address || "") as string).toLowerCase();
  return <ChatMediaGallery key={`${myAddress}:${communityId ?? ""}`} communityId={communityId} myAddress={myAddress} />;
}

function ChatMediaGallery({ communityId, myAddress }: { communityId: string | null; myAddress: string }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { isLight } = useAppTheme();
  const { data: memberships, isLoading: loadingChats, isLoadingError: chatsFailed, refetch: refetchChats } = useQuery({
    queryKey: ["communities", "user", myAddress],
    queryFn: () => getUserCommunities(myAddress),
    enabled: !!myAddress,
    staleTime: 30_000,
  });
  const chats = useMemo(() => chatsFromMemberships(memberships, () => true), [memberships]);
  const byId = useMemo(() => new Map(chats.map((c) => [c.id, c])), [chats]);
  const [picked, setPicked] = useState<string | null>(communityId);
  const [kind, setKind] = useState<ChatMediaKind>("all");
  const [viewing, setViewing] = useState<ChatMediaItem | null>(null);
  const chatIds = picked ? [picked] : chats.map((c) => c.id);

  const media = useInfiniteQuery({
    queryKey: ["chat-media", myAddress, chatIds.join(","), kind],
    queryFn: ({ pageParam }) => fetchChatMedia({ communityIds: chatIds, kind, before: pageParam, walletAddress: myAddress }),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
    enabled: !!myAddress && chatIds.length > 0,
    staleTime: 60_000,
  });
  const items = media.data?.pages.flatMap((p) => p.items) ?? [];
  const loading = loadingChats || (media.isLoading && chatIds.length > 0);
  // Where PageTabs starts its first tab: the chats above and the pictures below line up with it.
  const side = useKitColors().flat ? 16 : 12;
  const tile = Math.floor((width - side * 2 - GAP * 2) / 3);

  const chipFill = (on: boolean) => on
    ? "#FFFFFF"
    : (isLight ? "hsla(240, 6%, 7%, 0.05)" : "hsla(0, 0%, 100%, 0.07)");
  const chipInk = (on: boolean) => on ? "#0B0B0D" : undefined;

  const goTo = (item: ChatMediaItem) => {
    const chat = byId.get(item.communityId);
    if (!chat?.slug) return;
    setViewing(null);
    setPendingChatLink({ kind: "community", slug: chat.slug }, item.id);
    navigation.navigate(ScreenNames.CommunityDetail, { slug: chat.slug, tab: "chat" });
  };

  const tabs: { id: ChatMediaKind; label: string }[] = [
    { id: "all", label: t("chatMedia.all", { defaultValue: "All" }) },
    { id: "image", label: t("chatMedia.photos", { defaultValue: "Photos" }) },
    { id: "gif", label: t("chatMedia.gifs", { defaultValue: "GIFs" }) },
    { id: "voice", label: t("chatMedia.voice", { defaultValue: "Voice" }) },
  ];

  const chip = (key: string, label: string, on: boolean, onPress: () => void, face?: React.ReactNode) => (
    <Pressable key={key} testID="chat-media-chip" onPress={onPress} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      <View style={{ height: 32, flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: face ? 6 : 12, paddingRight: 12, borderRadius: 8, backgroundColor: chipFill(on), maxWidth: 180 }}>
        {face}
        <Text numberOfLines={1} className={on ? undefined : "text-theme-neutrals-100"} style={{ fontSize: 13, fontWeight: "500", color: chipInk(on), flexShrink: 1 }}>{label}</Text>
      </View>
    </Pressable>
  );

  return (
    <View className="flex-1 bg-theme-neutrals-900">
      <ScreenHeader icon="images" title={t("chatMedia.title", { defaultValue: "Chat media" })} canGoBack />
      <View>
        {chats.length > 0 && <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: side, gap: 8, paddingBottom: 8 }}>
          {chip("all", t("chatMedia.allChats", { defaultValue: "All chats" }), picked === null, () => setPicked(null))}
          {chats.map((c) => chip(c.id, c.name, picked === c.id, () => setPicked(c.id), (
            <View style={{ width: 20, height: 20, borderRadius: 4, overflow: "hidden", alignItems: "center", justifyContent: "center", backgroundColor: "hsla(0, 0%, 100%, 0.1)" }}>
              {c.avatar_url
                ? <SmartImage source={{ uri: storageImage(c.avatar_url, 20) }} style={{ width: 20, height: 20 }} contentFit="cover" />
                : <Text style={{ fontSize: 10, fontWeight: "700", color: chipInk(picked === c.id) }} className={picked === c.id ? undefined : "text-theme-neutrals-100"}>{c.name?.charAt(0).toUpperCase()}</Text>}
            </View>
          )))}
        </ScrollView>}
        <View style={{ paddingBottom: 12 }}>
          <PageTabs tabs={tabs} value={kind} onChange={setKind} size="sm" />
        </View>
      </View>
      {loading ? (
        <PageContentSkeleton section shape="grid" columns={3} count={12} style={{ paddingTop: 12 }} />
      ) : chatsFailed || media.isLoadingError ? (
        <LoadErrorState art="images" onRetry={chatsFailed ? refetchChats : media.refetch} />
      ) : !items.length ? (
        <PageEmpty
          icon="images"
          title={chats.length
            ? t("chatMedia.empty", { defaultValue: "No media here yet" })
            : t("chatMedia.noChats", { defaultValue: "Join a group or community to see its media here" })}
        />
      ) : (
        <FlatList
          testID="chat-media-grid"
          data={items}
          keyExtractor={(i) => i.id}
          numColumns={3}
          columnWrapperStyle={{ gap: GAP }}
          contentContainerStyle={{ paddingHorizontal: side, gap: GAP, paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }}
          onEndReached={() => { if (media.hasNextPage && !media.isFetchingNextPage) void media.fetchNextPage(); }}
          onEndReachedThreshold={PAGE_LEAD}
          renderItem={({ item }) => (
            <Pressable testID={`chat-media-item-${item.kind}`} onPress={() => setViewing(item)} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
              <View className="bg-theme-neutrals-800" style={{ width: tile, height: tile, borderRadius: 8, overflow: "hidden", alignItems: "center", justifyContent: "center" }}>
                {item.kind === "voice" ? (
                  <View style={{ alignItems: "center", gap: 6, paddingHorizontal: 8 }}>
                    <Icon name="Mic" size={24} color="#D4D4D8" />
                    <Text numberOfLines={1} className="text-theme-neutrals-400" style={{ fontSize: 11 }}>{item.sender.name}</Text>
                  </View>
                ) : (
                  <SmartImage
                    source={{ uri: item.kind === "image" ? storageImage(item.url, tile) : item.url }}
                    recyclingKey={item.id}
                    style={{ width: tile, height: tile }}
                    contentFit="cover"
                  />
                )}
                {item.kind === "gif" && (
                  <View style={{ position: "absolute", left: 4, bottom: 4, borderRadius: 4, paddingHorizontal: 4, backgroundColor: "hsla(0, 0%, 0%, 0.6)" }}>
                    <Text style={{ fontSize: 10, fontWeight: "700", color: "#FFFFFF" }}>GIF</Text>
                  </View>
                )}
              </View>
            </Pressable>
          )}
        />
      )}

      <Modal visible={!!viewing} transparent animationType="fade" statusBarTranslucent onRequestClose={() => setViewing(null)}>
        {viewing && (
          <KeepDarkScope>
          <View testID="chat-media-viewer" style={{ flex: 1, backgroundColor: "hsla(0, 0%, 0%, 0.94)", paddingTop: insets.top + 8, paddingBottom: insets.bottom + 16 }}>
            <View style={{ flexDirection: "row", justifyContent: "flex-end", paddingHorizontal: SIDE }}>
              <Pressable onPress={() => setViewing(null)} hitSlop={10} accessibilityLabel={t("common.close", { defaultValue: "Close" })}
                style={({ pressed }) => ({ width: 44, height: 44, alignItems: "center", justifyContent: "center", opacity: pressed ? 0.85 : 1 })}>
                <Icon name="X" size={22} color="#FFFFFF" />
              </Pressable>
            </View>
            <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: SIDE }}>
              {viewing.kind === "voice"
                ? <View style={{ width: "100%" }}><VoiceNotePlayer audioUrl={viewing.url} /></View>
                : <SmartImage source={{ uri: viewing.url }} style={{ width: "100%", height: "100%" }} contentFit="contain" />}
            </View>
            {!!viewing.caption && (
              <Text numberOfLines={3} style={{ color: "#FFFFFF", fontSize: 14, paddingHorizontal: SIDE, paddingTop: 12 }}>{viewing.caption}</Text>
            )}
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: SIDE, paddingTop: 12 }}>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text numberOfLines={1} style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "600" }}>{viewing.sender.name}</Text>
                <Text numberOfLines={1} style={{ color: "hsla(0, 0%, 100%, 0.7)", fontSize: 12, marginTop: 2 }}>
                  {[byId.get(viewing.communityId)?.name, new Date(viewing.at).toLocaleString([], { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })].filter(Boolean).join(" · ")}
                </Text>
              </View>
              {!!byId.get(viewing.communityId)?.slug && (
                <Pressable testID="chat-media-go" onPress={() => goTo(viewing)} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
                  <View style={{ height: 42, borderRadius: 10, paddingHorizontal: 16, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF" }}>
                    <Text style={{ color: "#0B0B0D", fontSize: 14, fontWeight: "600" }}>{t("chatMedia.goToMessage", { defaultValue: "Go to message" })}</Text>
                  </View>
                </Pressable>
              )}
            </View>
          </View>
          </KeepDarkScope>
        )}
      </Modal>
    </View>
  );
}
