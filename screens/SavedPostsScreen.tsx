import ThemePanel from '../components/ui/ThemePanel';
import { useTranslation as _useCopy } from 'react-i18next';
import { useSurfaceDraft } from '../hooks/useSurfaceDraft';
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
  ActivityIndicator,
  FlatList,
  Modal,
  TextInput,
  Alert,
  KeyboardAvoidingView,
  Platform,
  BackHandler,
  ScrollView,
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
import type { IconName } from "../components/ui/Icon";
import { DeHubLoader } from "../components/DeHubLoader";
import { DeHubRefreshControl, DeHubRefreshMark } from "../components/Feed/DeHubRefreshControl";
import ScreenHeader from "../components/ScreenHeader";
import { KitButton, PageEmpty, PageTabs } from "../components/page/PageKit";
import PostsInfiniteList from "../components/Profile/PostsInfiniteList";
import { useAuthState } from "../context/AuthContext";
import { useGateToHome } from "../hooks/useGateToHome";
import Icon from "../components/ui/Icon";
import CustomSwitch from "../components/ui/CustomSwitch";
import { toastError, toastSuccess } from "../libs";
import {
  getFolders,
  createFolder,
  updateFolder,
  deleteFolder,
  BookmarkFolder,
} from "../services/bookmark.service";
import { useAppTheme } from "../context/ThemeContext";
import {
  MINIMAL_HAIRLINE,
  MINIMAL_INSET,
  minimalFlat,
} from "../theme/minimal";

import { formatCount } from '../libs/format-count';
import PlaylistPlayRow from "../components/Profile/PlaylistPlayRow";
import { loadAllFolderItems } from "../libs/playlistPlay";
import type { UnifiedFeedItem } from "../services/feed.unified.service";

// One screen for everything you keep: the bar's Bookmarks, the menu and
// Settings > Saved posts all land here (they used to open two different
// screens). Same tabs as web's Bookmarks page plus the app's own extras.
export type LibraryTab = "myPosts" | "liked" | "saved" | "folders" | "unlocked" | "watched";

const LIBRARY_TABS: { key: LibraryTab; labelKey: string; icon: IconName }[] = [
  { key: "saved", labelKey: "savedPosts.allSaved", icon: "Bookmark" },
  { key: "folders", labelKey: "savedPosts.collections", icon: "Folder" },
  { key: "liked", labelKey: "bookmarks.liked", icon: "Heart" },
  { key: "myPosts", labelKey: "library.myPosts", icon: "LayoutGrid" },
  { key: "unlocked", labelKey: "library.unlocked", icon: "LockOpen" },
  { key: "watched", labelKey: "bookmarks.history", icon: "History" },
];

const SWIPE_DISTANCE = 50;
const SWIPE_RATIO = 1.5;

