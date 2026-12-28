/**
 * My Files: a personal drive. The app side of the website's /app/files.
 *
 * Space used, filter chips, folders and files, a search drawer in the header
 * and a + button for uploads and new folders. Every row has an action sheet
 * (share, rename, move, star, open, delete; restore and erase in Trash).
 * Hold a row (or tap Select) to pick many; every delete asks first, and
 * "Delete for good" erases it everywhere and gives the space back.
 *
 * Uploads run in libs/driveUploads, so they keep going when the person leaves
 * this screen while the app stays open.
 *
 * Dark values only: System Light's tone pass flips the neutrals.
 */
import LoadErrorState from "../components/ui/LoadErrorState";
import { FOLDER_NAME_MAX } from "../libs/folder-name";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import * as DocumentPicker from "expo-document-picker";
import Icon, { type IconName } from "../components/ui/Icon";
import ThemeSurface from "../components/ui/ThemeSurface";
import ScreenHeader from "../components/ScreenHeader";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { DeHubRefreshControl } from "../components/Feed/DeHubRefreshControl";
import { KitButton, PageEmpty, PageSection, PageTabs, ThemeIcon, useKitColors, ScenePane } from "../components/page/PageKit";
import { FILES_INK, FileBadge, FilesSheet, SheetRow, errorText, relativeChecked, useWhen } from "../components/files/FilesParts";
import ShareSheet, { type ShareTarget } from "../components/files/ShareSheet";
import { useAuthState } from "../context/AuthContext";
import { useOpenSignIn } from "../hooks/useOpenSignIn";
import { useBackPress } from "../hooks/useBackPress";
import { toastError, toastSuccess } from "../libs/toast";
import { formatCount } from "../libs/format-count";
import {
  driveApi,
  formatBytes,
  kindFromName,
  type DriveFile,
  type DriveFolder,
  type DriveListing,
  type DriveSummary,
  type SharedWithMe,
} from "../services/drive.service";
import {
  clearFinishedUploads,
  dismissUpload,
  onUploadSaved,
  queueUploads,
  retryUpload,
  subscribeUploads,
  type UploadJob,
} from "../libs/driveUploads";

type Filter = "all" | "recent" | "shared" | "starred" | "with-me" | "trash";
type Item = { kind: "file"; file: DriveFile } | { kind: "folder"; folder: DriveFolder };
type MoveTarget = Item | { kind: "many"; ids: string[]; folderIds: string[] };
type DeleteAsk = { ids: string[]; folderIds: string[]; name: string | null; bytes: number; fromTrash: boolean };

const icon = (name: IconName) => (ink: string) => <Icon name={name} size={15} color={ink} />;

export default function MyFilesScreen() {
  const { t } = useTranslation();
  const { isSignedIn } = useAuthState();
  const openSignIn = useOpenSignIn();

  if (!isSignedIn) {
    return (
      <View style={styles.root}>
        <ScreenHeader title={t("myFiles.title")} icon="files" />
        <PageEmpty
          icon="files"
          title={t("myFiles.signInTitle")}
          body={t("myFiles.signInBody")}
          action={<KitButton label={t("myFiles.signIn")} onPress={() => openSignIn()} />}
        />
      </View>
    );
  }
  return <MyFilesSignedIn />;
}

