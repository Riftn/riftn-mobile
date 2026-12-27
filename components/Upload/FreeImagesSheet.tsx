import DraggableSheet, { SheetScrollView } from "../ui/DraggableSheet";
import LoadErrorState from "../ui/LoadErrorState";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, TouchableOpacity, View, useWindowDimensions } from "react-native";
import { Image } from "expo-image";
import * as FileSystem from "expo-file-system/legacy";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon from "../ui/Icon";
import { useAppTheme } from "../../context/ThemeContext";
import { SEARCH_INPUT_CLEAR, useSearchFieldMaterial } from "../../hooks/useSearchFieldMaterial";
import { searchFreeAssets, searchFreeCoverPhotos, type FreeAsset } from "../../libs/editor/freeAssets";
import { toastError } from "../../libs/toast";
import SheetModal from "../ui/SheetModal";
import { DrawerSurface } from "../ui/SheetGlass";
import KeyboardSpace, { useKeyedHeight } from "../ui/KeyboardSpace";

export interface FreeImagePick {
  uri: string;
  width: number;
  height: number;
  fileName: string;
  mimeType: string;
}

interface Props {
  visible: boolean;
  onClose: () => void;
  /** Starting search, usually the first words of the post. */
  initialQuery?: string;
  /** Article covers: the credit comes back as a markdown line for the body. */
  forArticleCover?: boolean;
  /** The downloaded photo plus its credit line when the owner asks for one. */
  onPick: (image: FreeImagePick, credit: string | null) => void;
}

const EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/gif": "gif" };
const SEARCH_INSET = 12;
const SEARCH_ICON_SIZE = 16;
const SEARCH_GAP = 8;

const assetKey = (a: FreeAsset) => a.id;
const GRID_CONTENT = { padding: 12 } as const;
const TILE = { flex: 1 / 3, aspectRatio: 1, padding: 4 } as const;
const TILE_FACE = { flex: 1, borderRadius: 12, overflow: "hidden", backgroundColor: "hsla(0,0%,50%,0.12)" } as const;
/** While a search runs: the same tiles, still empty, so the photos land in place. */
const WAITING = Array.from({ length: 12 }, (_, i) => ({ id: `waiting-${i}` }) as FreeAsset);
const waitingTile = () => <View style={TILE}><View style={TILE_FACE} /></View>;

