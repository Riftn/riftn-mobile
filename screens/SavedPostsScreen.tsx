import { TAB_BAR_PAGE_END } from "../navigation/tabBarPageEnd";
import { useTranslation as _useCopy } from 'react-i18next';
import { useSearchFieldMaterial, SEARCH_INPUT_CLEAR } from '../hooks/useSearchFieldMaterial';
import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import type { GetNFTsResult } from "../services/nft.service";
import { useTranslation } from "react-i18next";
import {
  View,
  Text,
  TouchableOpacity,
  Pressable,
  StyleSheet,
  FlatList,
  TextInput,
  Alert,
  BackHandler,
  I18nManager,
  useWindowDimensions,
  type GestureResponderEvent,
} from "react-native";
import { useFocusEffect, useRoute, type RouteProp } from "@react-navigation/native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { runOnJS, useSharedValue } from "react-native-reanimated";
import { SwipeBackPan } from "../hooks/useSwipeBack";
import { pageSwipeAllowed, SWIPE_BACK_EDGE } from "../libs/swipe-back";
import { clearWatchHistory } from "../services/user.service";
import type { AppStackParamList } from "../navigation/types";
import type { ScreenNames } from "../navigation/ScreenNames";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import ScreenHeader from "../components/ScreenHeader";
import { PageEmpty, PageTabs, PaneRow, useKitColors, useSideGap } from "../components/page/PageKit";
import LoadErrorState from "../components/ui/LoadErrorState";
import PostsInfiniteList from "../components/Profile/PostsInfiniteList";
import { useAuthState } from "../context/AuthContext";
import { useGateToHome } from "../hooks/useGateToHome";
import Icon from "../components/ui/Icon";
import Dropdown from "../components/ui/Dropdown";
import FolderSheet, { type FolderSheetState } from "../components/Bookmarks/FolderSheet";
import { toastError } from "../libs";
import {
  getFolders,
  BookmarkFolder,
} from "../services/bookmark.service";

import { formatCount } from '../libs/format-count';
import PlaylistPlayRow from "../components/Profile/PlaylistPlayRow";
import { loadAllFolderItems } from "../libs/playlistPlay";
import type { UnifiedFeedItem } from "../services/feed.unified.service";
import { SceneGlass, SceneLine } from "../components/page/tileGlass";

// One screen for everything you keep: the bar's Bookmarks, the menu and
// Settings > Saved posts all land here. The same four tabs as web's Bookmarks
// page (Requests edd96c79); what kind of post and in which order are two small
// menus on Saved. Your own posts are on your profile.
export type LibraryTab = "saved" | "folders" | "liked" | "watched";

const LIBRARY_TABS: { key: LibraryTab; labelKey: string }[] = [
  { key: "saved", labelKey: "bookmarks.saved" },
  { key: "folders", labelKey: "bookmarks.folders" },
  { key: "liked", labelKey: "bookmarks.liked" },
  { key: "watched", labelKey: "bookmarks.history" },
];

const SWIPE_DISTANCE = 50;
const SWIPE_RATIO = 1.5;

// Date order applies before pagination. Search and media filters narrow loaded posts.
type SavedKind = "all" | "images" | "videos" | "music" | "text" | "paid";
type SavedOrder = "saved" | "newest" | "oldest";
const SAVED_KINDS: { id: SavedKind; label: string }[] = [
  { id: "all", label: "bookmarks.everything" },
  { id: "images", label: "bookmarks.images" },
  { id: "videos", label: "bookmarks.videos" },
  { id: "music", label: "bookmarks.music" },
  { id: "text", label: "bookmarks.textPosts" },
  { id: "paid", label: "bookmarks.paid" },
];
const SAVED_ORDERS: { id: SavedOrder; label: string }[] = [
  { id: "saved", label: "bookmarks.lastSaved" },
  { id: "newest", label: "bookmarks.newestPosts" },
  { id: "oldest", label: "bookmarks.oldestPosts" },
];

function savedKindOf(item: GetNFTsResult): "images" | "videos" | "music" | "text" {
  const postType = String(item.postType || "");
  // Songs and other audio posts were sorted under Videos (Requests 12b1c9e0).
  if (/audio/.test(postType)) return "music";
  if (postType === "feed-images" || postType === "image") return "images";
  if (postType === "feed-simple" || postType === "text" || postType === "article") return "text";
  if (!postType && !item.videoUrl && !item.imageUrl && !item.thumbnailUrl) return "text";
  return "videos";
}