function MyFilesSignedIn() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const c = useKitColors();
  const when = useWhen();

  const [filter, setFilter] = useState<Filter>("all");
  const [folderId, setFolderId] = useState<string | null>(null);
  const [summary, setSummary] = useState<DriveSummary | null>(null);
  const [listing, setListing] = useState<DriveListing | null>(null);
  const [withMe, setWithMe] = useState<SharedWithMe[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState("");
  const [uploads, setUploads] = useState<UploadJob[]>([]);

  const [addOpen, setAddOpen] = useState(false);
  const [folderOpen, setFolderOpen] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [actionItem, setActionItem] = useState<Item | null>(null);
  const [renameItem, setRenameItem] = useState<Item | null>(null);
  const [moveItem, setMoveItem] = useState<MoveTarget | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [selectMode, setSelectMode] = useState(false);
  const [deleteAsk, setDeleteAsk] = useState<DeleteAsk | null>(null);
  const [shareTarget, setShareTarget] = useState<ShareTarget | null>(null);
  const [spaceOpen, setSpaceOpen] = useState(false);
  const [uploadsOpen, setUploadsOpen] = useState(false);

  const load = useCallback(async () => {
    try {
      setFailed(false);
      const [s, l] = await Promise.all([
        driveApi.summary(),
        filter === "with-me" ? Promise.resolve(null) : driveApi.list({ folderId, filter, q: query.trim() || undefined }),
      ]);
      setSummary(s);
      setListing(l);
      if (filter === "with-me") setWithMe(await driveApi.sharedWithMe());
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [folderId, filter, query]);

  useEffect(() => {
    const id = setTimeout(() => { void load(); }, query ? 250 : 0);
    return () => clearTimeout(id);
  }, [load, query]);
  useEffect(() => subscribeUploads(setUploads), []);
  useEffect(() => onUploadSaved((job) => {
    toastSuccess(t("myFiles.savedToast", { name: job.name }));
    void load();
  }), [load, t]);

  const quota = summary?.quota;
  const full = !!quota && quota.freeBytes <= 0;
  const path = listing?.path ?? [];

  const clearSelection = useCallback(() => { setSelected(new Set()); setSelectMode(false); }, []);

  const go = (next: Filter, folder: string | null = null) => {
    clearSelection();
    // Already there: nothing new would be asked for, and the list would wait forever.
    if (next === filter && folder === folderId) return;
    setFilter(next);
    setFolderId(folder);
    setListing(null);
    setLoading(true);
  };

  const upLevel = useCallback(() => {
    setSelected(new Set());
    setSelectMode(false);
    const parent = path.length > 1 ? path[path.length - 2].id : null;
    setFolderId(parent);
    setListing(null);
    setLoading(true);
  }, [path]);
  useBackPress(clearSelection, selectMode);
  useBackPress(upLevel, !!folderId && !selectMode);

  const pickFiles = async () => {
    setAddOpen(false);
    if (full) { setSpaceOpen(true); return; }
    try {
      const res = await DocumentPicker.getDocumentAsync({ multiple: true, copyToCacheDirectory: true, type: "*/*" });
      if (res.canceled || !res.assets?.length) return;
      const files = res.assets.map((a) => ({ uri: a.uri, name: a.name, size: a.size ?? 0, mimeType: a.mimeType }));
      if (quota && files.reduce((n, f) => n + f.size, 0) > quota.freeBytes) { setSpaceOpen(true); return; }
      queueUploads(files, folderId, summary?.maxFileBytes);
    } catch (err) {
      toastError(errorText(t, err));
    }
  };

  const createFolder = async () => {
    const name = folderName.trim();
    if (!name) return;
    try {
      await driveApi.createFolder(name, folderId);
      setFolderOpen(false);
      setFolderName("");
      void load();
    } catch (err) { toastError(errorText(t, err)); }
  };

  const act = async (fn: () => Promise<unknown>) => {
    setActionItem(null);
    try { await fn(); void load(); } catch (err) { toastError(errorText(t, err)); }
  };

  const bulkFor = (item: Item, action: "trash" | "restore" | "star" | "unstar" | "erase") =>
    act(() => driveApi.bulk(item.kind === "file" ? { action, ids: [item.file.id], folderIds: [] } : { action, ids: [], folderIds: [item.folder.id] }));

  const openFile = async (file: DriveFile) => {
    setActionItem(null);
    try {
      const { url } = await driveApi.download(file.id);
      await Linking.openURL(url);
    } catch (err) { toastError(errorText(t, err)); }
  };

  const emptyTrash = () => act(() => driveApi.emptyTrash());

  const toggle = (id: string) => {
    setSelectMode(true);
    setSelected((cur) => {
      const next = new Set(cur);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const askDelete = (ids: string[], folderIds: string[]) => {
    if (!ids.length && !folderIds.length) return;
    setActionItem(null);
    const picked = ids.map((id) => (listing?.files ?? []).find((f) => f.id === id)).filter(Boolean) as DriveFile[];
    const folderNames = folderIds.map((id) => (listing?.folders ?? []).find((f) => f.id === id)?.name).filter(Boolean) as string[];
    const n = ids.length + folderIds.length;
    setDeleteAsk({
      ids,
      folderIds,
      name: n === 1 ? (picked[0]?.name || folderNames[0] || null) : null,
      // Folder sizes are not in the listing, so only files-only deletes show the space line.
      bytes: folderIds.length ? 0 : picked.reduce((sum, f) => sum + (f.size || 0), 0),
      fromTrash: filter === "trash" || (picked.length === n && picked.every((f) => !!f.trashedAt)),
    });
  };
  const askDeleteItem = (item: Item) => askDelete(item.kind === "file" ? [item.file.id] : [], item.kind === "folder" ? [item.folder.id] : []);

  const confirmDelete = async (mode: "erase" | "trash") => {
    const ask = deleteAsk;
    if (!ask) return;
    setDeleteAsk(null);
    try {
      await driveApi.bulk({ action: mode, ids: ask.ids, folderIds: ask.folderIds });
      clearSelection();
      if (mode === "erase") toastSuccess(ask.bytes ? t("myFiles.deletedToastSize", { size: formatBytes(ask.bytes) }) : t("myFiles.deletedToast"));
      void load();
    } catch (err) { toastError(errorText(t, err)); }
  };

  const selIds = (listing?.files ?? []).filter((f) => selected.has(f.id)).map((f) => f.id);
  const selFolderIds = (listing?.folders ?? []).filter((f) => selected.has(f.id)).map((f) => f.id);
  const selFiles = (listing?.files ?? []).filter((f) => selected.has(f.id));

  const bulkSelected = async (action: "restore" | "star" | "unstar") => {
    try {
      await driveApi.bulk({ action, ids: selIds, folderIds: action === "restore" ? selFolderIds : [] });
      clearSelection();
      void load();
    } catch (err) { toastError(errorText(t, err)); }
  };

  const filters: { id: Filter; label: string; icon: (ink: string) => React.ReactNode }[] = [
    { id: "all", label: t("myFiles.filterAll"), icon: icon("Folder") },
    { id: "recent", label: t("myFiles.filterRecent"), icon: icon("Clock") },
    { id: "shared", label: t("myFiles.filterShared"), icon: icon("Link2") },
    { id: "starred", label: t("myFiles.filterStarred"), icon: icon("Star") },
    { id: "with-me", label: t("myFiles.filterSharedWithMe"), icon: icon("Users") },
    { id: "trash", label: t("myFiles.filterTrash"), icon: icon("Trash2") },
  ];

  const folders = listing?.folders ?? [];
  const files = listing?.files ?? [];
  const empty = !loading && !failed && filter === "all" && !folderId && !query && !folders.length && !files.length;
  const running = uploads.filter((u) => u.state === "uploading" || u.state === "waiting").length;
  const stuck = uploads.filter((u) => u.state === "failed" || u.state === "offline" || u.state === "full" || u.state === "too_big");
  const runningLabel = running === 1 ? t("myFiles.uploadingOne") : t("myFiles.uploadingCount", { n: formatCount(running) });
  const itemCount = files.length + folders.length;
  const title = selectMode ? t("myFiles.selected", { n: formatCount(selected.size) }) : path.length ? path[path.length - 1].name : t("myFiles.title");

  const spaceBlock = quota ? (
    <ScenePane edge openStyle={{ paddingTop: 4, paddingBottom: 8, paddingHorizontal: 4 }}><View style={styles.block}>
      <View style={styles.spaceHead}>
        <Text style={styles.spaceUsed}>{t("myFiles.usedOf", { used: formatBytes(quota.usedBytes), limit: formatBytes(quota.limitBytes) })}</Text>
        <Pressable onPress={() => setSpaceOpen(true)} hitSlop={12} accessibilityRole="button" style={styles.textButton}>
          <Text style={styles.link}>{t("myFiles.getMore")}</Text>
        </Pressable>
      </View>
      <View style={[styles.bar, { backgroundColor: c.chipBg }]}>
        <View style={[styles.barFill, { backgroundColor: full ? "#FB7185" : "#FFFFFF", width: `${Math.min(100, Math.max(1.5, quota.limitBytes ? (quota.usedBytes / quota.limitBytes) * 100 : 0))}%` }]} />
      </View>
      <View style={styles.footLine}>
        <Icon name="Network" size={13} color={FILES_INK.dim} />
        <Text style={styles.foot} numberOfLines={2}>
          {!summary || summary.files === 0
            ? t("myFiles.emptyFoot")
            : summary.copies.making
              ? t("myFiles.copiesNone")
              : t("myFiles.copiesLine", { n: formatCount(summary.copies.copies), when: relativeChecked(summary.copies.lastChecked, t) })}
        </Text>
      </View>
    </View></ScenePane>
  ) : null;

  const fullBanner = full ? (
    <View style={[styles.banner, { backgroundColor: c.chipBg, borderColor: c.hairline }]}>
      <Icon name="CircleAlert" size={16} color="#FDA4AF" />
      <View style={{ flex: 1 }}>
        <Text style={styles.bannerTitle}>{t("myFiles.fullTitle")}</Text>
        <Text style={styles.bannerBody}>{t("myFiles.fullBody")}</Text>
        <View style={styles.bannerActions}>
          <KitButton label={t("myFiles.getMore")} variant="quiet" onPress={() => setSpaceOpen(true)} />
          {summary?.trash.files ? <KitButton label={t("myFiles.emptyTrash")} variant="quiet" onPress={() => go("trash")} /> : null}
        </View>
      </View>
    </View>
  ) : null;

  const uploadStrip = uploads.length ? (
    <View style={[styles.strip, { backgroundColor: c.chipBg, borderColor: c.hairline }]}>
      <Pressable onPress={() => setUploadsOpen(true)} accessibilityRole="button" style={styles.stripHead}>
        <Icon name="Upload" size={16} color="#FFFFFF" />
        <Text style={styles.stripText} numberOfLines={1}>
          {running ? runningLabel : uploads.map((u) => u.name).join(", ")}
        </Text>
        <Icon name="ChevronRight" size={16} color={FILES_INK.faint} />
      </Pressable>
      {stuck.map((u) => <UploadRow key={u.key} job={u} compact />)}
    </View>
  ) : null;

  const breadcrumb = path.length ? (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.crumbs}>
      <Pressable onPress={() => go(filter === "trash" ? "trash" : "all")} hitSlop={8} style={styles.crumb} accessibilityRole="button">
        <Text style={styles.crumbText}>{t("myFiles.title")}</Text>
      </Pressable>
      {path.map((p, i) => (
        <View key={p.id} style={styles.crumbPart}>
          <Icon name="ChevronRight" size={13} color={FILES_INK.faint} />
          <Pressable onPress={() => { setFolderId(p.id); setLoading(true); }} hitSlop={8} style={styles.crumb} accessibilityRole="button">
            <Text style={[styles.crumbText, i === path.length - 1 && { color: "#FFFFFF" }]} numberOfLines={1}>{p.name}</Text>
          </Pressable>
        </View>
      ))}
    </ScrollView>
  ) : null;

  const trashHead = filter === "trash" && listing ? (
    <View style={styles.trashHead}>
      <Text style={[styles.foot, { flex: 1 }]}>{t("myFiles.trashNote", { days: listing.trashDays || 30 })}</Text>
      {files.length || folders.length ? <KitButton label={t("myFiles.emptyTrash")} variant="quiet" onPress={emptyTrash} /> : null}
    </View>
  ) : null;

  const tick = (id: string) => (
    <Pressable
      onPress={() => toggle(id)}
      hitSlop={4}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: selected.has(id) }}
      style={styles.more}
    >
      <View style={[styles.tick, selected.has(id) ? styles.tickOn : { borderColor: FILES_INK.faint }]}>
        {selected.has(id) ? <Icon name="Check" size={14} color="#0B0B0C" /> : null}
      </View>
    </Pressable>
  );

  const moreButton = (item: Item) => selectMode ? tick(item.kind === "file" ? item.file.id : item.folder.id) : (
    <Pressable
      onPress={() => setActionItem(item)}
      hitSlop={4}
      accessibilityRole="button"
      accessibilityLabel={t("myFiles.more")}
      style={styles.more}
    >
      <Icon name="Ellipsis" size={18} color={FILES_INK.dim} />
    </Pressable>
  );

  const selectAction = itemCount ? (
    <Pressable
      onPress={() => (selectMode && selected.size < itemCount
        ? setSelected(new Set([...folders.map((f) => f.id), ...files.map((f) => f.id)]))
        : selectMode ? clearSelection() : setSelectMode(true))}
      hitSlop={8}
      accessibilityRole="button"
      style={styles.textButton}
    >
      <Text style={styles.link}>{selectMode ? (selected.size < itemCount ? t("myFiles.selectAll") : t("myFiles.done")) : t("myFiles.select")}</Text>
    </Pressable>
  ) : null;

  const folderRows = folders.length ? (
    <PageSection title={t("myFiles.folders")} action={selectAction}>
      {folders.map((f, i) => (
        <View key={f.id} style={[styles.row, { borderBottomColor: c.hairline, borderBottomWidth: i === folders.length - 1 ? 0 : StyleSheet.hairlineWidth }]}>
          <Pressable
            onPress={() => {
              if (selectMode) { toggle(f.id); return; }
              if (filter === "trash") { setActionItem({ kind: "folder", folder: f }); return; }
              setFolderId(f.id);
              setLoading(true);
            }}
            onLongPress={() => toggle(f.id)}
            accessibilityRole="button"
            accessibilityLabel={f.name}
            style={styles.rowMain}
          >
            <View style={[styles.folderTile, { backgroundColor: c.chipBg }]}>
              <ThemeIcon icon="files" size={28} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.rowName} numberOfLines={1}>{f.name}</Text>
              <View style={styles.meta}>
                {f.shared ? <Icon name="Users" size={12} color={FILES_INK.dim} /> : null}
                <Text style={styles.metaText}>{when(filter === "trash" ? f.trashedAt : f.createdAt)}</Text>
              </View>
            </View>
          </Pressable>
          {moreButton({ kind: "folder", folder: f })}
        </View>
      ))}
    </PageSection>
  ) : null;

  const fileRows = files.length ? (
    <PageSection title={filter === "all" && !folderId ? t("myFiles.recent") : t("myFiles.files")} action={folders.length ? undefined : selectAction}>
      {files.map((f, i) => (
        <View key={f.id} style={[styles.row, { borderBottomColor: c.hairline, borderBottomWidth: i === files.length - 1 ? 0 : StyleSheet.hairlineWidth }]}>
          <Pressable
            onPress={() => (selectMode ? toggle(f.id) : setActionItem({ kind: "file", file: f }))}
            onLongPress={() => toggle(f.id)}
            accessibilityRole="button"
            accessibilityLabel={f.name}
            style={styles.rowMain}
          >
            <FileBadge name={f.name} kind={f.kind} size={48} thumb id={f.id} bytes={f.size} trashedAt={f.trashedAt} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.rowName} numberOfLines={1}>{f.name}</Text>
              <View style={styles.meta}>
                <Icon name={f.shared ? "Link2" : "Lock"} size={12} color={FILES_INK.dim} />
                <Text style={styles.metaText} numberOfLines={1}>
                  {formatBytes(f.size)} · {when(filter === "trash" ? f.trashedAt : f.createdAt)}
                </Text>
                {f.starred ? <Icon name="Star" size={12} color={FILES_INK.dim} fill={FILES_INK.dim} /> : null}
              </View>
            </View>
          </Pressable>
          {moreButton({ kind: "file", file: f })}
        </View>
      ))}
    </PageSection>
  ) : null;

  const withMeRows = filter === "with-me" ? (
    withMe && withMe.length ? (
      <PageSection>
        {withMe.map((s, i) => (
          <Pressable
            key={s.slug}
            onPress={() => { void Linking.openURL(`https://riftn.com/f/${s.slug}`); }}
            accessibilityRole="button"
            style={[styles.row, { borderBottomColor: c.hairline, borderBottomWidth: i === withMe.length - 1 ? 0 : StyleSheet.hairlineWidth }]}
          >
            {s.file ? <FileBadge name={s.file.name} kind={s.file.kind} /> : <View style={[styles.folderTile, { backgroundColor: c.chipBg }]}><ThemeIcon icon="files" size={28} /></View>}
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={styles.rowName} numberOfLines={1}>{s.file?.name || s.folder?.name}</Text>
              <Text style={styles.metaText} numberOfLines={1}>
                {s.owner.username ? `@${s.owner.username}` : ""}{s.file ? ` · ${formatBytes(s.file.size)}` : ""}
              </Text>
            </View>
            <Icon name="ChevronRight" size={16} color={FILES_INK.faint} />
          </Pressable>
        ))}
      </PageSection>
    ) : withMe ? <PageEmpty icon="files" title={t("myFiles.sharedEmpty")} /> : null
  ) : null;

  const emptyList = !loading && !failed && !empty && filter !== "with-me" && !folders.length && !files.length ? (
    <PageEmpty icon="files" title={query ? t("myFiles.noResults") : filter === "trash" ? t("myFiles.trashEmpty") : t("myFiles.nothingHere")} />
  ) : null;

  const emptyState = empty ? (
    <PageEmpty
      icon={<ThemeIcon icon="files" size={96} style={{ marginBottom: 16 }} />}
      title={t("myFiles.emptyTitle")}
      action={<KitButton label={t("myFiles.uploadFiles")} icon={<Icon name="Upload" size={16} color="#0B0B0C" />} onPress={pickFiles} />}
    />
  ) : null;

  return (
    <View style={styles.root}>
      <ScreenHeader
        title={title}
        icon="files"
        onBackPress={selectMode ? clearSelection : folderId ? upLevel : undefined}
        rightContent={selectMode ? (
          <Pressable
            onPress={clearSelection}
            hitSlop={10}
            style={styles.headerButton}
            accessibilityRole="button"
            accessibilityLabel={t("myFiles.done")}
          >
            <Icon name="X" size={20} color="#FFFFFF" />
          </Pressable>
        ) : (
          <Pressable
            onPress={() => (full ? setSpaceOpen(true) : setAddOpen(true))}
            hitSlop={10}
            style={styles.headerButton}
            accessibilityRole="button"
            accessibilityLabel={t("myFiles.upload")}
          >
            <Icon name="Plus" size={20} color="#FFFFFF" />
          </Pressable>
        )}
      >
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder={t("myFiles.search")}
          placeholderTextColor="#71717A"
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          accessibilityLabel={t("myFiles.search")}
          style={[styles.search, { backgroundColor: c.chipBg, borderColor: c.hairline }]}
        />
      </ScreenHeader>

      <ScrollView
        contentContainerStyle={{ paddingBottom: insets.bottom + 96, paddingTop: 8 }}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        refreshControl={<DeHubRefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void load(); }} tintColor="#ffffff" />}
      >
        {emptyState || (
          <>
            {spaceBlock}
            {fullBanner ? <View style={styles.pad}>{fullBanner}</View> : null}
            {uploadStrip ? <View style={styles.pad}>{uploadStrip}</View> : null}
            <PageTabs tabs={filters} value={filter} onChange={(id) => go(id)} style={c.flat ? undefined : { paddingTop: 0, paddingBottom: 10 }} />
            {breadcrumb}
            {trashHead}
            {loading && !listing && filter !== "with-me" ? <PageContentSkeleton count={6} /> : null}
            {failed ? (
              <LoadErrorState art="files" onRetry={() => { setLoading(true); void load(); }} />
            ) : null}
            {withMeRows}
            {folderRows}
            {fileRows}
            {emptyList}
          </>
        )}
      </ScrollView>

      {selectMode && selected.size ? (
        <View style={[styles.selBar, { bottom: insets.bottom + 84, borderColor: c.hairline }]}>
          <ThemeSurface radius={14} />
          {filter === "trash" ? (
            <>
              <BarButton icon="RotateCcw" label={t("myFiles.restore")} onPress={() => void bulkSelected("restore")} />
              <BarButton icon="Trash2" label={t("myFiles.eraseNow")} danger onPress={() => askDelete(selIds, selFolderIds)} />
            </>
          ) : (
            <>
              <BarButton icon="FolderInput" label={t("myFiles.move")} onPress={() => setMoveItem({ kind: "many", ids: selIds, folderIds: selFolderIds })} />
              {selFiles.length ? (
                <BarButton icon="Star" label={selFiles.every((f) => f.starred) ? t("myFiles.unstar") : t("myFiles.star")} onPress={() => void bulkSelected(selFiles.every((f) => f.starred) ? "unstar" : "star")} />
              ) : null}
              <BarButton icon="Trash2" label={t("myFiles.delete")} danger onPress={() => askDelete(selIds, selFolderIds)} />
            </>
          )}
        </View>
      ) : null}

      <FilesSheet
        visible={!!deleteAsk}
        onClose={() => setDeleteAsk(null)}
        title={deleteAsk?.name ? t("myFiles.deleteTitleOne", { name: deleteAsk.name }) : t("myFiles.deleteTitleMany", { n: formatCount((deleteAsk?.ids.length ?? 0) + (deleteAsk?.folderIds.length ?? 0)) })}
        subtitle={deleteAsk?.bytes ? t("myFiles.deleteBodySize", { size: formatBytes(deleteAsk.bytes) }) : t("myFiles.deleteBody")}
      >
        <KitButton label={t("myFiles.deleteForGood")} icon={<Icon name="Trash2" size={16} color="#0B0B0C" />} onPress={() => void confirmDelete("erase")} />
        {deleteAsk && !deleteAsk.fromTrash ? (
          <KitButton label={t("myFiles.trashInstead")} variant="quiet" onPress={() => void confirmDelete("trash")} style={{ marginTop: 10 }} />
        ) : null}
        <KitButton label={t("myFiles.cancel")} variant="quiet" onPress={() => setDeleteAsk(null)} style={{ marginTop: 10 }} />
      </FilesSheet>

      <FilesSheet visible={addOpen} onClose={() => setAddOpen(false)} title={t("myFiles.addTitle")} subtitle={t("myFiles.addBody")}>
        <SheetRow icon={<Icon name="Upload" size={18} color="#FFFFFF" />} label={t("myFiles.uploadFiles")} onPress={pickFiles} />
        <SheetRow icon={<Icon name="FolderPlus" size={18} color="#FFFFFF" />} label={t("myFiles.newFolder")} onPress={() => { setAddOpen(false); setFolderOpen(true); }} last />
      </FilesSheet>

      <FilesSheet visible={folderOpen} onClose={() => setFolderOpen(false)} title={t("myFiles.newFolder")}>
        <TextInput
          value={folderName}
          onChangeText={setFolderName}
          placeholder={t("myFiles.folderName")}
          placeholderTextColor="#71717A"
          maxLength={FOLDER_NAME_MAX}
          autoFocus
          onSubmitEditing={createFolder}
          style={[styles.input, { backgroundColor: c.chipBg, borderColor: c.hairline }]}
        />
        <KitButton label={t("myFiles.create")} onPress={createFolder} disabled={!folderName.trim()} style={{ marginTop: 16 }} />
      </FilesSheet>

      <ActionSheet
        item={actionItem}
        inTrash={filter === "trash"}
        onClose={() => setActionItem(null)}
        onOpenFolder={(f) => { setActionItem(null); setFolderId(f.id); setLoading(true); }}
        onShare={(item) => {
          setActionItem(null);
          setShareTarget(item.kind === "file" ? { kind: "file", id: item.file.id, name: item.file.name } : { kind: "folder", id: item.folder.id, name: item.folder.name });
        }}
        onRename={(item) => { setActionItem(null); setRenameItem(item); }}
        onMove={(item) => { setActionItem(null); setMoveItem(item); }}
        onStar={(file) => act(() => driveApi.updateFile(file.id, { starred: !file.starred }))}
        onOpenFile={openFile}
        onTrash={askDeleteItem}
        onRestore={(item) => bulkFor(item, "restore")}
        onErase={askDeleteItem}
      />

      <RenameSheet item={renameItem} onClose={() => setRenameItem(null)} onDone={() => { setRenameItem(null); void load(); }} />

      <MoveSheet
        item={moveItem}
        onClose={() => setMoveItem(null)}
        onPick={async (target) => {
          const item = moveItem;
          if (!item) return;
          try {
            await driveApi.bulk(item.kind === "many"
              ? { action: "move", ids: item.ids, folderIds: item.folderIds, folderId: target }
              : item.kind === "file"
                ? { action: "move", ids: [item.file.id], folderIds: [], folderId: target }
                : { action: "move", ids: [], folderIds: [item.folder.id], folderId: target });
            setMoveItem(null);
            clearSelection();
            void load();
          } catch (err) { toastError(errorText(t, err)); }
        }}
      />

      <ShareSheet target={shareTarget} onClose={() => setShareTarget(null)} onChanged={() => void load()} />

      <FilesSheet
        visible={uploadsOpen && uploads.length > 0}
        onClose={() => setUploadsOpen(false)}
        title={running ? runningLabel : t("myFiles.upload")}
      >
        {uploads.map((u) => <UploadRow key={u.key} job={u} />)}
        <View style={[styles.banner, { backgroundColor: c.chipBg, borderColor: c.hairline, marginTop: 12 }]}>
          <Icon name="Shield" size={16} color="#FFFFFF" />
          <View style={{ flex: 1 }}>
            <Text style={styles.bannerTitle}>{t("myFiles.lockedTitle")}</Text>
            <Text style={styles.bannerBody}>{t("myFiles.lockedBody")}</Text>
          </View>
        </View>
        <Text style={[styles.foot, { marginTop: 12 }]}>{t("myFiles.keepGoingApp")}</Text>
        {uploads.some((u) => u.state === "saved") ? (
          <KitButton label={t("myFiles.clear")} variant="quiet" onPress={clearFinishedUploads} style={{ marginTop: 12 }} />
        ) : null}
      </FilesSheet>

      <SpaceSheet visible={spaceOpen} onClose={() => setSpaceOpen(false)} summary={summary} onOpenFile={(f) => { setSpaceOpen(false); setActionItem({ kind: "file", file: f }); }} />
    </View>
  );
}

