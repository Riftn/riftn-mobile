import React, { useMemo, useState } from "react";
import { FlatList, Image, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import type { ThemeColors } from "../../theme/colors";
import { formatCount } from "../../libs/format-count";
import { filterPins, type PinsFilter, type PinsPanelItem } from "../../libs/community-pins";
import { storageImageSource } from "../../libs/cdnImage";

/*
 * Every pinned message of a group chat, as a bottom sheet. Search and a type
 * filter narrow it; a tap jumps to the message (older history loads first).
 * Shows only what the server returns today: pin titles, types, expiry,
 * private saves and read state have no server field yet and are not faked.
 */
export function CommunityPinsSheet({ visible, onClose, items, colors, onJump }: {
  visible: boolean;
  onClose: () => void;
  items: PinsPanelItem[];
  colors: Pick<ThemeColors, "card" | "cardForeground" | "border" | "accent" | "accentForeground" | "mutedForeground" | "background">;
  onJump: (id: string) => void;
}) {
  const { t, i18n } = useTranslation();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<PinsFilter>("all");
  const shown = useMemo(() => filterPins(items, query, filter), [items, query, filter]);
  const filters: { key: PinsFilter; label: string }[] = [
    { key: "all", label: t("common.all", { defaultValue: "All" }) },
    { key: "text", label: t("communities.chatPanel.pinsText", { defaultValue: "Text" }) },
    { key: "media", label: t("communities.chatPanel.pinsMedia", { defaultValue: "Media" }) },
    { key: "links", label: t("communities.chatPanel.pinsLinks", { defaultValue: "Links" }) },
  ];
  const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString(i18n.language, { dateStyle: "medium", timeStyle: "short" }) : "");

  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" maxHeight="80%" panelHeight="80%" surface="solid">
      <View testID="community-pins-sheet" style={[styles.root, { backgroundColor: colors.card }]}>
        <Text style={[styles.title, { color: colors.cardForeground }]}>
          {t("communities.chatPanel.pinnedMessages", { defaultValue: "Pinned messages" })} · {items.length}
        </Text>
        <TextInput
          testID="pins-search"
          value={query}
          onChangeText={setQuery}
          placeholder={t("communities.chatPanel.searchPins", { defaultValue: "Search pins" })}
          placeholderTextColor={colors.mutedForeground}
          style={[styles.search, { borderColor: colors.border, color: colors.cardForeground, backgroundColor: colors.background }]}
        />
        <View style={styles.filters}>
          {filters.map((f) => {
            const on = filter === f.key;
            return (
              <Pressable key={f.key} testID={`pins-filter-${f.key}`} onPress={() => setFilter(f.key)} accessibilityState={{ selected: on }}
                style={[styles.chip, { borderColor: on ? colors.accent : colors.border, backgroundColor: on ? colors.accent : "transparent" }]}>
                <Text style={{ fontSize: 12, color: on ? colors.accentForeground : colors.mutedForeground }}>{f.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <FlatList
          data={shown}
          keyExtractor={(p) => p.id}
          ListEmptyComponent={
            <Text testID="pins-empty" style={[styles.empty, { color: colors.mutedForeground }]}>
              {items.length ? t("communities.chatPanel.noPinMatches", { defaultValue: "No pins match" }) : t("communities.chatPanel.noPins", { defaultValue: "Nothing pinned yet" })}
            </Text>
          }
          renderItem={({ item: p }) => (
            <Pressable testID={`pin-item-${p.id}`} style={styles.row} onPress={() => { onJump(p.id); onClose(); }}>
              {p.image_url ? <Image source={storageImageSource(p.image_url, 48)} style={styles.thumb} /> : <Icon name="Pin" size={15} color={colors.accent} />}
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={[styles.name, { color: colors.cardForeground }]} numberOfLines={1}>{p.sender}</Text>
                <Text style={{ color: colors.mutedForeground, fontSize: 13 }} numberOfLines={3}>{p.preview}</Text>
                <Text style={{ color: colors.mutedForeground, fontSize: 11, marginTop: 2 }}>
                  {when(p.pinned_at)}
                  {p.reactionCount > 0 ? ` · ${formatCount(p.reactionCount)} ${t("communities.chatPanel.reactions", { defaultValue: "reactions" })}` : ""}
                </Text>
              </View>
            </Pressable>
          )}
        />
      </View>
    </GlassModal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 16, paddingTop: 14, gap: 10 },
  title: { fontSize: 16, fontWeight: "700" },
  search: { height: 38, borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, paddingHorizontal: 12, fontSize: 14 },
  filters: { flexDirection: "row", gap: 6 },
  chip: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 5 },
  row: { flexDirection: "row", alignItems: "flex-start", gap: 10, paddingVertical: 8 },
  thumb: { width: 48, height: 48, borderRadius: 8 },
  name: { fontSize: 14, fontWeight: "600" },
  empty: { textAlign: "center", paddingVertical: 32, fontSize: 14 },
});
