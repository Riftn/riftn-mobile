import { useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import { getPostQuota } from "../../services/post-quota.service";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { Alert, View, TextInput, ActivityIndicator, Pressable, Text, StyleSheet, type NativeSyntheticEvent, type NativeScrollEvent } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { useNavigation } from "@react-navigation/native";
import { formatCount } from "../../libs/format-count";
import Icon from "../ui/Icon";
import type { UnifiedFeedItem } from "../../services/feed.unified.service";
import VisibleFeedCard, { useVisibleFeedCards } from "../Feed/VisibleFeedCard";
import ProfileEmptyState from "./ProfileEmptyState";
import { createFolder, deleteFolder, removeItemFromFolder } from "../../services/bookmark.service";
import { toastError, toastSuccess } from "../../libs/toast";
import { getImageUrl } from "../../libs/misc";
import PlaylistPlayRow from "./PlaylistPlayRow";
import PlaylistSongPicker from "./PlaylistSongPicker";
import { loadAllPublicPlaylistItems } from "../../libs/playlistPlay";
import { ScreenNames } from "../../navigation/ScreenNames";
import {
  getPublicPlaylists,
  getPublicPlaylistItems,
  type PublicPlaylist,
} from "../../services/bookmark.service";
import { PaneAnimatedFlatList, PaneAnimatedScrollView } from "./profilePaneScroll";
import { ProfileHeaderBleed } from "./profileHeaderBleed";

/**
 * Playlists tab — the profile's public bookmark folders.
 *
 * Same shape as PinnedRoute (address in, list header threaded through) so the
 * two profile surfaces mount it the same way. Two levels: a grid of playlist
 * cards, then one playlist's posts as ordinary feed cards with a back row.
 * Owners can also create a playlist before they have uploaded anything.
 */

interface PlaylistsRouteProps {
  initialPlaylistId?: string;
  address?: string;
  isOwnProfile?: boolean;
  listRef?: React.RefObject<import("react-native").FlatList<any> | null>;
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void;
  listHeader?: React.ReactElement | null;
  onBeforeNavigate?: () => void;
}

const PAGE_SIZE = 20;
const COVER_WIDTH = 220;

const PlaylistsRoute: React.FC<PlaylistsRouteProps> = ({ address, initialPlaylistId, isOwnProfile = false, listRef, onScroll, listHeader, onBeforeNavigate }) => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();

  const client = useQueryClient();
  const key = ["profile-playlists", address?.toLowerCase()];
  const { data: playlists = [], isLoading: loading, error, refetch: load } = useQuery({
    queryKey: key,
    queryFn: () => getPublicPlaylists(address!),
    enabled: !!address,
  });
  const [openId, setOpenId] = useState<string | null>(null);
  const open = playlists.find(playlist => playlist.id === openId);
  const openPlaylist = useCallback((playlist: PublicPlaylist) => setOpenId(playlist.id), []);
  const page = useInfiniteQuery({
    queryKey: [...key, "items", openId],
    queryFn: ({ pageParam }) => getPublicPlaylistItems(address!, openId!, { limit: PAGE_SIZE, cursor: pageParam }),
    enabled: !!open && !!address,
    initialPageParam: null as string | null,
    getNextPageParam: last => last.hasMore ? last.nextCursor : undefined,
  });
  const items: UnifiedFeedItem[] = React.useMemo(
    () => page.data?.pages.flatMap(part => part.result.map(item => ({
      ...item,
      tokenId: item.tokenId ?? item.post?.tokenId,
    }))) ?? [],
    [page.data],
  );
  const { isLoading: itemsLoading, isError: itemsError, isFetchingNextPage: loadingMore } = page;
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const busy = useRef(false);
  const [picking, setPicking] = useState(false);
  const pickedRef = useRef(false);

  const createPlaylist = async () => {
    if (!isOwnProfile || !address || !name.trim() || busy.current) return;
    busy.current = true;
    setCreating(true);
    try {
      const { result } = await createFolder(name.trim(), undefined, true);
      if (!result?._id) throw new Error();
      const created: PublicPlaylist = {
        id: String(result._id), name: result.name, description: result.description ?? "",
        itemCount: 0, updatedAt: result.updatedAt, coverTokenId: null, coverImageUrl: null,
      };
      await client.cancelQueries({ queryKey: key, exact: true });
      client.setQueryData<PublicPlaylist[]>(key, old => [created, ...(old ?? []).filter(item => item.id !== created.id)]);
      setEditing(false);
      setName("");
      openPlaylist(created);
    } catch {
      toastError(t("savedPosts.createFolderFailed"));
    } finally {
      busy.current = false;
      setCreating(false);
    }
  };

  const addSongs = async () => {
    if (!isOwnProfile || !open || !address || busy.current) return;
    busy.current = true;
    try {
      const picked = await DocumentPicker.getDocumentAsync({ type: "audio/*", multiple: true, copyToCacheDirectory: true });
      if (picked.canceled || !picked.assets.length) return;
      const quota = await getPostQuota().catch(() => null);
      const limit = quota?.mediaBytesPerDay ?? 1024 ** 3;
      if (picked.assets.some(file => (file.size ?? 0) > limit)) {
        toastError(t("upload.audioTooLarge", { tier: quota?.tier || "base", limit: `${Number((limit / 1024 ** 3).toFixed(1))} GB` }));
        return;
      }
      // Newest saves show first, so start at the end of the selection.
      const [audio, ...remaining] = picked.assets.map(file => ({
        uri: file.uri, name: file.name, mimeType: file.mimeType || "audio/mpeg",
      })).reverse();
      onBeforeNavigate?.();
      navigation.navigate(ScreenNames.Upload, { audio, playlistUpload: { id: open.id, owner: address, remaining } });
    } catch {
      toastError(t("common.failedToLoad", { defaultValue: "Could not load audio." }));
    } finally {
      busy.current = false;
    }
  };

  const [pendingId, setPendingId] = useState(initialPlaylistId);
  useEffect(() => {
    if (!pendingId || loading || error || !address) return;
    const target = playlists.find((playlist) => playlist.id === pendingId);
    setPendingId(undefined);
    if (target) openPlaylist(target);
    else toastError(t("bookmarks.playlist.unavailable"));
  }, [pendingId, loading, error, address, playlists, openPlaylist, t]);

  const [removing, setRemoving] = useState<number | null>(null);
  const removeItem = async (tokenId: number) => {
    if (!open) return;
    setRemoving(tokenId);
    try {
      await removeItemFromFolder(open.id, tokenId);
      await client.invalidateQueries({ queryKey: key });
    } catch {
      toastError(t("bookmarks.playlist.removeFailed"));
    } finally {
      setRemoving(null);
    }
  };

  const closePlaylist = () => setOpenId(null);

  // Owner only, always behind a confirm: the playlist goes, its posts stay.
  const [deleting, setDeleting] = useState(false);
  const confirmDelete = () => {
    if (!isOwnProfile || !open || deleting) return;
    const target = open;
    Alert.alert(
      t("bookmarks.playlist.deleteTitle"),
      t("bookmarks.playlist.deleteBody", { name: target.name }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.delete"),
          style: "destructive",
          onPress: async () => {
            setDeleting(true);
            try {
              const res = await deleteFolder(target.id);
              if (res?.status === false) throw new Error();
              client.setQueryData<PublicPlaylist[]>(key, old => (old ?? []).filter(item => item.id !== target.id));
              setOpenId(null);
              toastSuccess(t("bookmarks.playlist.deleted"));
              void client.invalidateQueries({ queryKey: key });
            } catch {
              toastError(t("bookmarks.playlist.deleteFailed"));
            } finally {
              setDeleting(false);
            }
          },
        },
      ],
    );
  };

  const itemKeyExtractor = useCallback(
    (item: UnifiedFeedItem, idx: number) => `${item.tokenId ?? idx}`,
    [],
  );
  const { visibilityStore, viewabilityConfig, onViewableItemsChanged } = useVisibleFeedCards(itemKeyExtractor);

  const renderPlaylistCard = ({ item }: { item: PublicPlaylist }) => {
    const cover = item.coverImageUrl ? getImageUrl(item.coverImageUrl, COVER_WIDTH) : "";
    return (
      <Pressable
        onPress={() => openPlaylist(item)}
        style={styles.card}
        accessibilityRole="button"
        accessibilityLabel={item.name}
      >
        <View style={styles.cover}>
          {cover ? (
            <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
          ) : (
            <View style={styles.coverFallback}>
              <Icon name="ListVideo" size={28} color="#808089" />
            </View>
          )}
          <View style={styles.countPill}>
            <Text style={styles.countText}>{t("bookmarks.playlist.itemsCount", { count: formatCount(item.itemCount) as any })}</Text>
          </View>
        </View>
        <View style={styles.cardBody}>
          <Text style={styles.cardTitle} numberOfLines={1}>{item.name}</Text>
          {!!item.description && (
            <Text style={styles.cardDesc} numberOfLines={2}>{item.description}</Text>
          )}
        </View>
      </Pressable>
    );
  };

  // ── One playlist ───────────────────────────────────────────────────────
  if (open) {
    const openHeader = (
      <View>
        <View style={styles.backRow}>
          <Pressable
            onPress={closePlaylist}
            hitSlop={8}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel={t("bookmarks.playlist.back")}
          >
            <Icon name="ChevronLeft" size={22} color="#F9FBFF" />
          </Pressable>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.openTitle} numberOfLines={1}>{open.name}</Text>
            {!!open.description && <Text style={styles.openDesc} numberOfLines={1}>{open.description}</Text>}
          </View>
          <Text style={styles.openCount} numberOfLines={1}>{t("bookmarks.playlist.itemsCount", { count: formatCount(open.itemCount) as any })}</Text>
          {isOwnProfile && (
            <Pressable
              onPress={confirmDelete}
              disabled={deleting}
              hitSlop={8}
              style={styles.backBtn}
              accessibilityRole="button"
              accessibilityLabel={t("bookmarks.playlist.delete")}
              testID="playlist-delete"
            >
              {deleting ? <ActivityIndicator size="small" color="#A1A1AA" /> : <Icon name="Trash2" size={18} color="#A1A1AA" />}
            </Pressable>
          )}
        </View>
        {/* Two sources: a file from this phone (posted as audio first), or a song already on Riftn. */}
        {isOwnProfile && page.isSuccess && (
          <View style={styles.addRow}>
            <Pressable style={[styles.retryBtn, styles.addBtn]} onPress={addSongs} accessibilityRole="button">
              <Text style={styles.retryText} numberOfLines={1}>{t("bookmarks.playlist.fromDeviceShort", { defaultValue: "Add from device" })}</Text>
            </Pressable>
            <Pressable style={[styles.retryBtn, styles.addBtn]} onPress={() => setPicking(true)} accessibilityRole="button" testID="playlist-add-from-riftn">
              <Text style={styles.retryText} numberOfLines={1}>{t("bookmarks.playlist.fromRiftnShort", { defaultValue: "Add from Riftn" })}</Text>
            </Pressable>
          </View>
        )}
        {/* Music to the corner player, videos one after another (libs/playlistPlay). */}
        <PlaylistPlayRow
          items={items}
          loadAll={address ? () => loadAllPublicPlaylistItems(address, open.id) : undefined}
          onBeforeNavigate={onBeforeNavigate}
        />
      </View>
    );
    const header = <View><ProfileHeaderBleed side={8} top={8}>{listHeader}</ProfileHeaderBleed>{openHeader}</View>;
    // The picker sits outside both lists below, so adding the first song (the
    // empty view turning into the list) can't remount it and close it. The
    // playlist refreshes once it closes, so + can be tapped again and again.
    const picker = isOwnProfile && address && picking ? (
      <PlaylistSongPicker
        visible
        playlistId={open.id}
        address={address}
        onClose={() => {
          setPicking(false);
          if (pickedRef.current) {
            pickedRef.current = false;
            void client.invalidateQueries({ queryKey: key });
          }
        }}
        onAdded={() => { pickedRef.current = true; }}
      />
    ) : null;

    if (itemsLoading || itemsError || items.length === 0) {
      return (
        <>
        <PaneAnimatedScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false}>
          {listHeader}
          {/* Same side gap as the filled list below (its contentContainerStyle). */}
          <View style={styles.openPad}>
            {openHeader}
            {itemsLoading ? (
              <View style={styles.center}><ActivityIndicator color="#fff" /></View>
            ) : (
              <ProfileEmptyState
                kind="playlists"
                title={open.name}
                subtitle={itemsError ? t("bookmarks.playlist.unavailable") : t("bookmarks.playlist.noPosts")}
              />
            )}
          </View>
        </PaneAnimatedScrollView>
        {picker}
        </>
      );
    }

    return (
      <>
      <PaneAnimatedFlatList
        // Keyed so closing the playlist mounts the grid below as a new list.
        // Reused in place, FlatList throws on the numColumns and
        // onViewableItemsChanged props changing under it.
        key={`playlist-${open.id}`}
        ref={listRef}
        data={items}
        keyExtractor={itemKeyExtractor}
        renderItem={({ item, index }) => (
          <View>
            <VisibleFeedCard
              item={item}
              store={visibilityStore}
              rowKey={itemKeyExtractor(item, index)}
              onBeforeNavigate={onBeforeNavigate}
            />
            {/* The owner takes a post out right here, not only from Saved. */}
            {isOwnProfile && typeof item.tokenId === "number" && (
              <Pressable
                onPress={() => removeItem(item.tokenId as number)}
                disabled={removing === item.tokenId}
                accessibilityRole="button"
                accessibilityLabel={t("bookmarks.playlist.remove")}
                hitSlop={6}
                style={styles.removeRow}
              >
                {removing === item.tokenId ? (
                  <ActivityIndicator size="small" color="#A1A1AA" />
                ) : (
                  <Icon name="X" size={14} color="#A1A1AA" />
                )}
                <Text style={styles.removeText}>{t("bookmarks.playlist.remove")}</Text>
              </Pressable>
            )}
          </View>
        )}
        ListHeaderComponent={header}
        contentContainerStyle={{ paddingHorizontal: 8, paddingTop: 8, paddingBottom: 80 }}
        windowSize={7}
        maxToRenderPerBatch={4}
        initialNumToRender={4}
        onScroll={onScroll}
        scrollEventThrottle={16}
        viewabilityConfig={viewabilityConfig}
        onViewableItemsChanged={onViewableItemsChanged}
        onEndReached={() => { if (page.hasNextPage && !page.isFetching) void page.fetchNextPage(); }}
        onEndReachedThreshold={0.6}
        ListFooterComponent={
          loadingMore ? (
            <View style={{ alignItems: "center", paddingVertical: 16 }}>
              <ActivityIndicator color="#fff" />
            </View>
          ) : null
        }
        showsVerticalScrollIndicator={false}
      />
      {picker}
      </>
    );
  }

  // ── Playlist grid ──────────────────────────────────────────────────────
  if (loading || (pendingId && !error)) {
    return (
      <PaneAnimatedScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false}>
        {listHeader}
        <View style={styles.center}><ActivityIndicator color="#fff" /></View>
      </PaneAnimatedScrollView>
    );
  }

  if (error) {
    return (
      <PaneAnimatedScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false}>
        {listHeader}
        <View style={[styles.center, { paddingHorizontal: 24, gap: 12 }]}>
          <Icon name="WifiOff" size={48} color="#808089" />
          <Text style={styles.errorText}>{error.message || t("savedPosts.fetchFoldersFailed")}</Text>
          <Pressable onPress={() => void load()} hitSlop={8} style={styles.retryBtn} accessibilityRole="button">
            <Text style={styles.retryText}>{t("common.retry")}</Text>
          </Pressable>
        </View>
      </PaneAnimatedScrollView>
    );
  }

  const gridHeader = (
    <View>
      <ProfileHeaderBleed side={8} top={8}>{listHeader}</ProfileHeaderBleed>
      {isOwnProfile && (
        <View style={styles.createRow}>
          {editing ? (
            <>
              <TextInput
                autoFocus
                value={name}
                maxLength={50}
                editable={!creating}
                onChangeText={setName}
                placeholder={t("bookmarks.playlist.name", { defaultValue: "Playlist name" })}
                placeholderTextColor="#A1A1AA"
                style={styles.nameInput}
                onSubmitEditing={createPlaylist}
              />
              <Text style={styles.openDesc}>{t("bookmarks.playlist.makePublicHint")}</Text>
              <Pressable style={styles.retryBtn} onPress={createPlaylist} disabled={!name.trim() || creating} accessibilityRole="button">
                {creating ? <ActivityIndicator /> : <Text style={styles.retryText}>{t("bookmarks.playlist.create", { defaultValue: "Create playlist" })}</Text>}
              </Pressable>
              <Pressable onPress={() => setEditing(false)} disabled={creating} accessibilityRole="button">
                <Text style={styles.errorText}>{t("common.cancel")}</Text>
              </Pressable>
            </>
          ) : (
            <Pressable style={styles.retryBtn} onPress={() => setEditing(true)} accessibilityRole="button">
              <Text style={styles.retryText}>{t("bookmarks.playlist.new", { defaultValue: "New playlist" })}</Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );

  if (playlists.length === 0) {
    return (
      <PaneAnimatedScrollView onScroll={onScroll} scrollEventThrottle={16} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.openPad}>
        {gridHeader}
        {isOwnProfile && !editing && (
          <Pressable
            onPress={() => {
              onBeforeNavigate?.();
              navigation.navigate(ScreenNames.MyLibrary, { initialTab: "folders" });
            }}
            accessibilityRole="button"
            style={styles.createRow}
          >
            <Text style={styles.errorText}>{t("bookmarks.playlist.openBookmarks")}</Text>
          </Pressable>
        )}
        {!isOwnProfile && <ProfileEmptyState kind="playlists" title={t("profile.tabPlaylists")} subtitle={t("bookmarks.playlist.emptyVisitor")} />}
      </PaneAnimatedScrollView>
    );
  }

  return (
    <PaneAnimatedFlatList
      ref={listRef}
      data={playlists}
      keyExtractor={(item) => item.id}
      renderItem={renderPlaylistCard}
      numColumns={2}
      columnWrapperStyle={styles.row}
      ListHeaderComponent={gridHeader}
      keyboardShouldPersistTaps="handled"
      contentContainerStyle={{ paddingHorizontal: 8, paddingTop: 8, paddingBottom: 80 }}
      onScroll={onScroll}
      scrollEventThrottle={16}
      showsVerticalScrollIndicator={false}
    />
  );
};

const styles = StyleSheet.create({
  createRow: { padding: 12, gap: 10 },
  nameInput: { color: "#fff", fontSize: 16, padding: 12, borderWidth: 1, borderRadius: 12, borderColor: "rgba(255,255,255,0.3)" },
  removeRow: { flexDirection: "row", alignItems: "center", alignSelf: "flex-end", gap: 6, paddingHorizontal: 10, paddingVertical: 6, marginTop: -4, marginBottom: 8 },
  removeText: { color: "#A1A1AA", fontSize: 12, fontWeight: "500" },
  center: { alignItems: "center", justifyContent: "center", paddingVertical: 40 },
  row: { gap: 12, marginBottom: 12 },
  card: {
    flex: 1,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    backgroundColor: "rgba(255,255,255,0.03)",
    overflow: "hidden",
  },
  cover: { width: "100%", aspectRatio: 16 / 9, backgroundColor: "#27272A" },
  coverFallback: { flex: 1, alignItems: "center", justifyContent: "center" },
  countPill: {
    position: "absolute",
    right: 8,
    bottom: 8,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    backgroundColor: "rgba(0,0,0,0.7)",
  },
  countText: { color: "#FFFFFF", fontSize: 11, fontWeight: "500" },
  cardBody: { padding: 10 },
  cardTitle: { color: "#F9FBFF", fontSize: 14, fontWeight: "700" },
  cardDesc: { color: "#A6A9AC", fontSize: 12, marginTop: 2 },
  backRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 4,
    paddingVertical: 10,
  },
  backBtn: { padding: 6, borderRadius: 10 },
  openTitle: { color: "#F9FBFF", fontSize: 16, fontWeight: "700" },
  openDesc: { color: "#8B8D90", fontSize: 12, marginTop: 1 },
  openCount: { color: "#8B8D90", fontSize: 12 },
  errorText: { color: "#A6A9AC", fontSize: 14, textAlign: "center" },
  retryBtn: {
    height: 40,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.30)",
    borderRadius: 12,
    paddingHorizontal: 16,
    justifyContent: "center",
    alignItems: "center",
  },
  retryText: { color: "#FFFFFF", fontSize: 14, fontWeight: "500" },
  addRow: { flexDirection: "row", gap: 8, marginHorizontal: 8, marginBottom: 8 },
  addBtn: { flex: 1 },
  openPad: { paddingHorizontal: 8, paddingTop: 8 },
});

// Memoised: the tabs component re-renders while you scroll (its tab bar pins
// and unpins); that should not rebuild this tab and its list.
export default React.memo(PlaylistsRoute);