function UploadRow({ job, compact }: { job: UploadJob; compact?: boolean }) {
  const { t } = useTranslation();
  const c = useKitColors();
  const pct = Math.round(job.progress * 100);
  const line =
    job.state === "waiting" ? t("myFiles.stateWaiting")
    : job.state === "uploading" ? t("myFiles.stateUploading", { pct })
    : job.state === "saved" ? t("myFiles.stateSaved")
    : job.state === "offline" ? t("myFiles.stateOffline")
    : job.state === "full" ? t("myFiles.stateFull")
    : job.state === "too_big" ? t("myFiles.stateTooBig")
    : t("myFiles.stateFailed");
  const tone = job.state === "saved" ? FILES_INK.ok : job.state === "failed" || job.state === "full" || job.state === "too_big" ? FILES_INK.danger : FILES_INK.dim;
  return (
    <View style={[styles.uploadRow, compact && { paddingVertical: 6 }]}>
      <FileBadge name={job.name} kind={job.file?.kind ?? kindFromName(job.name)} size={compact ? 32 : 40} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={styles.rowName} numberOfLines={1}>{job.name}</Text>
        <Text style={[styles.metaText, { color: tone }]} numberOfLines={2}>{line}</Text>
        {job.state === "uploading" ? (
          <View style={[styles.bar, { backgroundColor: c.chipBg, height: 4, marginTop: 6 }]}>
            <View style={[styles.barFill, { backgroundColor: "#FFFFFF", width: `${pct}%` }]} />
          </View>
        ) : null}
      </View>
      {job.state === "failed" || job.state === "offline" ? (
        <Pressable onPress={() => retryUpload(job.key)} accessibilityRole="button" style={[styles.retry, { backgroundColor: c.chipBg, borderColor: c.hairline }]}>
          <Text style={styles.retryText}>{t("myFiles.retry")}</Text>
        </Pressable>
      ) : null}
      <Pressable onPress={() => dismissUpload(job.key)} accessibilityRole="button" accessibilityLabel={t("myFiles.cancel")} style={styles.more}>
        <Icon name={job.state === "saved" ? "Check" : "X"} size={16} color={job.state === "saved" ? FILES_INK.ok : FILES_INK.dim} />
      </Pressable>
    </View>
  );
}