function savedMatches(item: GetNFTsResult, q: string): boolean {
  return [item.name, item.description, item.minterDisplayName, item.mintername, item.minterUsername]
    .some((v) => typeof v === "string" && v.toLowerCase().includes(q));
}

const SavedPostsScreen: React.FC = () => {
  const searchMaterial = useSearchFieldMaterial(true);
  const side = useSideGap();
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  const edge = { paddingHorizontal: useKitColors().flat ? 16 : 12 };
  const { isSignedIn, needsUsername } = useAuthState();
  const allow = isSignedIn && !needsUsername;
  useGateToHome(allow);

  const route = useRoute<RouteProp<AppStackParamList, ScreenNames.MyLibrary>>();
  const [activeTab, setActiveTab] = useState<LibraryTab>(route?.params?.initialTab ?? "saved");
  const [historyKey, setHistoryKey] = useState(0);
  const [savedKind, setSavedKind] = useState<SavedKind>("all");
  const [savedOrder, setSavedOrder] = useState<SavedOrder>("saved");
  const [noSaved, setNoSaved] = useState(false);
  // Paid posts come from purchases, which have one order.
  const paid = savedKind === "paid";
  const postOrder = paid || savedOrder === "saved" ? undefined : savedOrder;
  const [savedSearch, setSavedSearch] = useState("");
  const savedFilter = useMemo(() => {
    const q = savedSearch.trim().toLowerCase();
    if (savedKind !== "all" && savedKind !== "paid") {
      return (item: GetNFTsResult) =>
        savedKindOf(item) === savedKind && (!q || savedMatches(item, q));
    }
    return q ? (item: GetNFTsResult) => savedMatches(item, q) : undefined;
  }, [savedKind, savedSearch]);
  const [selectedFolder, setSelectedFolder] = useState<BookmarkFolder | null>(null);

  // Folders list state
  const [folders, setFolders] = useState<BookmarkFolder[]>([]);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [refreshingFolders, setRefreshingFolders] = useState(false);
  // Failed fetch — rendered in place of "No collections", which would be a lie.
  const [foldersError, setFoldersError] = useState(false);

  // The drawer of one folder: its menu, its form, or a new one.
  const [folderSheet, setFolderSheet] = useState<FolderSheetState | null>(null);

  const fetchFoldersList = useCallback(async (silent = false) => {
    if (!silent) setLoadingFolders(true);
    try {
      const res = await getFolders();
      setFolders(res.result || []);
      setFoldersError(false);
    } catch (err) {
      console.warn("[SavedPostsScreen] Error fetching folders:", err);
      setFoldersError(true);
      // A silent refetch keeps the grid on screen, so the error needs a toast.
      if (silent) toastError(t("savedPosts.fetchFoldersFailed"));
    } finally {
      if (!silent) setLoadingFolders(false);
    }
  }, [t]);

  const refreshFolders = useCallback(async () => {
    setRefreshingFolders(true);
    await fetchFoldersList(true);
    setRefreshingFolders(false);
  }, [fetchFoldersList]);

  useEffect(() => {
    if (activeTab === "folders" && !selectedFolder) {
      fetchFoldersList();
    }
  }, [activeTab, selectedFolder, fetchFoldersList]);

  // The open collection's posts for Play all (music to the corner player,
  // videos one after another). Its own read: the list below pages by 20.
  const [folderRows, setFolderRows] = useState<UnifiedFeedItem[]>([]);
  const selectedFolderId = selectedFolder?._id;
  useEffect(() => {
    setFolderRows([]);
    if (selectedFolderId == null) return;
    let live = true;
    loadAllFolderItems(selectedFolderId).then((rows) => { if (live) setFolderRows(rows); }).catch(() => {});
    return () => { live = false; };
  }, [selectedFolderId]);

  // Android back leaves the open collection first, the same way the header
  // arrow does. Scoped to focus so it never catches back on a post opened from
  // the collection. The effect above refetches the list once this clears.
  useFocusEffect(
    useCallback(() => {
      if (!selectedFolder) return;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        setSelectedFolder(null);
        return true;
      });
      return () => sub.remove();
    }, [selectedFolder])
  );

  // Arriving again while the screen is still mounted (React Navigation reuses
  // it) moves to the requested tab. Keyed on the params object, so a repeat
  // tap still lands after the reader switched tabs by hand.
  const routeParams = route?.params;
  useEffect(() => {
    if (routeParams?.initialTab) {
      setSelectedFolder(null);
      setActiveTab(routeParams.initialTab);
    }
  }, [routeParams]);

  const handleClearHistory = useCallback(() => {
    Alert.alert(
      t("library.clearHistoryTitle"),
      t("library.clearHistoryBody"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("library.clear"),
          style: "destructive",
          onPress: async () => {
            try {
              await clearWatchHistory();
              setHistoryKey((k) => k + 1);
            } catch {
              Alert.alert(t("toasts.error"), t("library.clearFailed"));
            }
          },
        },
      ],
    );
  }, [t]);

  // Swipe sideways on the list to step between tabs.
  const backPan = useContext(SwipeBackPan);
  const { width } = useWindowDimensions();
  const listSurface = useRef<View>(null);
  const swipeAllowed = useSharedValue(false);
  const swipeStart = useSharedValue({ x: 0, y: 0, decided: false });
  const stepTab = useCallback((step: number) => {
    setActiveTab((current) => LIBRARY_TABS[LIBRARY_TABS.findIndex((tab) => tab.key === current) + step]?.key ?? current);
  }, []);
  const markSwipeTarget = useCallback((event: GestureResponderEvent) => {
    swipeAllowed.value = pageSwipeAllowed(event.target, listSurface.current);
  }, [swipeAllowed]);
  const rtl = I18nManager.isRTL;
  const tabSwipe = useMemo(() => {
    const pan = Gesture.Pan()
      .enabled(allow)
      .manualActivation(true)
      .maxPointers(1)
      .onTouchesDown((event, state) => {
        const touch = event.allTouches[0];
        if (!touch || event.numberOfTouches !== 1 ||
            (rtl ? width - touch.absoluteX : touch.absoluteX) <= SWIPE_BACK_EDGE) {
          state.fail();
          return;
        }
        swipeStart.value = { x: touch.absoluteX, y: touch.absoluteY, decided: false };
      })
      .onTouchesMove((event, state) => {
        const touch = event.allTouches[0];
        if (!touch || event.numberOfTouches !== 1) { state.fail(); return; }
        const origin = swipeStart.value;
        if (origin.decided) return;
        const dx = Math.abs(touch.absoluteX - origin.x);
        const dy = Math.abs(touch.absoluteY - origin.y);
        if (Math.max(dx, dy) < 14) return;
        swipeStart.value = { ...origin, decided: true };
        if (swipeAllowed.value && dx >= dy * SWIPE_RATIO) state.activate();
        else state.fail();
      })
      .onEnd((event, success) => {
        const { translationX: dx, translationY: dy } = event;
        if (!success || Math.abs(dx) < SWIPE_DISTANCE || Math.abs(dx) < Math.abs(dy) * SWIPE_RATIO) return;
        runOnJS(stepTab)((rtl ? dx > 0 : dx < 0) ? 1 : -1);
      });
    // Inside the content, decide the tab swipe before the screen-wide back pan.
    if (backPan) pan.blocksExternalGesture(backPan);
    return pan;
  }, [allow, backPan, rtl, stepTab, swipeAllowed, swipeStart, width]);

  const folderSheetDrawer = (
    <FolderSheet
      sheet={folderSheet}
      onStep={setFolderSheet}
      onClose={() => setFolderSheet(null)}
      onSaved={(folder) => {
        setFolderSheet(null);
        setSelectedFolder((open) => (open && open._id === folder._id ? folder : open));
        fetchFoldersList(true);
      }}
      onDeleted={(folder) => {
        setSelectedFolder((open) => (open && open._id === folder._id ? null : open));
        fetchFoldersList(true);
      }}
    />
  );

  const renderFolder = ({ item, index }: { item: BookmarkFolder; index: number }) => (
    <PaneRow first={false} last={index === folders.length - 1}>
      <TouchableOpacity onPress={() => setSelectedFolder(item)} style={[styles.folderRow, edge]} activeOpacity={0.7} accessibilityRole="button">
        <Icon name="Folder" size={22} color="#D4D4D8" />
        <View style={styles.folderText}>
          <View style={styles.folderTitleRow}>
            <Text style={styles.folderName} numberOfLines={1}>{item.name}</Text>
            {!!item.isPublic && (
              <View accessibilityLabel={t("bookmarks.playlist.publicBadge")}>
                <Icon name="Globe" size={14} color="#A6A9AC" />
              </View>
            )}
          </View>
          {item.itemCount > 0 ? (
            <Text style={styles.folderCount} numberOfLines={1}>
              {formatCount(item.itemCount)} {item.itemCount === 1 ? _copy("copy.72231043bc18", { defaultValue: "post" }) : _copy("copy.a44f1b975171", { defaultValue: "posts" })}
            </Text>
          ) : null}
        </View>
        <TouchableOpacity
          onPress={() => setFolderSheet({ step: "menu", folder: item })}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t("savedPosts.collectionOptions")}
          style={styles.folderMenu}
        >
          <Icon name="EllipsisVertical" size={18} color="#A1A1AA" />
        </TouchableOpacity>
      </TouchableOpacity>
    </PaneRow>
  );

  // If a folder is clicked, render Folder detail screen
  if (selectedFolder) {
    return (
      <View className="flex-1 bg-theme-neutrals-900">
        <ScreenHeader
          icon="bookmarks"
          title={selectedFolder.name}
          subtitle={selectedFolder.description || undefined}
          canGoBack
          onBackPress={() => {
            setSelectedFolder(null);
            fetchFoldersList(); // Refresh list to get new counts
          }}
          rightContent={
            <TouchableOpacity
              onPress={() => setFolderSheet({ step: "menu", folder: selectedFolder })}
              accessibilityRole="button"
              accessibilityLabel={t("savedPosts.collectionOptions")}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              className="items-center justify-center active:opacity-70"
              style={{ width: 36, height: 36, borderRadius: 10 }}
            >
              <Icon name="EllipsisVertical" size={18} color="#E5E7EB" />
            </TouchableOpacity>
          }
        />
        <PlaylistPlayRow items={folderRows} />
        <PostsInfiniteList
          variant="folder"
          folderId={selectedFolder._id}
          bottomPadding={TAB_BAR_PAGE_END}
        />

        {folderSheetDrawer}
      </View>
    );
  }

  return (
    <View className="flex-1 bg-theme-neutrals-900">
      <ScreenHeader
        icon="bookmarks"
        title={t("nav.bookmarks")}
        rightContent={
          activeTab === "watched" ? (
            <Pressable
              onPress={handleClearHistory}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel={t("library.clearHistoryTitle")}
              style={styles.headerBtn}
            >
              <Icon name="Trash2" size={18} color="#F4F4F5" />
            </Pressable>
          ) : undefined
        }
        tabs={
          <PageTabs
            value={activeTab}
            onChange={setActiveTab}
            tabs={LIBRARY_TABS.map((tab) => ({
              id: tab.key,
              label: t(tab.labelKey),
            }))}
            style={{ paddingBottom: 10 }}
          />
        }
      />

      {activeTab === "saved" ? (
        <View style={{ flex: 1 }}>
          {/* Search, type and order only help once something is saved. */}
          {noSaved && !savedSearch && savedKind === "all" && !postOrder ? null : <>
          <View style={[styles.savedSearchWrap, searchMaterial.surface, { marginHorizontal: side }]}>
            <SceneGlass />
            <Icon name="Search" size={15} color="#808089" />
            <TextInput
              value={savedSearch}
              onChangeText={setSavedSearch}
              placeholder={t("bookmarks.searchPlaceholder")}
              placeholderTextColor="#8B8D90"
              style={[styles.savedSearchInput, SEARCH_INPUT_CLEAR]}
              onFocus={searchMaterial.onFocus}
              onBlur={searchMaterial.onBlur}
              returnKeyType="search"
            />
            {savedSearch.length > 0 && (
              <Pressable
                onPress={() => setSavedSearch("")}
                hitSlop={8}
                accessibilityRole="button"
                accessibilityLabel={t("sidebar.clearSearch")}
              >
                <Icon name="X" size={15} color="#808089" />
              </Pressable>
            )}
          </View>
          <View style={[styles.savedMenus, { paddingHorizontal: side }]}>
            <View style={styles.savedMenu}>
              <Dropdown
                compact
                options={SAVED_KINDS.map((k) => ({ value: k.id, label: t(k.label) }))}
                value={savedKind}
                onChange={(next) => setSavedKind(next as SavedKind)}
              />
            </View>
            {paid ? null : (
              <View style={styles.savedMenu}>
                <Dropdown
                  compact
                  options={SAVED_ORDERS.map((o) => ({ value: o.id, label: t(o.label) }))}
                  value={savedOrder}
                  onChange={(next) => setSavedOrder(next as SavedOrder)}
                />
              </View>
            )}
          </View>
          </>}
          <GestureDetector gesture={tabSwipe}>
            <View ref={listSurface} collapsable={false} style={styles.list} onTouchStart={markSwipeTarget}>
              <PostsInfiniteList
                onNothing={setNoSaved}
                key={paid ? "paid" : postOrder ?? "default"}
                variant={paid ? "unlocked" : "saved"}
                bottomPadding={TAB_BAR_PAGE_END}
                filter={savedFilter}
                postOrder={postOrder}
                filteredEmptyMessage={t("bookmarks.noMatchingBookmarks")}
              />
            </View>
          </GestureDetector>
        </View>
      ) : activeTab !== "folders" ? (
        <GestureDetector gesture={tabSwipe}>
          <View ref={listSurface} collapsable={false} style={styles.list} onTouchStart={markSwipeTarget}>
            {activeTab === "watched" && (
              <SceneLine style={[styles.historyNote, { marginHorizontal: side }]}>
                <Text style={styles.historyText}>{t("bookmarks.historyNote")}</Text>
              </SceneLine>
            )}
            <PostsInfiniteList
              key={activeTab === "watched" ? `watched-${historyKey}` : activeTab}
              variant={activeTab}
              bottomPadding={TAB_BAR_PAGE_END}
            />
          </View>
        </GestureDetector>
      ) : (
        <GestureDetector gesture={tabSwipe}>
        <View ref={listSurface} collapsable={false} style={{ flex: 1 }} onTouchStart={markSwipeTarget}>
          {loadingFolders && !folders.length ? (
            <PageContentSkeleton section pane count={6} />
          ) : (
            <FlatList
              data={folders}
              keyExtractor={(item) => String(item._id)}
              renderItem={renderFolder}
              contentContainerStyle={styles.folderList}
              ListHeaderComponent={
                <PaneRow first last={!folders.length}>
                  <TouchableOpacity
                    onPress={() => setFolderSheet({ step: "form", folder: null })}
                    style={[styles.folderRow, edge]}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                  >
                    <Icon name="FolderPlus" size={22} color="#FFFFFF" />
                    <Text style={[styles.folderName, styles.folderText]}>{t("savedPosts.newCollection")}</Text>
                  </TouchableOpacity>
                </PaneRow>
              }
              refreshControl={
                <DeHubRefreshControl refreshing={refreshingFolders} onRefresh={refreshFolders} />
              }
              ListEmptyComponent={
                foldersError ? (
                  <LoadErrorState art="bookmarks" onRetry={() => fetchFoldersList()} />
                ) : (
                  <PageEmpty icon="bookmarks" title={t("savedPosts.noCollections")} />
                )
              }
              showsVerticalScrollIndicator={false}
            />
          )}
          <DeHubRefreshMark refreshing={refreshingFolders} />
        </View>
        </GestureDetector>
      )}

      {folderSheetDrawer}
    </View>
  );
};

const styles = StyleSheet.create({
  list: { flex: 1 },
  headerBtn: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  savedSearchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  savedSearchInput: { flex: 1, color: "#FFFFFF", fontSize: 14, padding: 0 },
  savedMenus: { flexDirection: "row", gap: 8, paddingVertical: 10 },
  savedMenu: { flex: 1 },
  historyNote: { marginTop: 8, marginBottom: 10 },
  historyText: { color: "#A1A1AA", fontSize: 13, lineHeight: 18 },
  folderList: { paddingTop: 8, paddingBottom: TAB_BAR_PAGE_END },
  folderRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56 },
  folderText: { flex: 1 },
  folderTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  folderName: { flexShrink: 1, color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  folderCount: { color: "#A1A1AA", fontSize: 13, marginTop: 2 },
  folderMenu: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
});

export default SavedPostsScreen;
