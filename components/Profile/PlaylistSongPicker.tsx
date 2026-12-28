import React, { useState } from "react";
import LoadErrorState from "../ui/LoadErrorState";
import { View, Text, TextInput, Pressable, FlatList, ActivityIndicator, StyleSheet } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import GlassModal from "../ui/GlassModal";
import { GlowTabs } from "../ui/GlowTabs";
import Icon from "../ui/Icon";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { searchPlaylistSongs, type PlaylistSong } from "../../libs/music-search";
import { addItemToFolder } from "../../services/bookmark.service";
import { getImageUrl } from "../../libs/misc";
import { toastError } from "../../libs/toast";
import PageContentSkeleton from "../common/PageContentSkeleton";
import SheetEmpty from "../ui/SheetEmpty";

type Scope = "all" | "mine";

/**
 * Adds songs already on Riftn to a playlist: audio posts and music videos,
 * the owner's own or anyone's, searched by title, description or creator.
 */
export default function PlaylistSongPicker({ visible, playlistId, address, onClose, onAdded }: {
  visible: boolean;
  playlistId: string;
  address: string;
  onClose: () => void;
  onAdded: () => void;
}) {
  const { t } = useTranslation();
  const [scope, setScope] = useState<Scope>("all");
  const [search, setSearch] = useState("");
  const query = useDebouncedValue(search.trim(), 300);
  const minter = scope === "mine" ? address.toLowerCase() : undefined;
  const results = useQuery({
    queryKey: ["playlist-song-picker", scope, minter, query],
    queryFn: () => searchPlaylistSongs(query, minter, address),
    enabled: visible,
    staleTime: 60_000,
  });
  const [added, setAdded] = useState<Set<string>>(() => new Set());
  const [adding, setAdding] = useState<string | null>(null);

  const add = async (id: string) => {
    if (added.has(id) || adding) return;
    setAdding(id);
    try {
      await addItemToFolder(playlistId, Number(id));
      setAdded(prev => new Set(prev).add(id));
      onAdded();
    } catch {
      toastError(t("bookmarks.playlist.addFailed", { defaultValue: "Could not add that song. Try again." }));
    } finally {
      setAdding(null);
    }
  };

  const items = results.data ?? [];
  const renderItem = ({ item }: { item: PlaylistSong }) => {
    const id = String(item.tokenId ?? item.id);
    const done = added.has(id);
    const cover = item.imageUrl || item.thumbnailUrl ? getImageUrl(String(item.imageUrl || item.thumbnailUrl), 88) : "";
    return (
      <Pressable
        onPress={() => void add(id)}
        disabled={done || adding === id}
        accessibilityRole="button"
        accessibilityLabel={item.name}
        style={styles.row}
      >
        <View style={styles.cover}>
          {cover
            ? <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} contentFit="cover" />
            : <Icon name="Music" size={18} color="rgba(255,255,255,0.55)" />}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={styles.title} numberOfLines={1}>{item.name || t("copy.f59ab8d1331b", { defaultValue: "Untitled" })}</Text>
          <Text style={styles.sub} numberOfLines={1}>
            {(item.minterDisplayName || item.mintername || "") + " · " + (item.songKind === "song"
              ? t("bookmarks.playlist.kindSong", { defaultValue: "Song" })
              : t("bookmarks.playlist.kindVideo", { defaultValue: "Music video" }))}
          </Text>
        </View>
        <View style={styles.addCircle}>
          {adding === id ? <ActivityIndicator size="small" color="#fff" />
            : <Icon name={done ? "Check" : "Plus"} size={16} color="#fff" />}
        </View>
      </Pressable>
    );
  };

  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" maxHeight="88%" panelHeight="88%">
      <View style={styles.sheet} testID="playlist-song-picker">
        <Text style={styles.heading}>{t("bookmarks.playlist.fromRiftnTitle", { defaultValue: "Add songs from Riftn" })}</Text>
        <GlowTabs<Scope>
          tabs={[
            { id: "all", label: t("bookmarks.playlist.scopeAll", { defaultValue: "Everyone" }) },
            { id: "mine", label: t("bookmarks.playlist.scopeMine", { defaultValue: "My posts" }) },
          ]}
          value={scope}
          onChange={setScope}
        />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder={t("bookmarks.playlist.searchSongs", { defaultValue: "Search songs, music videos or artists" })}
          placeholderTextColor="rgba(255,255,255,0.45)"
          autoCorrect={false}
          style={styles.input}
        />
        {results.isFetching && !items.length ? (
          <PageContentSkeleton section count={6} style={{ paddingHorizontal: 0, paddingVertical: 12 }} />
        ) : results.isLoadingError ? (
          <LoadErrorState compact onRetry={results.refetch} />
        ) : !items.length ? (
          <SheetEmpty icon="audio" text={t("bookmarks.playlist.noSongs", { defaultValue: "No songs or music videos found." })} />
        ) : (
          <FlatList
            data={items}
            keyExtractor={item => String(item.tokenId ?? item.id)}
            renderItem={renderItem}
            keyboardShouldPersistTaps="handled"
            style={{ flex: 1 }}
          />
        )}
      </View>
    </GlassModal>
  );
}

const styles = StyleSheet.create({
  sheet: { flex: 1, paddingHorizontal: 16, paddingTop: 16, gap: 10 },
  heading: { color: "#F9FBFF", fontSize: 18, fontWeight: "600" },
  input: {
    color: "#F9FBFF", borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.05)", borderWidth: 1, borderRadius: 12,
    paddingHorizontal: 12, height: 42, fontSize: 14,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  cover: {
    width: 44, height: 44, borderRadius: 9, overflow: "hidden",
    backgroundColor: "rgba(255,255,255,0.08)", alignItems: "center", justifyContent: "center",
  },
  title: { color: "#F9FBFF", fontSize: 14, fontWeight: "500" },
  sub: { color: "rgba(255,255,255,0.6)", fontSize: 12 },
  addCircle: {
    width: 32, height: 32, borderRadius: 16, borderWidth: 1, borderColor: "rgba(255,255,255,0.2)",
    alignItems: "center", justifyContent: "center",
  },
});