function BarButton({ icon, label, onPress, danger }: { icon: IconName; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.barButton, { opacity: pressed ? 0.7 : 1 }]}>
      <Icon name={icon} size={18} color={danger ? FILES_INK.danger : "#FFFFFF"} />
      <Text style={[styles.barLabel, danger && { color: FILES_INK.danger }]} numberOfLines={1}>{label}</Text>
    </Pressable>
  );
}

function ActionSheet({ item, inTrash, onClose, onOpenFolder, onShare, onRename, onMove, onStar, onOpenFile, onTrash, onRestore, onErase }: {
  item: Item | null;
  inTrash: boolean;
  onClose: () => void;
  onOpenFolder: (f: DriveFolder) => void;
  onShare: (item: Item) => void;
  onRename: (item: Item) => void;
  onMove: (item: Item) => void;
  onStar: (file: DriveFile) => void;
  onOpenFile: (file: DriveFile) => void;
  onTrash: (item: Item) => void;
  onRestore: (item: Item) => void;
  onErase: (item: Item) => void;
}) {
  const { t } = useTranslation();
  const when = useWhen();
  const last = React.useRef<Item | null>(null);
  if (item) last.current = item;
  const shown = item ?? last.current;
  if (!shown) return null;
  const name = shown.kind === "file" ? shown.file.name : shown.folder.name;
  const trashed = inTrash || (shown.kind === "file" ? !!shown.file.trashedAt : !!shown.folder.trashedAt);
  const subtitle = shown.kind === "file" ? `${formatBytes(shown.file.size)} · ${when(shown.file.createdAt)}` : undefined;
  const ic = (n: IconName, danger?: boolean) => <Icon name={n} size={18} color={danger ? FILES_INK.danger : "#FFFFFF"} />;

  type Row = { key: string; icon: React.ReactNode; label: string; onPress: () => void; danger?: boolean };
  const rows: Row[] = trashed
    ? [
        { key: "restore", icon: ic("RotateCcw"), label: t("myFiles.restore"), onPress: () => onRestore(shown) },
        { key: "erase", icon: ic("Trash2", true), label: t("myFiles.eraseNow"), onPress: () => onErase(shown), danger: true },
      ]
    : [
        ...(shown.kind === "folder" ? [{ key: "open", icon: ic("Folder"), label: t("myFiles.linkOpen"), onPress: () => onOpenFolder(shown.folder) }] : []),
        ...(shown.kind === "file" ? [{ key: "download", icon: ic("Download"), label: t("myFiles.download"), onPress: () => onOpenFile(shown.file) }] : []),
        { key: "share", icon: ic("Share2"), label: t("myFiles.share"), onPress: () => onShare(shown) },
        { key: "rename", icon: ic("Pencil"), label: t("myFiles.rename"), onPress: () => onRename(shown) },
        { key: "move", icon: ic("FolderInput"), label: t("myFiles.move"), onPress: () => onMove(shown) },
        ...(shown.kind === "file"
          ? [{ key: "star", icon: ic("Star"), label: shown.file.starred ? t("myFiles.unstar") : t("myFiles.star"), onPress: () => onStar(shown.file) }]
          : []),
        { key: "delete", icon: ic("Trash2", true), label: t("myFiles.delete"), onPress: () => onTrash(shown), danger: true },
      ];

  return (
    <FilesSheet visible={!!item} onClose={onClose} title={name} subtitle={subtitle}>
      {rows.map((r, i) => (
        <SheetRow key={r.key} icon={r.icon} label={r.label} onPress={r.onPress} danger={r.danger} last={i === rows.length - 1} />
      ))}
    </FilesSheet>
  );
}