// Date order applies before pagination. Search and media filters narrow loaded posts.
type SavedKind = "all" | "newest" | "oldest" | "images" | "videos" | "music" | "text";
const SAVED_KINDS: { id: SavedKind; label: string }[] = [
  { id: "all", label: "bookmarks.all" },
  { id: "newest", label: "profile.sortNewest" },
  { id: "oldest", label: "profile.sortOldest" },
  { id: "images", label: "bookmarks.images" },
  { id: "videos", label: "bookmarks.videos" },
  { id: "music", label: "bookmarks.music" },
  { id: "text", label: "bookmarks.textPosts" },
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
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  const { isMinimal } = useAppTheme();
  const { isSignedIn, needsUsername } = useAuthState();
  const allow = isSignedIn && !needsUsername;
  useGateToHome(allow);

  const route = useRoute<RouteProp<AppStackParamList, ScreenNames.MyLibrary>>();
  const [activeTab, setActiveTab] = useState<LibraryTab>(route?.params?.initialTab ?? "saved");
  const [historyKey, setHistoryKey] = useState(0);
  const [savedKind, setSavedKind] = useState<SavedKind>("all");
  const postOrder = savedKind === "newest" || savedKind === "oldest" ? savedKind : undefined;
  const [savedSearch, setSavedSearch] = useState("");
  const savedFilter = useMemo(() => {
    const q = savedSearch.trim().toLowerCase();
    if (savedKind !== "all" && !postOrder) {
      return (item: GetNFTsResult) =>
        savedKindOf(item) === savedKind && (!q || savedMatches(item, q));
    }
    return q ? (item: GetNFTsResult) => savedMatches(item, q) : undefined;
  }, [savedKind, savedSearch, postOrder]);
  const [selectedFolder, setSelectedFolder] = useState<BookmarkFolder | null>(null);

  // Folders list state
  const [folders, setFolders] = useState<BookmarkFolder[]>([]);
  const [loadingFolders, setLoadingFolders] = useState(false);
  const [refreshingFolders, setRefreshingFolders] = useState(false);
  // Failed fetch — rendered in place of "No collections", which would be a lie.
  const [foldersError, setFoldersError] = useState(false);

  // Folder CRUD Modals
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [folderToEdit, setFolderToEdit] = useState<BookmarkFolder | null>(null);

  // Text inputs
  const [folderName, setFolderName] = useSurfaceDraft("screens/SavedPostsScreen.tsx:folderName", folderToEdit?.name ?? "", folderToEdit?._id ?? "new");
  const [folderDesc, setFolderDesc] = useSurfaceDraft("screens/SavedPostsScreen.tsx:folderDesc", folderToEdit?.description ?? "", folderToEdit?._id ?? "new");
  // Public means the folder is a playlist on the profile.
  const [folderPublic, setFolderPublic] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Menu action state
  const [activeMenuFolder, setActiveMenuFolder] = useState<BookmarkFolder | null>(null);
  const [showMenuModal, setShowMenuModal] = useState(false);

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

  const handleCreateFolder = async () => {
    if (!folderName.trim() || submitting) return;
    setSubmitting(true);
    try {
      const res = await createFolder(folderName, folderDesc, folderPublic);
      if (res.status) {
        toastSuccess(t("savedPosts.folderCreated", { name: res.result.name }));
        setFolderName.complete(folderName, "");
        setFolderDesc.complete(folderDesc, "");
        setFolderPublic(false);
        setShowCreateModal(false);
        fetchFoldersList(true);
      }
    } catch (err: any) {
      console.warn("[SavedPostsScreen] Error creating folder:", err);
      toastError(err?.message || t("savedPosts.createFolderFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleEditFolder = async () => {
    if (!folderToEdit || !folderName.trim() || submitting) return;
    setSubmitting(true);
    try {
      const res = await updateFolder(folderToEdit._id, {
        name: folderName.trim(),
        description: folderDesc,
        isPublic: folderPublic,
      });
      if (res.status) {
        toastSuccess(t("savedPosts.folderUpdated"));
        setFolderToEdit(null);
        setFolderName.complete(folderName, "");
        setFolderDesc.complete(folderDesc, "");
        setFolderPublic(false);
        setShowEditModal(false);
        fetchFoldersList(true);
      }
    } catch (err: any) {
      console.warn("[SavedPostsScreen] Error updating folder:", err);
      toastError(err?.message || t("savedPosts.updateFolderFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteFolder = (folder: BookmarkFolder) => {
    Alert.alert(
      t("savedPosts.deleteFolderTitle"),
      t("savedPosts.deleteFolderBody", { name: folder.name }),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("common.delete"),
          style: "destructive",
          onPress: async () => {
            try {
              const res = await deleteFolder(folder._id);
              if (res.status) {
                toastSuccess(t("savedPosts.folderDeleted"));
                fetchFoldersList(true);
              }
            } catch (err) {
              console.warn("[SavedPostsScreen] Error deleting folder:", err);
              toastError(t("savedPosts.deleteFolderFailed"));
            }
          },
        },
      ]
    );
  };

  const openEditModal = (folder: BookmarkFolder) => {
    setFolderToEdit(folder);
    setFolderPublic(!!folder.isPublic);
    setShowEditModal(true);
  };

  const renderFolderCard = ({ item }: { item: BookmarkFolder }) => {
    return (
      <TouchableOpacity
        onPress={() => setSelectedFolder(item)}
        // Minimal: no box — the folder icon, name and count stand on the black.
        style={[styles.folderCard, isMinimal && minimalFlat]}
        activeOpacity={0.7}
      >
        <View style={[styles.folderCardContent, isMinimal && styles.minimalFolderCardContent]}>
          <View style={styles.folderHeader}>
            <View style={[styles.folderIconContainer, isMinimal && styles.minimalFolderIcon]}>
              <Icon name="Folder" size={32} color="#D4D4D8" />
            </View>
            <TouchableOpacity
              onPress={() => {
                setActiveMenuFolder(item);
                setShowMenuModal(true);
              }}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Icon name="EllipsisVertical" size={20} color="#8B8D90" />
            </TouchableOpacity>
          </View>
          <View style={styles.folderTitleRow}>
            <Text style={[styles.folderName, { flexShrink: 1 }]} numberOfLines={1}>
              {item.name}
            </Text>
            {!!item.isPublic && (
              <View accessibilityLabel={t("bookmarks.playlist.publicBadge")}>
                <Icon name="Globe" size={14} color="#A6A9AC" />
              </View>
            )}
          </View>
          <Text style={styles.folderCount} numberOfLines={1}>
            {formatCount(item.itemCount)} {item.itemCount === 1 ? _copy("copy.72231043bc18", { defaultValue: "post" }) : _copy("copy.a44f1b975171", { defaultValue: "posts" })}
          </Text>
          {!!item.description && (
            <Text style={styles.folderDescription} numberOfLines={2}>
              {item.description}
            </Text>
          )}
        </View>
      </TouchableOpacity>
    );
  };

  // If a folder is clicked, render Folder detail screen
  if (selectedFolder) {
    return (
      <View className="flex-1 bg-theme-neutrals-900">
        <ScreenHeader
          icon="bookmarks"
          title={selectedFolder.name}
          subtitle={selectedFolder.description || t("savedPosts.collectionSubtitle")}
          canGoBack
          onBackPress={() => {
            setSelectedFolder(null);
            fetchFoldersList(); // Refresh list to get new counts
          }}
          rightContent={
            <TouchableOpacity
              onPress={() => {
                setActiveMenuFolder(selectedFolder);
                setShowMenuModal(true);
              }}
              accessibilityRole="button"
              accessibilityLabel={t("savedPosts.collectionOptions")}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              className="items-center justify-center bg-theme-neutrals-800 active:opacity-70"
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
          bottomPadding={80}
        />

        {/* Options Modal for currently selected folder inside detail view */}
        <Modal statusBarTranslucent={Platform.OS === "android"} navigationBarTranslucent={Platform.OS === "android"}
          visible={showMenuModal}
          transparent
          animationType="fade"
          onRequestClose={() => setShowMenuModal(false)}
        >
          <Pressable
            style={styles.modalBackdrop}
            onPress={() => setShowMenuModal(false)}
          >
            <View style={styles.menuContainer}>
              <View style={styles.menuHeader}>
                <Text style={styles.menuTitle} numberOfLines={1}>
                  {activeMenuFolder?.name}
                </Text>
              </View>

              <TouchableOpacity
                onPress={() => {
                  setShowMenuModal(false);
                  // Present the edit sheet only after the menu has dismissed:
                  // two native Modals crossing in one commit leaves iOS refusing
                  // the second and the button dead for the visit.
                  const folder = activeMenuFolder;
                  if (folder) setTimeout(() => openEditModal(folder), 250);
                }}
                style={styles.menuItem}
              >
                <Icon name="SquarePen" size={18} color="#F9FBFF" />
                <Text style={styles.menuItemText}>{t("savedPosts.editCollectionDetails")}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => {
                  setShowMenuModal(false);
                  if (activeMenuFolder) {
                    handleDeleteFolder(activeMenuFolder);
                    // If we delete the currently opened folder, go back to folder list
                    setSelectedFolder(null);
                  }
                }}
                style={[styles.menuItem, { borderBottomWidth: 0 }]}
              >
                <Icon name="Trash2" size={18} color="#F4F4F5" />
                <Text style={[styles.menuItemText, { color: "#F4F4F5" }]}>{t("savedPosts.deleteCollection")}</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={() => setShowMenuModal(false)}
                style={styles.menuCancelBtn}
              >
                <Text style={styles.menuCancelBtnText}>{t("common.cancel")}</Text>
              </TouchableOpacity>
            </View>
          </Pressable>
        </Modal>

        {/* Edit Folder Details Modal */}
        <Modal statusBarTranslucent={Platform.OS === "android"} navigationBarTranslucent={Platform.OS === "android"}
          visible={showEditModal}
          transparent
          animationType="slide"
          onRequestClose={() => {
            setShowEditModal(false);
            setFolderPublic(false);
          }}
        >
          <View style={styles.modalBackdrop}>
            <ThemePanel solid style={styles.modalCard}>
              <Text style={styles.modalTitle}>{t("savedPosts.editCollection")}</Text>
              <TextInput
                placeholder={t("savedPosts.namePlaceholder")}
                placeholderTextColor="#A1A1AA"
                value={folderName}
                onChangeText={setFolderName}
                style={styles.modalInput}
                maxLength={50}
              />
              <TextInput
                placeholder={t("savedPosts.descriptionPlaceholder")}
                placeholderTextColor="#A1A1AA"
                value={folderDesc}
                onChangeText={setFolderDesc}
                style={[styles.modalInput, { height: 70, textAlignVertical: "top" }]}
                multiline
                maxLength={200}
              />
              <View style={styles.publicRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.publicTitle}>{t("bookmarks.playlist.makePublic")}</Text>
                  <Text style={styles.publicHint}>{t("bookmarks.playlist.makePublicHint")}</Text>
                </View>
                <CustomSwitch value={folderPublic} onValueChange={setFolderPublic} />
              </View>
              <View style={styles.modalButtons}>
                <TouchableOpacity
                  onPress={() => {
                    setShowEditModal(false);
                    setFolderPublic(false);
                  }}
                  style={styles.modalCancel}
                >
                  <Text style={styles.modalCancelText}>{t("common.cancel")}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={handleEditFolder}
                  disabled={!folderName.trim() || submitting}
                  style={[styles.modalSubmit, (!folderName.trim() || submitting) && styles.disabledBtn]}
                >
                  {submitting ? (
                    <ActivityIndicator size="small" color="#1E1E1E" />
                  ) : (
                    <Text style={styles.modalSubmitText}>{t("common.saveChanges")}</Text>
                  )}
                </TouchableOpacity>
              </View>
            </ThemePanel>
          </View>
        </Modal>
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
              className="bg-theme-neutrals-800"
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
              icon: (ink: string) => <Icon name={tab.icon} size={14} color={ink} />,
            }))}
            style={{ paddingBottom: 10 }}
          />
        }
      />

      {activeTab === "saved" ? (
        <View style={{ flex: 1 }}>
          <View style={[styles.savedSearchWrap, searchMaterial.surface]}>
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
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.savedChipScroll}
            contentContainerStyle={styles.savedChipRow}
          >
            {SAVED_KINDS.map((k) => (
              <Pressable
                key={k.id}
                onPress={() => setSavedKind(k.id)}
                accessibilityRole="button"
                accessibilityState={{ selected: savedKind === k.id }}
              >
                {/* The fill sits on an inner view: a control's own fill is
                    repainted, which left every chip looking the same. */}
                <View style={[styles.savedChip, savedKind === k.id && styles.savedChipActive]}>
                  <Text style={[styles.savedChipText, savedKind === k.id && styles.savedChipTextActive]}>
                    {t(k.label)}
                  </Text>
                </View>
              </Pressable>
            ))}
          </ScrollView>
          <GestureDetector gesture={tabSwipe}>
            <View ref={listSurface} collapsable={false} style={styles.list} onTouchStart={markSwipeTarget}>
              <PostsInfiniteList
                key={postOrder ?? "default"}
                variant="saved"
                bottomPadding={80}
                filter={savedFilter}
                postOrder={postOrder}
                filteredEmptyMessage={
                  savedSearch.trim()
                    ? t("bookmarks.noMatchSearch", { query: savedSearch.trim() })
                    : t("bookmarks.noMatchingBookmarks")
                }
              />
            </View>
          </GestureDetector>
        </View>
      ) : activeTab !== "folders" ? (
        <GestureDetector gesture={tabSwipe}>
          <View ref={listSurface} collapsable={false} style={styles.list} onTouchStart={markSwipeTarget}>
            <PostsInfiniteList
              key={activeTab === "watched" ? `watched-${historyKey}` : activeTab}
              variant={activeTab}
              bottomPadding={80}
            />
          </View>
        </GestureDetector>
      ) : (
        <GestureDetector gesture={tabSwipe}>
        <View ref={listSurface} collapsable={false} style={{ flex: 1 }} onTouchStart={markSwipeTarget}>
          {loadingFolders ? (
            <View style={styles.centerSpinner}>
              <DeHubLoader size={56} />
            </View>
          ) : (
            <FlatList
              data={folders}
              keyExtractor={(item) => String(item._id)}
              renderItem={renderFolderCard}
              numColumns={2}
              columnWrapperStyle={styles.row}
              contentContainerStyle={styles.gridContainer}
              ListHeaderComponent={
                <TouchableOpacity
                  onPress={() => {
                    setFolderPublic(false);
                    setShowCreateModal(true);
                  }}
                  // Minimal: a full-width row bounded by hairlines, stepping out
                  // over the grid's 16pt padding and taking it back as inset.
                  style={[styles.createCard, isMinimal && styles.minimalCreateCard]}
                  activeOpacity={0.8}
                >
                  <Icon name="FolderPlus" size={24} color="#D4D4D8" />
                  <Text style={styles.createCardText}>{t("savedPosts.newCollection")}</Text>
                </TouchableOpacity>
              }
              refreshControl={
                <DeHubRefreshControl refreshing={refreshingFolders} onRefresh={refreshFolders} />
              }
              ListEmptyComponent={
                foldersError ? (
                  <PageEmpty
                    title={t("savedPosts.fetchFoldersFailed")}
                    action={<KitButton variant="quiet" label={t("common.tryAgain")} onPress={() => fetchFoldersList()} />}
                  />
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

      {/* Options Menu Modal for Folder Card */}
      <Modal statusBarTranslucent={Platform.OS === "android"} navigationBarTranslucent={Platform.OS === "android"}
        visible={showMenuModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowMenuModal(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setShowMenuModal(false)}
        >
          <View style={styles.menuContainer}>
            <View style={styles.menuHeader}>
              <Text style={styles.menuTitle} numberOfLines={1}>
                {activeMenuFolder?.name}
              </Text>
            </View>

            <TouchableOpacity
              onPress={() => {
                setShowMenuModal(false);
                // Same as above: let the menu dismiss before presenting.
                const folder = activeMenuFolder;
                if (folder) setTimeout(() => openEditModal(folder), 250);
              }}
              style={styles.menuItem}
            >
              <Icon name="SquarePen" size={18} color="#F9FBFF" />
              <Text style={styles.menuItemText}>{t("savedPosts.editCollectionDetails")}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => {
                setShowMenuModal(false);
                if (activeMenuFolder) handleDeleteFolder(activeMenuFolder);
              }}
              style={[styles.menuItem, { borderBottomWidth: 0 }]}
            >
              <Icon name="Trash2" size={18} color="#F4F4F5" />
              <Text style={[styles.menuItemText, { color: "#F4F4F5" }]}>{t("savedPosts.deleteCollection")}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => setShowMenuModal(false)}
              style={styles.menuCancelBtn}
            >
              <Text style={styles.menuCancelBtnText}>{t("common.cancel")}</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Modal>

      {/* Create Folder Modal */}
      <Modal statusBarTranslucent={Platform.OS === "android"} navigationBarTranslucent={Platform.OS === "android"}
        visible={showCreateModal}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setShowCreateModal(false);
          setFolderPublic(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <ThemePanel solid style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t("savedPosts.createCollection")}</Text>
            <TextInput
              placeholder={t("savedPosts.collectionNamePlaceholder")}
              placeholderTextColor="#A1A1AA"
              value={folderName}
              onChangeText={setFolderName}
              style={styles.modalInput}
              maxLength={50}
              autoFocus
            />
            <TextInput
              placeholder={t("savedPosts.descriptionPlaceholder")}
              placeholderTextColor="#A1A1AA"
              value={folderDesc}
              onChangeText={setFolderDesc}
              style={[styles.modalInput, { height: 70, textAlignVertical: "top" }]}
              multiline
              maxLength={200}
            />
            <View style={styles.publicRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.publicTitle}>{t("bookmarks.playlist.makePublic")}</Text>
                <Text style={styles.publicHint}>{t("bookmarks.playlist.makePublicHint")}</Text>
              </View>
              <CustomSwitch value={folderPublic} onValueChange={setFolderPublic} />
            </View>
            <View style={styles.modalButtons}>
              <TouchableOpacity
                onPress={() => {
                  setShowCreateModal(false);
                  setFolderPublic(false);
                }}
                style={styles.modalCancel}
              >
                <Text style={styles.modalCancelText}>{t("common.cancel")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleCreateFolder}
                disabled={!folderName.trim() || submitting}
                style={[styles.modalSubmit, (!folderName.trim() || submitting) && styles.disabledBtn]}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#1E1E1E" />
                ) : (
                  <Text style={styles.modalSubmitText}>{t("communities.create")}</Text>
                )}
              </TouchableOpacity>
            </View>
          </ThemePanel>
        </KeyboardAvoidingView>
      </Modal>

      {/* Edit Folder Modal */}
      <Modal statusBarTranslucent={Platform.OS === "android"} navigationBarTranslucent={Platform.OS === "android"}
        visible={showEditModal}
        transparent
        animationType="slide"
        onRequestClose={() => {
          setShowEditModal(false);
          setFolderPublic(false);
        }}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <ThemePanel solid style={styles.modalCard}>
            <Text style={styles.modalTitle}>{t("savedPosts.editCollection")}</Text>
            <TextInput
              placeholder={t("savedPosts.namePlaceholder")}
              placeholderTextColor="#A1A1AA"
              value={folderName}
              onChangeText={setFolderName}
              style={styles.modalInput}
              maxLength={50}
            />
            <TextInput
              placeholder={t("savedPosts.descriptionPlaceholder")}
              placeholderTextColor="#A1A1AA"
              value={folderDesc}
              onChangeText={setFolderDesc}
              style={[styles.modalInput, { height: 70, textAlignVertical: "top" }]}
              multiline
              maxLength={200}
            />
            <View style={styles.publicRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.publicTitle}>{t("bookmarks.playlist.makePublic")}</Text>
                <Text style={styles.publicHint}>{t("bookmarks.playlist.makePublicHint")}</Text>
              </View>
              <CustomSwitch value={folderPublic} onValueChange={setFolderPublic} />
            </View>
            <View style={styles.modalButtons}>
              <TouchableOpacity
                onPress={() => {
                  setShowEditModal(false);
                  setFolderPublic(false);
                }}
                style={styles.modalCancel}
              >
                <Text style={styles.modalCancelText}>{t("common.cancel")}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={handleEditFolder}
                disabled={!folderName.trim() || submitting}
                style={[styles.modalSubmit, (!folderName.trim() || submitting) && styles.disabledBtn]}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#1E1E1E" />
                ) : (
                  <Text style={styles.modalSubmitText}>{t("common.saveChanges")}</Text>
                )}
              </TouchableOpacity>
            </View>
          </ThemePanel>
        </KeyboardAvoidingView>
      </Modal>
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
    marginHorizontal: 16,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  savedSearchInput: { flex: 1, color: "#FFFFFF", fontSize: 14, padding: 0 },
  savedChipScroll: { flexGrow: 0, flexShrink: 0 },
  savedChipRow: { gap: 8, paddingHorizontal: 16, paddingVertical: 10, alignItems: "center" },
  savedChip: {
    paddingHorizontal: 14,
    height: 30,
    justifyContent: "center",
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.06)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
  },
  savedChipActive: { backgroundColor: "#FFFFFF", borderColor: "#FFFFFF" },
  savedChipText: { color: "#A1A1AA", fontSize: 12, lineHeight: 16, fontWeight: "600" },
  savedChipTextActive: { color: "#000000" },
  minimalCreateCard: {
    justifyContent: "flex-start",
    backgroundColor: "transparent",
    borderWidth: 0,
    borderStyle: "solid",
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: MINIMAL_HAIRLINE,
    marginHorizontal: -MINIMAL_INSET,
    paddingHorizontal: MINIMAL_INSET,
  },
  minimalFolderCardContent: {
    paddingHorizontal: 0,
  },
  minimalFolderIcon: {
    backgroundColor: "transparent",
    alignItems: "flex-start",
  },
  centerSpinner: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  gridContainer: {
    paddingHorizontal: 16,
    paddingBottom: 100,
  },
  row: {
    justifyContent: "space-between",
  },
  createCard: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "rgba(255,255,255,0.04)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    borderStyle: "dashed",
    borderRadius: 12,
    paddingVertical: 16,
    marginBottom: 16,
  },
  createCardText: {
    color: "#D4D4D8",
    fontSize: 14,
    fontWeight: "600",
  },
  folderCard: {
    width: "48%",
    backgroundColor: "rgba(255,255,255,0.04)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.06)",
    marginBottom: 16,
    overflow: "hidden",
  },
  folderCardContent: {
    padding: 14,
  },
  folderHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 12,
  },
  folderIconContainer: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.08)",
    alignItems: "center",
    justifyContent: "center",
  },
  folderTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  folderName: {
    color: "#F9FBFF",
    fontSize: 15,
    fontWeight: "700",
  },
  folderCount: {
    color: "#8B8D90",
    fontSize: 11,
    marginTop: 2,
  },
  folderDescription: {
    color: "#A6A9AC",
    fontSize: 12,
    marginTop: 6,
    lineHeight: 16,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: Platform.OS === "android" ? "transparent" : "rgba(0,0,0,0.6)",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
  },
  publicRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 4,
  },
  publicTitle: {
    color: "#F9FBFF",
    fontSize: 14,
    fontWeight: "600",
  },
  publicHint: {
    color: "#A6A9AC",
    fontSize: 12,
    marginTop: 2,
  },
  modalCard: {
    width: "100%",
    backgroundColor: "#161618",
    borderRadius: 20,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    padding: 24,
    gap: 14,
  },
  modalTitle: {
    color: "#F9FBFF",
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 4,
  },
  modalInput: {
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    borderRadius: 12,
    color: "#F9FBFF",
    paddingHorizontal: 16,
    height: 48,
    fontSize: 14,
  },
  modalButtons: {
    flexDirection: "row",
    gap: 12,
    marginTop: 6,
  },
  modalCancel: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.06)",
    alignItems: "center",
    justifyContent: "center",
  },
  modalCancelText: {
    color: "#F9FBFF",
    fontSize: 14,
    fontWeight: "600",
  },
  modalSubmit: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    backgroundColor: "#D4D4D8",
    alignItems: "center",
    justifyContent: "center",
  },
  modalSubmitText: {
    color: "#1E1E1E",
    fontSize: 14,
    fontWeight: "600",
  },
  disabledBtn: {
    opacity: 0.5,
  },
  menuContainer: {
    width: "85%",
    backgroundColor: "#161618",
    borderRadius: 18,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.08)",
    overflow: "hidden",
    padding: 6,
  },
  menuHeader: {
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255,255,255,0.08)",
  },
  menuTitle: {
    color: "#8B8D90",
    fontSize: 13,
    fontWeight: "600",
    textAlign: "center",
  },
  menuItem: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: "rgba(255,255,255,0.06)",
  },
  menuItemText: {
    color: "#F9FBFF",
    fontSize: 14,
    fontWeight: "600",
  },
  menuCancelBtn: {
    backgroundColor: "rgba(255,255,255,0.04)",
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 12,
    marginTop: 8,
    marginHorizontal: 10,
    marginBottom: 6,
  },
  menuCancelBtnText: {
    color: "#F9FBFF",
    fontSize: 14,
    fontWeight: "600",
  },
});

export default SavedPostsScreen;
