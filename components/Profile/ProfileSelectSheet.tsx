import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import { deletePost } from "../../services/nft.service";
import { markPostDeleted } from "../../libs/deleted-posts-store";
import { deletePosts, togglePost } from "../../libs/post-selection";
import { toastError, toastSuccess } from "../../libs/toast";
import { loadArrangeRows, type ArrangeRow } from "./ProfileArrangeSheet";

/**
 * Where a creator ticks several of their own posts and deletes them in one go.
 * The app's side of web's `ProfileSelectSheet`: the same grid as "Arrange
 * posts", tap to tick, Select all, and Delete asks once. A post people own
 * fractions of can't be deleted and stays ticked.
 */

const COLUMNS = 3;
const GAP = 6;
const SIDE = 12;
/** Far more than the arrange sheet: clearing out an old channel is the point here. */
const SELECT_LIMIT = 2000;
/** The confirm button lands where Delete was, so a double tap must not reach it. */
const DOUBLE_TAP_MS = 500;

interface TileProps {
  row: ArrangeRow;
  size: number;
  on: boolean;
  label: string;
  onPress: (id: number) => void;
}

const SelectTile = React.memo(function SelectTile({ row, size, on, label, onPress }: TileProps) {
  return (
    <Pressable
      onPress={() => onPress(row.tokenId)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={label}
      style={{ width: size, height: size }}
    >
      <View style={styles.cell} className={on ? "border-2 border-white" : "border-2 border-transparent"}>
        <View style={styles.tile} className="bg-white/10">
          {row.image
            ? <Image source={{ uri: row.image }} style={[StyleSheet.absoluteFill, on && styles.dimmed]} contentFit="cover" recyclingKey={String(row.tokenId)} />
            : <Text numberOfLines={4} style={styles.tileText} className="text-white text-xs">{label}</Text>}
          {!!row.image && !!label && (
            <View style={styles.caption}><Text numberOfLines={1} style={styles.captionText}>{label}</Text></View>
          )}
          <View style={[styles.tick, on && styles.tickOn]}>
            {on && <Icon name="Check" size={14} color="hsla(240, 8%, 7%, 1)" />}
          </View>
        </View>
      </View>
    </Pressable>
  );
});

interface ProfileSelectSheetProps {
  visible: boolean;
  onClose: () => void;
  /** The creator's wallet address. */
  address: string;
  /** Screenshots: show these rows and delete nothing. */
  preview?: ArrangeRow[];
}

const ProfileSelectSheet: React.FC<ProfileSelectSheetProps> = ({ visible, onClose, address, preview }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [rows, setRows] = useState<ArrangeRow[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [asking, setAsking] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const askedAt = useRef(0);
  const deleting = progress !== null;
  const { width, height } = useWindowDimensions();
  const tile = Math.floor((Math.min(width, 520) - SIDE * 2 - GAP * (COLUMNS - 1)) / COLUMNS);

  useEffect(() => {
    if (!visible) return;
    if (preview) { setRows(preview); setState("ready"); return; }
    if (!address) return;
    let live = true;
    setState("loading");
    loadArrangeRows(address, { limit: SELECT_LIMIT, onPage: (loaded) => { if (live) setRows(loaded); } })
      .then((loaded) => { if (live) { setRows(loaded); setState("ready"); } })
      .catch(() => { if (live) setState("failed"); });
    return () => { live = false; };
  }, [visible, address, preview]);

  const order = useMemo(() => rows.map((row) => row.tokenId), [rows]);
  const chosen = selected.size;
  const allChosen = rows.length > 0 && chosen === rows.length;
  const canSelectAll = !deleting && state === "ready" && rows.length > 0;
  const canDelete = !deleting && chosen > 0;

  const tap = useCallback((id: number) => {
    setSelected((current) => togglePost(current, id));
    setAsking(false);
  }, []);
  const toggleAll = () => {
    setSelected(allChosen ? new Set() : new Set(order));
    setAsking(false);
  };
  const ask = () => { askedAt.current = Date.now(); setAsking(true); };

  const remove = async () => {
    if (deleting || Date.now() - askedAt.current < DOUBLE_TAP_MS) return;
    if (preview) { onClose(); return; }
    setProgress(0);
    const result = await deletePosts(
      order.filter((id) => selected.has(id)),
      async (id) => {
        await deletePost(id);
        await markPostDeleted(id);
      },
      (error) => (error as { code?: string })?.code === "FRACTION_HOLDERS",
      setProgress,
    );
    if (result.deleted.length) {
      for (const key of ["fraction-portfolio", "infinite-feed", "profile-images"]) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
      const gone = new Set(result.deleted);
      setRows((current) => current.filter((row) => !gone.has(row.tokenId)));
      toastSuccess(t("profile.select.done", "Posts deleted"));
    }
    if (result.held.length) toastError(t("profile.select.held", "People own fractions of some posts, so those can't be deleted."));
    if (result.failed.length) toastError(t("profile.select.failed", "Some posts could not be deleted. Please try again."));
    setProgress(null);
    setAsking(false);
    setSelected(new Set([...result.held, ...result.failed]));
    if (!result.held.length && !result.failed.length) onClose();
  };

  const untitled = t("profile.post", "Post");
  const deleteLabel = deleting
    ? t("profile.select.deleting", { defaultValue: "Deleting {{done}} of {{total}}", done: progress, total: chosen })
    : chosen === 0
      ? t("common.delete", "Delete")
      : t("profile.select.delete", { defaultValue: "Delete {{total}}", total: chosen });

  return (
    <GlassModal surface="theme" visible={visible} onClose={onClose} presentation="bottom" maxHeight="88%" dismissible={!deleting}>
      <View className="px-3 pb-5 pt-2" style={styles.sheet}>
        <Text className="text-white text-lg font-semibold px-1">{t("profile.select.title", "Your posts")}</Text>
        <Text className="text-white/80 text-[13px] px-1 mt-1">{t("profile.select.hint", "Tap the posts you want to delete.")}</Text>
        <View style={styles.selectRow}>
          <Text className="text-white text-sm font-semibold px-1" style={styles.number}>
            {t("profile.select.chosen", { defaultValue: "{{total}} selected", total: chosen })}
          </Text>
          <Pressable onPress={toggleAll} disabled={!canSelectAll} accessibilityRole="button" style={[styles.link, !canSelectAll && styles.disabled]}>
            <Text className="text-white text-sm font-semibold px-1">
              {allChosen ? t("profile.select.none", "Clear all") : t("profile.select.all", "Select all")}
            </Text>
          </Pressable>
        </View>
        {state === "failed" && <Text className="text-white/80 text-sm text-center" style={styles.note}>{t("profile.arrange.loadFailed", "Could not load your posts. Close this and try again.")}</Text>}
        {state === "ready" && rows.length === 0 && <Text className="text-white/80 text-sm text-center" style={styles.note}>{t("profile.select.empty", "You have no posts yet.")}</Text>}
        {state === "loading" && rows.length === 0 && <View style={styles.note}><ActivityIndicator color="#FFFFFF" /></View>}
        {rows.length > 0 && (
          <FlatList
            data={rows}
            extraData={selected}
            keyExtractor={(row) => String(row.tokenId)}
            numColumns={COLUMNS}
            columnWrapperStyle={styles.gridRow}
            contentContainerStyle={styles.grid}
            style={{ height: Math.min(Math.ceil(rows.length / COLUMNS) * (tile + GAP) + 16, height * 0.56), flexGrow: 0 }}
            pointerEvents={deleting ? "none" : "auto"}
            showsVerticalScrollIndicator={false}
            bounces={false}
            getItemLayout={(_, index) => ({ length: tile + GAP, offset: (tile + GAP) * index, index })}
            renderItem={({ item }) => (
              <SelectTile row={item} size={tile} on={selected.has(item.tokenId)} label={item.title || untitled} onPress={tap} />
            )}
          />
        )}
        {asking && !deleting && (
          <Text accessibilityLiveRegion="polite" className="text-white text-sm font-semibold text-center pt-2.5">
            {t("profile.select.confirm", "Delete the selected posts? This can't be undone.")}
          </Text>
        )}
        <View style={styles.actions}>
          <Pressable
            onPress={() => (asking ? setAsking(false) : onClose())}
            disabled={deleting}
            accessibilityRole="button"
            className="border border-white/15 rounded-2xl items-center justify-center px-4"
            style={[styles.button, deleting && styles.disabled]}
          >
            <Text className="text-white text-sm font-semibold" numberOfLines={1}>
              {asking ? t("profile.select.keep", "Keep them") : t("common.cancel", "Cancel")}
            </Text>
          </Pressable>
          <Pressable
            onPress={asking ? remove : ask}
            disabled={!canDelete}
            accessibilityRole="button"
            accessibilityState={{ busy: deleting, disabled: !canDelete }}
            style={[styles.button, styles.buttonMain, !canDelete && !deleting && styles.disabled]}
          >
            <View style={styles.deleteFill}>
              <Text style={styles.deleteText} numberOfLines={1}>{deleteLabel}</Text>
            </View>
          </Pressable>
        </View>
      </View>
    </GlassModal>
  );
};

const styles = StyleSheet.create({
  sheet: { maxHeight: "100%" },
  selectRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  link: { minHeight: 44, justifyContent: "center" },
  number: { fontVariant: ["tabular-nums"] },
  grid: { paddingBottom: 12 },
  gridRow: { gap: GAP, marginBottom: GAP },
  cell: { flex: 1, borderRadius: 16, padding: 1 },
  tile: { flex: 1, borderRadius: 13, overflow: "hidden" },
  dimmed: { opacity: 0.72 },
  tileText: { position: "absolute", top: 32, left: 8, right: 8, lineHeight: 16 },
  tick: { position: "absolute", top: 5, right: 5, width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: "hsla(0, 0%, 100%, 1)", alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.4)" },
  tickOn: { backgroundColor: "hsla(0, 0%, 100%, 1)", borderColor: "rgba(0,0,0,0.35)", borderWidth: 1 },
  caption: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 6, paddingTop: 10, paddingBottom: 5, backgroundColor: "rgba(0,0,0,0.45)" },
  captionText: { color: "#FFFFFF", fontSize: 11 },
  note: { paddingVertical: 28 },
  actions: { flexDirection: "row", gap: 8, paddingTop: 10 },
  button: { height: 44 },
  buttonMain: { flex: 1 },
  deleteFill: { flex: 1, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "#dc2626" },
  deleteText: { color: "hsla(0, 0%, 100%, 1)", fontSize: 14, fontWeight: "600", fontVariant: ["tabular-nums"] },
  disabled: { opacity: 0.45 },
});

export default ProfileSelectSheet;