function RenameSheet({ item, onClose, onDone }: { item: Item | null; onClose: () => void; onDone: () => void }) {
  const { t } = useTranslation();
  const c = useKitColors();
  const [name, setName] = useState("");
  useEffect(() => {
    if (item) setName(item.kind === "file" ? item.file.name : item.folder.name);
  }, [item]);
  const save = async () => {
    const next = name.trim();
    if (!item || !next) return;
    try {
      if (item.kind === "file") await driveApi.updateFile(item.file.id, { name: next });
      else await driveApi.renameFolder(item.folder.id, next);
      onDone();
    } catch (err) { toastError(errorText(t, err)); }
  };
  return (
    <FilesSheet visible={!!item} onClose={onClose} title={t("myFiles.rename")}>
      <TextInput
        value={name}
        onChangeText={setName}
        autoFocus
        maxLength={item?.kind === "folder" ? FOLDER_NAME_MAX : 200}
        onSubmitEditing={save}
        accessibilityLabel={item?.kind === "folder" ? t("myFiles.folderName") : t("myFiles.fileName")}
        style={[styles.input, { backgroundColor: c.chipBg, borderColor: c.hairline }]}
      />
      <KitButton label={t("myFiles.save")} onPress={save} disabled={!name.trim()} style={{ marginTop: 16 }} />
    </FilesSheet>
  );
}

