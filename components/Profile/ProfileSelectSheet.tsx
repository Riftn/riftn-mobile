import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import LoadErrorState from "../ui/LoadErrorState";
import { FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import PageContentSkeleton from "../common/PageContentSkeleton";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import { useQueryClient } from "@tanstack/react-query";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import { deletePost, togglePostVisibility } from "../../services/nft.service";
import { markPostDeleted } from "../../libs/deleted-posts-store";
import { runOnPosts, togglePost, visibilityChange } from "../../libs/post-selection";
import { toastError, toastSuccess } from "../../libs/toast";
import { loadArrangeRows, type ArrangeRow } from "./ProfileArrangeSheet";
import SheetEmpty from "../ui/SheetEmpty";

/**
 * Where a creator ticks several of their own posts and hides or deletes them in
 * one go.
 * The app's side of web's `ProfileSelectSheet`: the same grid as "Arrange
 * posts", tap to tick, Select all. Hide takes them off everyone else's screen
 * and can be undone here (Show), so it doesn't ask; Delete asks once. A post
 * people own fractions of can't be deleted and stays ticked, ready to be hidden.
 */

const COLUMNS = 3;
const GAP = 6;
const SIDE = 12;
/** Far more than the arrange sheet: clearing out an old channel is the point here. */
const SELECT_LIMIT = 2000;
/** The confirm button lands where Delete was, so a double tap must not reach it. */
const DOUBLE_TAP_MS = 500;
/** Every list that shows the creator's own posts. */
const POST_LISTS = ["fraction-portfolio", "infinite-feed", "profile-images"];

interface TileProps {
  row: ArrangeRow;
  size: number;
  on: boolean;
  label: string;
  /** Set when the creator has hidden this post. */
  hiddenLabel?: string;
  onPress: (id: number) => void;
}

const SelectTile = React.memo(function SelectTile({ row, size, on, label, hiddenLabel, onPress }: TileProps) {
  return (
    <Pressable
      onPress={() => onPress(row.tokenId)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: on }}
      accessibilityLabel={hiddenLabel ? `${label}, ${hiddenLabel}` : label}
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
          {!!hiddenLabel && <View style={styles.hidden}><Icon name="EyeOff" size={13} color="#FFFFFF" /></View>}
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
  /** Screenshots: show these rows and change nothing. */
  preview?: ArrangeRow[];
}

const ProfileSelectSheet: React.FC<ProfileSelectSheetProps> = ({ visible, onClose, address, preview }) => {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [rows, setRows] = useState<ArrangeRow[]>([]);
  const [state, setState] = useState<"loading" | "ready" | "failed">("loading");
  const [attempt, setAttempt] = useState(0);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const [asking, setAsking] = useState(false);
  const [working, setWorking] = useState<{ on: "hide" | "show" | "delete"; done: number; total: number } | null>(null);
  const askedAt = useRef(0);
  const busy = working !== null;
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
  }, [visible, address, preview, attempt]);

  const order = useMemo(() => rows.map((row) => row.tokenId), [rows]);
  const chosen = selected.size;
  const allChosen = rows.length > 0 && chosen === rows.length;
  const change = useMemo(() => visibilityChange(rows, selected), [rows, selected]);
  const canSelectAll = !busy && state === "ready" && rows.length > 0;
  const canDelete = !busy && chosen > 0;

  const tap = useCallback((id: number) => {
    setSelected((current) => togglePost(current, id));
    setAsking(false);
  }, []);
  const toggleAll = () => {
    setSelected(allChosen ? new Set() : new Set(order));
    setAsking(false);
  };
  const ask = () => { askedAt.current = Date.now(); setAsking(true); };

  const refreshLists = () => {
    for (const key of POST_LISTS) void queryClient.invalidateQueries({ queryKey: [key] });
  };

  const setHidden = async () => {
    if (busy || change.ids.length === 0) return;
    if (preview) { onClose(); return; }
    const { hide, ids } = change;
    const on = hide ? "hide" as const : "show" as const;
    setWorking({ on, done: 0, total: ids.length });
    const result = await runOnPosts(
      ids,
      (id) => togglePostVisibility(id, hide),
      undefined,
      (done) => setWorking({ on, done, total: ids.length }),
    );
    if (result.done.length) {
      refreshLists();
      const changed = new Set(result.done);
      setRows((current) => current.map((row) => (changed.has(row.tokenId) ? { ...row, hidden: hide } : row)));
      toastSuccess(hide
        ? t("profile.select.hidden", "Posts hidden. Only you can see them now.")
        : t("profile.select.shown", "Everyone can see these posts again"));
    }
    if (result.failed.length) toastError(t("profile.select.changeFailed", "Some posts could not be changed. Try again."));
    setWorking(null);
    setSelected(new Set(result.failed));
  };

  const remove = async () => {
    if (busy || Date.now() - askedAt.current < DOUBLE_TAP_MS) return;
    if (preview) { onClose(); return; }
    const ids = order.filter((id) => selected.has(id));
    setWorking({ on: "delete", done: 0, total: ids.length });
    const result = await runOnPosts(
      ids,
      async (id) => {
        await deletePost(id);
        await markPostDeleted(id);
      },
      (error) => (error as { code?: string })?.code === "FRACTION_HOLDERS",
      (done) => setWorking({ on: "delete", done, total: ids.length }),
    );
    if (result.done.length) {
      refreshLists();
      const gone = new Set(result.done);
      setRows((current) => current.filter((row) => !gone.has(row.tokenId)));
      toastSuccess(t("profile.select.done", "Posts deleted"));
    }
    if (result.held.length) toastError(t("profile.select.held", "People own fractions of some posts, so those can't be deleted. You can hide them instead."));
    if (result.failed.length) toastError(t("profile.select.failed", "Some posts could not be deleted. Try again."));
    setWorking(null);
    setAsking(false);
    setSelected(new Set([...result.held, ...result.failed]));
    if (!result.held.length && !result.failed.length) onClose();
  };

  const untitled = t("profile.post", "Post");
  const hideLabel = working
    ? working.on === "show"
      ? t("profile.select.showing", { defaultValue: "Showing {{done}} of {{total}}", done: working.done, total: working.total })
      : t("profile.select.hiding", { defaultValue: "Hiding {{done}} of {{total}}", done: working.done, total: working.total })
    : change.ids.length === 0
      ? t("profile.select.hide", "Hide")
      : change.hide
        ? t("profile.select.hideCount", { defaultValue: "Hide {{total}}", total: change.ids.length })
        : t("profile.select.showCount", { defaultValue: "Show {{total}}", total: change.ids.length });
  const canHide = !busy && change.ids.length > 0;
  const deleteLabel = working
    ? t("profile.select.deleting", { defaultValue: "Deleting {{done}} of {{total}}", done: working.done, total: working.total })
    : chosen === 0
      ? t("common.delete", "Delete")
      : t("profile.select.delete", { defaultValue: "Delete {{total}}", total: chosen });

  const nothing = state === "ready" && rows.length === 0;

  return (
    <GlassModal surface="theme" visible={visible} onClose={onClose} presentation="bottom" maxHeight="88%" dismissible={!busy}>
      <View className="px-3 pb-5 pt-2" style={styles.sheet}>
        <Text className="text-white text-lg font-semibold px-1">{t("profile.select.title", "Your posts")}</Text>
        {!nothing && <Text className="text-white/80 text-[13px] px-1 mt-1">{t("profile.select.hint", "Tap posts to hide or delete them.")}</Text>}
        {!nothing && <View style={styles.selectRow}>
          <Text className="text-white text-sm font-semibold px-1" style={styles.number}>
            {t("profile.select.chosen", { defaultValue: "{{total}} selected", total: chosen })}
          </Text>
          <Pressable onPress={toggleAll} disabled={!canSelectAll} accessibilityRole="button" style={[styles.link, !canSelectAll && styles.disabled]}>
            <Text className="text-white text-sm font-semibold px-1">
              {allChosen ? t("profile.select.none", "Clear all") : t("profile.select.all", "Select all")}
            </Text>
          </Pressable>
        </View>}
        {state === "failed" && <LoadErrorState compact onRetry={() => setAttempt((n) => n + 1)} />}
        {nothing && <SheetEmpty icon="posts" text={t("profile.select.empty", "You have no posts yet.")} />}
        {state === "loading" && rows.length === 0 && <PageContentSkeleton section shape="grid" count={9} style={{ paddingHorizontal: 0, paddingBottom: 12 }} />}
        {rows.length > 0 && (
          <FlatList
            data={rows}
            extraData={selected}
            keyExtractor={(row) => String(row.tokenId)}
            numColumns={COLUMNS}
            columnWrapperStyle={styles.gridRow}
            contentContainerStyle={styles.grid}
            style={{ height: Math.min(Math.ceil(rows.length / COLUMNS) * (tile + GAP) + 16, height * 0.56), flexGrow: 0 }}
            pointerEvents={busy ? "none" : "auto"}
            showsVerticalScrollIndicator={false}
            bounces={false}
            getItemLayout={(_, index) => ({ length: tile + GAP, offset: (tile + GAP) * index, index })}
            renderItem={({ item }) => (
              <SelectTile row={item} size={tile} on={selected.has(item.tokenId)} label={item.title || untitled}
                hiddenLabel={item.hidden ? t("profile.select.hiddenTag", "Hidden") : undefined} onPress={tap} />
            )}
          />
        )}
        {asking && !busy && (
          <Text accessibilityLiveRegion="polite" className="text-white text-sm font-semibold text-center pt-2.5">
            {t("profile.select.confirm", "Delete the selected posts? This can't be undone.")}
          </Text>
        )}
        {!nothing && <View style={styles.actions}>
          <Pressable
            onPress={() => (asking ? setAsking(false) : onClose())}
            disabled={busy}
            accessibilityRole="button"
            className="border border-white/15 rounded-2xl items-center justify-center px-4"
            style={[styles.button, busy && styles.disabled]}
          >
            <Text className="text-white text-sm font-semibold" numberOfLines={1}>
              {asking ? t("profile.select.keep", "Keep them") : t("common.cancel", "Cancel")}
            </Text>
          </Pressable>
          {!asking && working?.on !== "delete" && (
            <Pressable
              onPress={setHidden}
              disabled={!canHide}
              accessibilityRole="button"
              accessibilityState={{ busy, disabled: !canHide }}
              style={[styles.button, styles.buttonMain, !canHide && !busy && styles.disabled]}
            >
              <View style={styles.hideFill} className="bg-white/15">
                <Text className="text-white text-sm font-semibold px-2" style={styles.number} numberOfLines={1}>{hideLabel}</Text>
              </View>
            </Pressable>
          )}
          {(!working || working.on === "delete") && <Pressable
            onPress={asking ? remove : ask}
            disabled={!canDelete}
            accessibilityRole="button"
            accessibilityState={{ busy, disabled: !canDelete }}
            style={[styles.button, styles.buttonMain, !canDelete && !busy && styles.disabled]}
          >
            <View style={styles.deleteFill}>
              <Text style={styles.deleteText} numberOfLines={1}>{deleteLabel}</Text>
            </View>
          </Pressable>}
        </View>}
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
  hidden: { position: "absolute", top: 5, left: 5, width: 24, height: 24, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.6)" },
  tickOn: { backgroundColor: "hsla(0, 0%, 100%, 1)", borderColor: "rgba(0,0,0,0.35)", borderWidth: 1 },
  caption: { position: "absolute", left: 0, right: 0, bottom: 0, paddingHorizontal: 6, paddingTop: 10, paddingBottom: 5, backgroundColor: "rgba(0,0,0,0.45)" },
  captionText: { color: "#FFFFFF", fontSize: 11 },
  actions: { flexDirection: "row", gap: 8, paddingTop: 10 },
  button: { height: 44 },
  buttonMain: { flex: 1 },
  hideFill: { flex: 1, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  deleteFill: { flex: 1, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "#dc2626" },
  deleteText: { color: "hsla(0, 0%, 100%, 1)", fontSize: 14, fontWeight: "600", fontVariant: ["tabular-nums"] },
  disabled: { opacity: 0.45 },
});

export default ProfileSelectSheet;