// Memoised: typing in the search box re-renders the sheet, and should not
// re-render every thumbnail under it.
const FreeImageTile = React.memo(function FreeImageTile({ item, picking, onPick }: {
  item: FreeAsset;
  picking: string | null;
  onPick: (asset: FreeAsset) => void;
}) {
  return (
    <TouchableOpacity
      onPress={() => onPick(item)}
      disabled={!!picking}
      accessibilityRole="button"
      accessibilityLabel={item.title}
      style={[TILE, { opacity: picking && picking !== item.id ? 0.5 : 1 }]}
    >
      <View style={TILE_FACE}>
        <Image source={{ uri: item.thumbnailUrl }} style={{ flex: 1 }} contentFit="cover" />
        {picking === item.id && (
          <View style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center", backgroundColor: "hsla(0,0%,0%,0.5)" }}>
            <ActivityIndicator color="#fff" />
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
});

/**
 * Free photo search for a post: the same open library the editor uses, so a
 * picture can go next to a post without being in the phone's gallery first.
 */
export default function FreeImagesSheet({ visible, onClose, initialQuery, forArticleCover = false, onPick }: Props) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const keyed = useKeyedHeight(height * 0.78);
  const { colors: themeColors } = useAppTheme();
  const searchField = useSearchFieldMaterial();
  const searchLabel = t("freeImages.search");
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState("");
  // null while a search runs, so the first frame never says "no photos".
  const [items, setItems] = useState<FreeAsset[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [tries, setTries] = useState(0);
  const [picking, setPicking] = useState<string | null>(null);
  const selectionRef = useRef<symbol | null>(null);

  useEffect(() => () => { selectionRef.current = null; }, [visible]);

  const close = () => {
    selectionRef.current = null;
    setPicking(null);
    onClose();
  };

  useEffect(() => {
    if (!visible) return;
    const start = (initialQuery || "").replace(/https?:\/\/\S+/g, "").replace(/[#@]\S+/g, "").trim().split(/\s+/).slice(0, 4).join(" ");
    setItems(null);
    setQuery(start);
    setSubmitted(start || "nature");
  }, [visible, initialQuery]);

  useEffect(() => {
    if (!visible || !submitted) return;
    const controller = new AbortController();
    setItems(null);
    setFailed(false);
    const results = forArticleCover
      ? searchFreeCoverPhotos(submitted, controller.signal, true)
      : searchFreeAssets({ kind: "photo", query: submitted, signal: controller.signal })
        .then(result => result.items.filter(asset => /^image\/(jpeg|png|webp)/.test(asset.mimeType) || !asset.mimeType));
    results
      .then(photos => { if (!controller.signal.aborted) setItems(photos); })
      .catch(() => { if (!controller.signal.aborted) { setItems([]); setFailed(true); } });
    return () => controller.abort();
  }, [visible, submitted, forArticleCover, tries]);

  const pick = async (asset: FreeAsset) => {
    if (selectionRef.current) return;
    const selection = Symbol();
    selectionRef.current = selection;
    setPicking(asset.id);
    try {
      const mime = (asset.mimeType || "image/jpeg").split(";")[0].trim().toLowerCase().replace("image/jpg", "image/jpeg");
      const ext = EXT[mime] || "jpg";
      const target = `${FileSystem.cacheDirectory}free-image-${Date.now()}.${ext}`;
      const res = await FileSystem.downloadAsync(asset.downloadUrl, target);
      if (selection !== selectionRef.current) {
        void FileSystem.deleteAsync(res.uri, { idempotent: true }).catch(() => {});
        return;
      }
      if (res.status < 200 || res.status >= 300) throw new Error(`download ${res.status}`);
      const credit = !asset.attributionRequired || !asset.creator ? null
        : forArticleCover
          ? `_${t("freeImages.coverCredit", {
            creator: asset.creator.replace(/[[\]_*]/g, ""),
            license: asset.license,
            source: `[${asset.source}](${asset.landingUrl})`,
            interpolation: { escapeValue: false },
          })}_`
          : t("freeImages.credit", { creator: asset.creator, license: asset.license });
      onPick({ uri: res.uri, width: asset.width || 1080, height: asset.height || 1080, fileName: `free-image.${ext}`, mimeType: mime }, credit);
      close();
    } catch {
      if (selection === selectionRef.current) toastError(t("freeImages.failed"));
    } finally {
      if (selection === selectionRef.current) {
        selectionRef.current = null;
        setPicking(null);
      }
    }
  };

  // `pick` is new each render; the tiles get one handler that calls the latest.
  const pickRef = useRef(pick);
  pickRef.current = pick;
  const handlePick = useCallback((asset: FreeAsset) => { void pickRef.current(asset); }, []);
  const renderTile = useCallback(
    ({ item }: { item: FreeAsset }) => <FreeImageTile item={item} picking={picking} onPick={handlePick} />,
    [picking, handlePick],
  );

  return (
    <SheetModal visible={visible} onRequestClose={close}>
      <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1, justifyContent: "flex-end" }}>
        <Pressable style={{ flex: 1 }} onPress={close} accessibilityLabel={t("common.close", { defaultValue: "Close" })} />
        <DraggableSheet onPullClose={close} style={[{ overflow: "hidden", borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: insets.bottom }, keyed]}>
          <DrawerSurface />
          <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 }}>
            <Text style={{ flex: 1, fontSize: 17, fontWeight: "600", color: themeColors.foreground }}>{t("freeImages.title")}</Text>
            <TouchableOpacity onPress={close} hitSlop={11} accessibilityRole="button" accessibilityLabel={t("common.close", { defaultValue: "Close" })}>
              <Icon name="X" size={22} color={themeColors.foreground} />
            </TouchableOpacity>
          </View>
          <View style={styles.searchSection}>
            <View style={[styles.searchRow, searchField.surface]}>
              <Icon name="Search" size={SEARCH_ICON_SIZE} color={themeColors.mutedForeground} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={searchLabel}
                accessibilityLabel={searchLabel}
                placeholderTextColor={themeColors.mutedForeground}
                returnKeyType="search"
                onFocus={searchField.onFocus}
                onBlur={searchField.onBlur}
                onSubmitEditing={() => { if (query.trim()) setSubmitted(query.trim()); }}
                style={[styles.searchInput, SEARCH_INPUT_CLEAR, { color: themeColors.foreground }]}
              />
            </View>
            <Text style={[styles.searchNote, { color: themeColors.mutedForeground }]}>{t(forArticleCover ? "freeImages.coverNote" : "freeImages.note")}</Text>
          </View>
          <FlatList
            renderScrollComponent={(props) => <SheetScrollView {...props} />}
            data={items ?? WAITING}
            keyExtractor={assetKey}
            numColumns={3}
            scrollEnabled={!!items}
            contentContainerStyle={GRID_CONTENT}
            keyboardShouldPersistTaps="handled"
            ListEmptyComponent={failed ? <LoadErrorState compact onRetry={() => setTries((n) => n + 1)} /> : <Text style={{ textAlign: "center", marginTop: 40, color: themeColors.mutedForeground }}>{t("freeImages.empty")}</Text>}
            renderItem={items ? renderTile : waitingTile}
          />
          <KeyboardSpace />
        </DraggableSheet>
      </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </SheetModal>
  );
}

const styles = StyleSheet.create({
  searchSection: { paddingHorizontal: 16, gap: 8 },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SEARCH_GAP,
    borderRadius: 12,
    paddingHorizontal: SEARCH_INSET,
  },
  searchInput: { flex: 1, minHeight: 44, paddingHorizontal: 0, fontSize: 15 },
  searchNote: { paddingStart: SEARCH_INSET + SEARCH_ICON_SIZE + SEARCH_GAP, fontSize: 13, lineHeight: 18 },
});