function MoveSheet({ item, onClose, onPick }: { item: MoveTarget | null; onClose: () => void; onPick: (folderId: string | null) => void }) {
  const { t } = useTranslation();
  const [at, setAt] = useState<string | null>(null);
  const [path, setPath] = useState<{ id: string; name: string }[]>([]);
  const [folders, setFolders] = useState<DriveFolder[]>([]);
  const excludeKey = item?.kind === "folder" ? item.folder.id : item?.kind === "many" ? item.folderIds.join(",") : "";
  const exclude = useMemo(() => new Set(excludeKey ? excludeKey.split(",") : []), [excludeKey]);
  useEffect(() => { if (item) setAt(null); }, [item]);
  useEffect(() => {
    if (!item) return;
    let live = true;
    driveApi.list({ folderId: at, filter: "all" })
      .then((l) => { if (live) { setFolders(l.folders.filter((f) => !exclude.has(f.id))); setPath(l.path); } })
      .catch(() => { if (live) setFolders([]); });
    return () => { live = false; };
  }, [item, at, exclude]);
  const crumbs = useMemo(() => [{ id: null as string | null, name: t("myFiles.topLevel") }, ...path], [path, t]);
  return (
    <FilesSheet visible={!!item} onClose={onClose} title={t("myFiles.moveTo")}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.crumbs, { paddingHorizontal: 0 }]}>
        {crumbs.map((p, i) => (
          <View key={p.id ?? "top"} style={styles.crumbPart}>
            {i ? <Icon name="ChevronRight" size={13} color={FILES_INK.faint} /> : null}
            <Pressable onPress={() => setAt(p.id)} hitSlop={8} style={styles.crumb} accessibilityRole="button">
              <Text style={[styles.crumbText, i === crumbs.length - 1 && { color: "#FFFFFF" }]} numberOfLines={1}>{p.name}</Text>
            </Pressable>
          </View>
        ))}
      </ScrollView>
      {folders.map((f, i) => (
        <SheetRow key={f.id} icon={<Icon name="Folder" size={18} color="#FFFFFF" />} label={f.name} onPress={() => setAt(f.id)} last={i === folders.length - 1} />
      ))}
      <KitButton label={t("myFiles.moveHere")} onPress={() => onPick(at)} style={{ marginTop: 16 }} />
    </FilesSheet>
  );
}

function SpaceSheet({ visible, onClose, summary, onOpenFile }: { visible: boolean; onClose: () => void; summary: DriveSummary | null; onOpenFile: (f: DriveFile) => void }) {
  const { t } = useTranslation();
  const c = useKitColors();
  const [biggest, setBiggest] = useState<DriveFile[]>([]);
  useEffect(() => {
    if (!visible) return;
    let live = true;
    driveApi.biggest().then((list) => { if (live) setBiggest(list); }).catch(() => { if (live) setBiggest([]); });
    return () => { live = false; };
  }, [visible]);
  const q = summary?.quota;
  return (
    <FilesSheet
      visible={visible}
      onClose={onClose}
      title={t("myFiles.storage")}
      subtitle={q ? t("myFiles.usedOf", { used: formatBytes(q.usedBytes), limit: formatBytes(q.limitBytes) }) : undefined}
    >
      {q ? (
        <>
          <DetailRow label={t("myFiles.freeSpace")} value={formatBytes(q.baseBytes)} />
          <DetailRow label={t("myFiles.badgeSpace")} value={q.badgeBytes ? `+${formatBytes(q.badgeBytes)}` : "—"} last />
        </>
      ) : null}
      <Text style={[styles.bannerBody, { marginTop: 12, color: "#D4D4D8" }]}>{t("myFiles.morePaid")}</Text>
      {biggest.length ? (
        <>
          <Text style={styles.sheetLabel}>{t("myFiles.biggest")}</Text>
          {biggest.map((f) => (
            <Pressable key={f.id} onPress={() => onOpenFile(f)} accessibilityRole="button" style={[styles.row, { borderBottomColor: c.hairline, borderBottomWidth: StyleSheet.hairlineWidth }]}>
              <FileBadge name={f.name} kind={f.kind} size={36} />
              <Text style={[styles.rowName, { flex: 1 }]} numberOfLines={1}>{f.name}</Text>
              <Text style={styles.metaText}>{formatBytes(f.size)}</Text>
            </Pressable>
          ))}
        </>
      ) : null}
    </FilesSheet>
  );
}

function DetailRow({ label, value, last }: { label: string; value: string; last?: boolean }) {
  const c = useKitColors();
  return (
    <View style={[styles.detail, { borderBottomColor: c.hairline, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth }]}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  pad: { paddingHorizontal: 12, marginTop: 12 },
  block: { paddingHorizontal: 12 },
  headerButton: { width: 44, height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  search: { height: 44, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 0, textAlignVertical: "center", includeFontPadding: false, color: "#FFFFFF", fontSize: 16 },
  spaceHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  spaceUsed: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", flexShrink: 1 },
  textButton: { minHeight: 28, justifyContent: "center" },
  link: { color: "#A1A1AA", fontSize: 13, fontWeight: "500" },
  bar: { height: 6, borderRadius: 8, overflow: "hidden" },
  barFill: { height: "100%", borderRadius: 8 },
  footLine: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 },
  foot: { color: "#A1A1AA", fontSize: 12.5, lineHeight: 17, flexShrink: 1 },
  banner: { flexDirection: "row", alignItems: "flex-start", gap: 12, padding: 12, borderRadius: 12, borderWidth: 1 },
  bannerTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  bannerBody: { color: "#A1A1AA", fontSize: 13, lineHeight: 18, marginTop: 2 },
  bannerActions: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 10 },
  strip: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 4 },
  stripHead: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  stripText: { flex: 1, color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  crumbs: { flexDirection: "row", alignItems: "center", paddingHorizontal: 12, gap: 2 },
  crumbPart: { flexDirection: "row", alignItems: "center", gap: 2 },
  crumb: { minHeight: 44, justifyContent: "center", paddingHorizontal: 4, maxWidth: 200 },
  crumbText: { color: "#A1A1AA", fontSize: 13, fontWeight: "500" },
  trashHead: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 12, paddingVertical: 8 },
  row: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 56 },
  rowMain: { flex: 1, flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingVertical: 8 },
  rowName: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  meta: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  metaText: { color: "#A1A1AA", fontSize: 12.5, flexShrink: 1 },
  folderTile: { width: 40, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  more: { width: 44, height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center" },
  tick: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: "center", justifyContent: "center" },
  tickOn: { backgroundColor: "#FFFFFF", borderColor: "#FFFFFF" },
  selBar: { position: "absolute", left: 12, right: 12, flexDirection: "row", justifyContent: "space-around", alignItems: "center", borderRadius: 14, borderWidth: 1, padding: 6, overflow: "hidden" },
  barButton: { flex: 1, minHeight: 52, alignItems: "center", justifyContent: "center", gap: 4, borderRadius: 10 },
  barLabel: { color: "#FFFFFF", fontSize: 12, fontWeight: "500" },
  // Android adds its own padding above and below the words; at this height that cut them off.
  input: { height: 44, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, paddingVertical: 0, textAlignVertical: "center", includeFontPadding: false, color: "#FFFFFF", fontSize: 16 },
  uploadRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 10 },
  retry: { minHeight: 36, borderRadius: 10, borderWidth: 1, paddingHorizontal: 12, alignItems: "center", justifyContent: "center" },
  retryText: { color: "#FFFFFF", fontSize: 13, fontWeight: "600" },
  sheetLabel: { color: "#D4D4D8", fontSize: 13, fontWeight: "600", marginTop: 20, marginBottom: 4 },
  detail: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, minHeight: 44 },
  detailLabel: { color: "#A1A1AA", fontSize: 14 },
  detailValue: { color: "#FFFFFF", fontSize: 14, fontWeight: "500" },
});
