import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Modal, Platform, Pressable, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import SwipeBackBoundary from '../common/SwipeBackBoundary';
import SwipeBackScroll from '../common/SwipeBackScroll';
import GlassModal from '../ui/GlassModal';
import Icon, { type IconName } from '../ui/Icon';
import { backToTopShown, BackToTop } from '../ui/BackToTop';
import Animated from 'react-native-reanimated';
import { ReorderItem, useReorder } from '../common/Reorder';
import Avatar from '../common/Avatar';
import { getAvatarUrl } from '../../libs/misc';
import { SAVED_SORT_KEY, moveSavedChat, orderSavedChats, parseSavedSort, type SavedSort } from '../../libs/saved-sort';
import { storage } from '../../libs/storage';
import { SheetScrollView } from '../ui/DraggableSheet';
import { KitButton, PageEmpty } from '../page/PageKit';
import { OnPaneContext } from '../page/openPage';
import ThemeSurface from '../ui/ThemeSurface';
import LoadErrorState from '../ui/LoadErrorState';
import ScreenHeader, { SCREEN_HEADER_TITLE_FONT_SIZE } from '../ScreenHeader';
import { useAppTheme } from '../../context/ThemeContext';
import { LIGHT_PAGE_FILL } from '../../theme/colors';
import { toastError, toastSuccess } from '../../libs/toast';
import { formatCount } from '../../libs/format-count';
import { registerNavigationOverlay } from '../../libs/clear-for-navigation';
import { SavedFolderPickList } from './SavedFolderPicker';
import SavedMessageLine, { useSavedGist } from './SavedMessageLine';
import SmartImage from '../common/SmartImage';
import {
  MAX_SAVED_FOLDER_NAME, moveSavedMessages, newSavedFolderId, pinSavedMessage, putSavedFolders,
  savedFoldersKey, sendToSaved, setSavedMessage, useSavedFolders, useSavedMessages,
  type SavedFolder, type SavedFolders, type SavedMessage,
} from '../../services/dm/saved-messages';
import PageContentSkeleton from '../common/PageContentSkeleton';

interface Props {
  initialText?: string;
  address: string;
  chats: { id: string; name: string }[];
  /** Opened from the "Saved messages" chip in the chat tabs row. */
  open: boolean;
  onClose: () => void;
  onMessage: (id: string, messageId: string) => void;
}

const MUTED = '#A1A1AA';
/** Written dark: System Light's tone pass turns it to ink. */
const INK = '#FFFFFF';
const ROW = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, minHeight: 44 };
const SECTION = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, paddingBottom: 6 };
const SECTION_TEXT = { color: '#D4D4D8', fontSize: 12, fontWeight: '600' as const };
/** The names (and the pinned block) this person folded away, kept on this device. */
const CLOSED_KEY = 'riftn.savedClosed';
const readClosed = (): string[] => {
  try { const v = JSON.parse(storage.getString(CLOSED_KEY) || '[]'); return Array.isArray(v) ? v.map(String) : []; }
  catch { return []; }
};

/** Who a block of saved messages is from: photo, bold name, how many. Tap it to fold the block away. */
function GroupFace({ name, photo, icon }: { name: string; photo?: string; icon?: IconName }) {
  return icon ? (
    <View style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={18} color={INK} /></View>
  ) : <Avatar uri={photo ? getAvatarUrl(photo, 28) : undefined} size={28} name={name} />;
}

function GroupHead({ name, count, open, onToggle, photo, icon }: {
  name: string; count: number; open: boolean; onToggle: () => void; photo?: string; icon?: IconName;
}) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.1)' }}>
    <TouchableOpacity testID="saved-group" accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={name} onPress={onToggle}
      style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, paddingVertical: 6 }}>
      <GroupFace name={name} photo={photo} icon={icon} />
      <Text style={{ color: INK, fontSize: 16, fontWeight: '700', flexShrink: 1 }} numberOfLines={1}>{name}</Text>
      <Text style={{ color: MUTED, fontSize: 13, flexGrow: 1 }}>{formatCount(count)}</Text>
      <View style={{ transform: [{ rotate: open ? '0deg' : '-90deg' }] }}><Icon name="ChevronDown" size={18} color={MUTED} /></View>
    </TouchableOpacity>
    </View>
  );
}

/** A folder on its own line: its newest picture (or a folder icon), name, the last thing saved and how many; ⋯ or long-press for its menu. */
function FolderRow({ address, folder, count, onOpen, onMenu }: { address: string; folder: SavedFolder; count: number; onOpen: () => void; onMenu: () => void }) {
  const { t } = useTranslation();
  // The same list the folder shows once opened, so opening it is instant.
  const page = useSavedMessages(address, count > 0, folder.id).data?.pages[0];
  const { image, text } = useSavedGist(page?.items[0] ?? page?.pinned?.[0]);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.08)' }}>
      <Pressable testID="saved-folder" accessibilityRole="button" accessibilityLabel={folder.name} onPress={onOpen} onLongPress={onMenu} delayLongPress={300}
        style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 68, paddingVertical: 8 }}>
        <View style={{ width: 48, height: 48, borderRadius: 10, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.08)' }}>
          <Icon name="Folder" size={20} color="#D4D4D8" />
          {!!image && <SmartImage source={{ uri: image }} style={{ position: 'absolute', width: 48, height: 48 }} contentFit="cover" />}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: INK, fontSize: 14, fontWeight: '600' }} numberOfLines={1}>{folder.name}</Text>
          {!!text && <Text style={{ color: MUTED, fontSize: 13 }} numberOfLines={1}>{text}</Text>}
        </View>
        {count > 0 && <Text style={{ color: MUTED, fontSize: 13 }}>{formatCount(count)}</Text>}
      </Pressable>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('savedFolders.options', { defaultValue: 'Folder options' })} style={ICON_BTN} onPress={onMenu}>
        <Icon name="Ellipsis" size={18} color={MUTED} />
      </TouchableOpacity>
    </View>
  );
}

const SORTS = ['chat', 'name', 'mine', 'date'] as const;
const byName = (a: SavedFolder, b: SavedFolder) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });

/** One row of the menu sheet (a saved message's or a folder's). */
/** `later`: it opens another sheet, so wait for this one to close first (iOS shows one at a time). */
interface SheetAction { key: string; icon: IconName; label: string; onPress: () => void; danger?: boolean; later?: boolean; /** In a list to pick from: the tick shows on the chosen one only. */ picked?: boolean }
const ICON_BTN = { width: 44, height: 44, alignItems: 'center' as const, justifyContent: 'center' as const };

/**
 * Saved messages as a full screen of its own, solid like an open chat:
 * folder lines (A to Z, pinned folders first) on the top level, pinned
 * messages, then each saved line as the chat shows it. Every message and
 * folder has one menu (⋯ or long-press) in a sheet.
 */
export default function SavedMessages({ address, chats, open, onClose, onMessage, initialText }: Props) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [farDown, setFarDown] = useState(false);
  const lastY = useRef(0);
  const { isLight, pageColors, skin } = useAppTheme();
  const queryClient = useQueryClient();
  /** The folder being looked at; null = the top level. */
  const [folderId, setFolderId] = useState<string | null>(null);
  /** Naming a new folder (`new`) or renaming one (its id). */
  const [naming, setNaming] = useState<string | null>(null);
  const [name, setName] = useState('');
  /** The menu sheet that is open: a saved message's or a folder's. */
  const [sheet, setSheet] = useState<{ title: string; actions: SheetAction[] } | null>(null);
  /** The saved message being moved: shows the folder picker. */
  const [moving, setMoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const foldersQuery = useSavedFolders(address, open);
  const list = useSavedMessages(address, open, folderId);
  const folders = useMemo(() => foldersQuery.data?.folders ?? [], [foldersQuery.data]);
  const placements = useMemo(() => foldersQuery.data?.placements ?? {}, [foldersQuery.data]);
  const pins = useMemo(() => new Set(foldersQuery.data?.pins ?? []), [foldersQuery.data]);
  const pinned = list.data?.pages[0]?.pinned ?? [];
  const [sort, setSort] = useState(() => parseSavedSort(storage.getString(SAVED_SORT_KEY)));
  const saveSort = (next: SavedSort) => {
    setSort(next);
    storage.set(SAVED_SORT_KEY, JSON.stringify(next));
  };
  const [closed, setClosed] = useState(readClosed);
  const toggleClosed = (id: string) => {
    const next = closed.includes(id) ? closed.filter(c => c !== id) : [...closed, id];
    setClosed(next);
    storage.set(CLOSED_KEY, JSON.stringify(next));
  };
  const sentTime = (item: SavedMessage) =>
    Date.parse(item.message?.createdAt ?? '') || parseInt(item.messageId.slice(0, 8), 16) * 1000 || 0;
  const items = list.data?.pages.flatMap(page => page.items) ?? [];
  const title = t('dm.savedMessages', { defaultValue: 'Saved messages' });
  const folder = folders.find(f => f.id === folderId) ?? null;
  const here = folderId ? [] : [...folders].sort(byName);
  const pinnedFolders = here.filter(f => f.pinned);
  const otherFolders = here.filter(f => !f.pinned);
  const counts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const id of Object.values(placements)) out[id] = (out[id] ?? 0) + 1;
    return out;
  }, [placements]);

  const failed = () => toastError(t('savedFolders.failed', { defaultValue: 'Could not update your folders' }));
  const store = (next: SavedFolders) => queryClient.setQueryData(savedFoldersKey(address), next);
  const refreshLists = () => queryClient.invalidateQueries({ queryKey: ['saved-dm-messages', address.toLowerCase()] });
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  useEffect(() => {
    if (open && initialText) {
      setFolderId(null);
      setDraft(initialText);
    }
  }, [open, initialText]);
  const send = async () => {
    const text = draft.trim();
    if (!text || sending) return;
    setSending(true);
    try {
      await sendToSaved(text);
      setDraft('');
      void refreshLists();
    } catch {
      toastError(t('dm.failedToSend', { defaultValue: "Couldn't send" }));
    } finally {
      setSending(false);
    }
  };
  const go = (id: string | null) => { setFolderId(id); setNaming(null); setSheet(null); };

  const submitName = async () => {
    const clean = name.replace(/\s+/g, ' ').trim();
    if (!clean || busy) return;
    const next = naming === 'new'
      ? [...folders, { id: newSavedFolderId(), name: clean, parent: null }]
      : folders.map(f => (f.id === naming ? { ...f, name: clean } : f));
    setBusy(true);
    try { store(await putSavedFolders(next)); setNaming(null); setName(''); }
    catch { failed(); }
    finally { setBusy(false); }
  };

  /** What was inside goes back to the top of Saved messages; nothing gets unsaved. */
  const deleteFolder = async (target: SavedFolder) => {
    setBusy(true);
    try {
      store(await putSavedFolders(folders.filter(f => f.id !== target.id)));
      await refreshLists();
      if (folderId === target.id) setFolderId(null);
      toastSuccess(t('savedFolders.deletedTop', { defaultValue: 'Folder deleted. What was inside is back in Saved messages' }));
    } catch { failed(); }
    finally { setBusy(false); }
  };

  const toggleFolderPin = async (target: SavedFolder) => {
    setBusy(true);
    try { store(await putSavedFolders(folders.map(f => (f.id === target.id ? { ...f, pinned: !target.pinned } : f)))); }
    catch { failed(); }
    finally { setBusy(false); }
  };

  const moveTo = async (target: string | null) => {
    if (!moving) return;
    setBusy(true);
    try {
      const next = await moveSavedMessages([moving], target);
      if (next) store(next);
      await refreshLists();
      setMoving(null);
      toastSuccess(t('savedFolders.moved', { defaultValue: 'Moved to {{name}}', name: target ? queryClient.getQueryData<SavedFolders>(savedFoldersKey(address))?.folders.find(f => f.id === target)?.name : title }));
    } catch { failed(); }
    finally { setBusy(false); }
  };

  const togglePin = async (item: SavedMessage) => {
    const next = !pins.has(item.messageId);
    try {
      store(await pinSavedMessage(item.messageId, next));
      await refreshLists();
      toastSuccess(next ? t('savedFolders.pinnedToast', { defaultValue: 'Pinned to the top' }) : t('savedFolders.unpinnedToast', { defaultValue: 'Unpinned' }));
    } catch { failed(); }
  };

  const close = () => { setFolderId(null); setNaming(null); setMoving(null); setSheet(null); onClose(); };
  /**
   * Runs once this full-screen window has gone. On iPhone a page pushed while
   * it is still up (or while its menu sheet is still leaving) is placed under
   * it, and "Open in chat" left a black window that took no taps until the
   * app was closed. Android has no such wait.
   */
  const afterClose = useRef<(() => void) | null>(null);
  const runAfterClose = () => {
    const next = afterClose.current;
    afterClose.current = null;
    next?.();
  };
  const closeThen = (next: () => void) => {
    if (Platform.OS !== 'ios') { close(); next(); return; }
    afterClose.current = next;
    close();
    // Backstop in case the window never reports that it went.
    setTimeout(runAfterClose, 900);
  };
  // A notification tap closes Saved messages first, like the arrow does.
  useEffect(() => (open ? registerNavigationOverlay(onClose) : undefined), [open, onClose]);
  const back = () => { if (folderId) go(null); else close(); };
  const groupId = (item: SavedMessage) => item.self ? 'saved' : item.conversationId;
  const chatName = (id: string) => id === 'saved' ? title : chats.find(chat => chat.id === id)?.name || t('dm.conversation', { defaultValue: 'Conversation' });
  const chatIds = orderSavedChats(Array.from(new Set(items.map(groupId))), sort, chatName);
  /** Dragging the names into your own order: only the names show. */
  const [placing, setPlacing] = useState(false);
  const ordering = placing && sort.by === 'mine' && chatIds.length > 1;
  const reorder = useReorder({
    ids: chatIds, disabled: !ordering, liftScale: 1.02,
    onCommit: (next) => saveSort({ by: 'mine', order: [...next, ...sort.order.filter(id => !next.includes(id))] }),
  });
  const sortNames = {
    chat: t('savedFolders.byChat', { defaultValue: 'By conversation' }),
    name: t('savedFolders.byName', { defaultValue: 'Chats A to Z' }),
    mine: t('savedFolders.myOrder', { defaultValue: 'My order' }),
    date: t('savedFolders.byDate', { defaultValue: 'Newest first' }),
  };

  /** The other person's photo in a 1:1 chat; group chats keep a letter. */
  const face = (id: string) => {
    for (const item of items) {
      const from = item.message?.sender;
      if (groupId(item) === id && item.peer && from && typeof from === 'object' && from.address?.toLowerCase() === item.peer.toLowerCase()) return from.avatarImageUrl || undefined;
    }
    return undefined;
  };

  const removeSaved = async (item: SavedMessage) => {
    try { await setSavedMessage(item.conversationId, item.messageId, false); await Promise.all([list.refetch(), foldersQuery.refetch()]); }
    catch { toastError(t('dm.removeSaveFailed', { defaultValue: 'Could not remove saved message' })); }
  };

  const messageMenu = (item: SavedMessage, text: string, gone: boolean) => {
    const isPinned = pins.has(item.messageId);
    setSheet({
      title: t('savedFolders.messageOptions', { defaultValue: 'Message options' }),
      actions: [
        ...(!item.self && !gone ? [{ key: 'open', icon: 'MessageSquare' as IconName, label: t('savedFolders.openInChat', { defaultValue: 'Open in chat' }), onPress: () => closeThen(() => onMessage(item.conversationId, item.messageId)), later: true }] : []),
        ...(text ? [{ key: 'copy', icon: 'Copy' as IconName, label: t('savedFolders.copyText', { defaultValue: 'Copy text' }),
          onPress: () => { void Clipboard.setStringAsync(text).then(() => toastSuccess(t('savedFolders.copied', { defaultValue: 'Copied' }))); } }] : []),
        { key: 'pin', icon: isPinned ? 'PinOff' : 'Pin', label: isPinned ? t('savedFolders.unpin', { defaultValue: 'Unpin' }) : t('savedFolders.pin', { defaultValue: 'Pin' }), onPress: () => void togglePin(item) },
        { key: 'move', icon: 'FolderInput', label: t('savedFolders.moveTo', { defaultValue: 'Move to folder' }), onPress: () => setMoving(item.messageId), later: true },
        { key: 'remove', icon: 'Trash2', label: t('common.remove', { defaultValue: 'Remove' }), onPress: () => void removeSaved(item), danger: true },
      ],
    });
  };

  const folderMenu = (target: SavedFolder) => setSheet({
    title: target.name,
    actions: [
      { key: 'pin', icon: target.pinned ? 'PinOff' : 'Pin',
        label: target.pinned ? t('savedFolders.unpinFolder', { defaultValue: 'Unpin folder' }) : t('savedFolders.pinFolder', { defaultValue: 'Pin folder' }),
        onPress: () => void toggleFolderPin(target) },
      { key: 'rename', icon: 'Pencil', label: t('savedFolders.rename', { defaultValue: 'Rename' }), onPress: () => { setNaming(target.id); setName(target.name); } },
      { key: 'delete', icon: 'Trash2', label: t('savedFolders.delete', { defaultValue: 'Delete folder' }), onPress: () => void deleteFolder(target), danger: true },
    ],
  });

  const line = (item: SavedMessage) => (
    <SavedMessageLine key={item.messageId} item={item} onMenu={(text, gone) => messageMenu(item, text, gone)} />
  );

  const row = (f: SavedFolder) => (
    <FolderRow key={f.id} address={address} folder={f} count={counts[f.id] ?? 0} onOpen={() => go(f.id)} onMenu={() => folderMenu(f)} />
  );

  const nameRow = (
    <View testID="saved-folder-name" style={{ gap: 8, paddingVertical: 4 }}>
      <View style={{ height: 44, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', backgroundColor: 'rgba(255,255,255,0.05)', paddingHorizontal: 12, justifyContent: 'center' }}>
        <TextInput
          autoFocus
          value={name}
          onChangeText={setName}
          maxLength={MAX_SAVED_FOLDER_NAME}
          onSubmitEditing={() => void submitName()}
          returnKeyType="done"
          placeholder={t('savedFolders.folderName', { defaultValue: 'Folder name' })}
          placeholderTextColor="#71717A"
          style={{ color: '#fff', fontSize: 16 }}
        />
      </View>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <KitButton variant="quiet" style={{ flex: 1 }} label={t('common.cancel', { defaultValue: 'Cancel' })} onPress={() => setNaming(null)} />
        <KitButton style={{ flex: 1 }} disabled={!name.trim() || busy} onPress={() => void submitName()}
          label={naming === 'new' ? t('savedFolders.create', { defaultValue: 'Create' }) : t('common.save', { defaultValue: 'Save' })} />
      </View>
    </View>
  );

  const headerRight = folder ? (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('savedFolders.options', { defaultValue: 'Folder options' })} style={ICON_BTN}
      onPress={() => folderMenu(folder)}>
      <Icon name="Ellipsis" size={20} color={INK} />
    </TouchableOpacity>
  ) : null;

  const empty = !!list.data && !items.length && !pinned.length;

  return (
    <Modal visible={open} animationType="slide" presentationStyle="fullScreen" statusBarTranslucent navigationBarTranslucent onRequestClose={back} onDismiss={runAfterClose}>
      {/* A Modal is its own window: give it its own swipe back (left to right),
          which steps out of a folder first, then closes, like the arrow. */}
      <GestureHandlerRootView style={{ flex: 1 }}>
      <SwipeBackBoundary onBack={back} enabled={open && !sheet && !moving && !naming} allowIOS>
      <View testID="saved-messages" style={{ flex: 1, paddingTop: insets.top, backgroundColor: isLight ? LIGHT_PAGE_FILL : pageColors.background }}>
        {/* Its own window, so the page behind can't show through: the theme's drawer glass stands under it all. */}
        {skin ? <ThemeSurface /> : null}
        {/* Title drawn here with inline colours: class colours lose the theme inside a Modal on System Light. */}
        <ScreenHeader appearance="flat" title="" canGoBack onBackPress={back} rightContent={headerRight}
          leftContent={
            <View accessibilityRole="header">
              <Text numberOfLines={1} style={{ color: INK, fontSize: SCREEN_HEADER_TITLE_FONT_SIZE, fontWeight: '700', letterSpacing: 0.1 }}>{folder ? folder.name : title}</Text>
              {folder ? <Text numberOfLines={1} style={{ color: MUTED, fontSize: 11.5, marginTop: 1 }}>{title}</Text> : null}
            </View>
          } />
        {/* Linked to the swipe back: on iOS the list's own pan would cancel it. */}
        <SwipeBackScroll>
        <Animated.ScrollView ref={reorder.scrollRef} onLayout={reorder.onViewportLayout} scrollEnabled={!reorder.draggingId} scrollEventThrottle={32} onScroll={({ nativeEvent: e }) => { const y = e.contentOffset.y, from = lastY.current; lastY.current = y; setFarDown((shown) => backToTopShown(shown, y, from, e.layoutMeasurement.height)); }} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled" directionalLockEnabled>
          {!folderId && !naming && (
            <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 8, marginBottom: 8, borderRadius: 16, backgroundColor: isLight ? '#0000000D' : '#FFFFFF12' }}>
              <TextInput testID="saved-message-input" accessibilityLabel={title} multiline maxLength={4000}
                value={draft} editable={!sending} onChangeText={setDraft}
                placeholder={t('dm.messagePlaceholder', { defaultValue: 'Message' })}
                placeholderTextColor={MUTED}
                style={{ flex: 1, minHeight: 44, maxHeight: 128, paddingHorizontal: 8, fontSize: 16, color: INK }} />
              <TouchableOpacity testID="send-saved-message" accessibilityRole="button"
                accessibilityLabel={t('dm.send', { defaultValue: 'Send' })}
                disabled={!draft.trim() || sending} onPress={() => void send()}
                style={{ ...ICON_BTN, opacity: draft.trim() && !sending ? 1 : 0.4 }}>
                <Icon name="ArrowUp" size={22} color={INK} />
              </TouchableOpacity>
            </View>
          )}
          {naming && nameRow}
          {!folderId && (
            <View testID="saved-folders" style={{ gap: 12, paddingBottom: 4 }}>
              {!!pinnedFolders.length && (
                <View>
                  <View style={SECTION}><Icon name="Pin" size={14} color="#D4D4D8" /><Text style={SECTION_TEXT}>{t('savedFolders.pinnedFolders', { defaultValue: 'Pinned folders' })}</Text></View>
                  {pinnedFolders.map(row)}
                </View>
              )}
              <View>
                <View style={SECTION}><Icon name="Folder" size={14} color="#D4D4D8" /><Text style={SECTION_TEXT}>{t('savedFolders.folders')}</Text></View>
                <Pressable testID="saved-folder-new" accessibilityRole="button" onPress={() => { setNaming('new'); setName(''); }}
                  style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 }}>
                  <View style={{ width: 48, alignItems: 'center' }}><Icon name="FolderPlus" size={20} color={INK} /></View>
                  <Text style={{ color: INK, fontSize: 14, fontWeight: '600' }}>{t('savedFolders.newFolder', { defaultValue: 'New folder' })}</Text>
                </Pressable>
                {otherFolders.map(row)}
              </View>
            </View>
          )}
          {list.isLoading && <PageContentSkeleton section style={{ paddingHorizontal: 0, paddingVertical: 8 }} />}
          {list.isLoadingError && <LoadErrorState compact onRetry={() => list.refetch()} />}
          {empty && (
            <OnPaneContext.Provider value>
              <PageEmpty icon="messages" title={folderId ? t('savedFolders.emptyFolder', { defaultValue: 'This folder is empty' }) : t('dm.noSavedMessages', { defaultValue: 'No saved messages yet' })}
                body={folderId ? undefined : t('savedFolders.emptyHint', { defaultValue: 'To save a message, open its menu in any chat and pick Save message' })} />
            </OnPaneContext.Provider>
          )}
          {!!pinned.length && (
            <View testID="saved-pins" style={{ marginTop: 8 }}>
              <GroupHead name={t('savedFolders.pinnedMessages', { defaultValue: 'Pinned messages' })} icon="Pin" count={pinned.length}
                open={!closed.includes('pins')} onToggle={() => toggleClosed('pins')} />
              {!closed.includes('pins') && pinned.map(line)}
            </View>
          )}
          {items.length > 1 && <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}><TouchableOpacity accessibilityRole="button" style={[ROW, { gap: 8 }]} onPress={() => setSheet({
            title: t('savedFolders.sort', { defaultValue: 'Sort' }),
            actions: SORTS.map(by => ({ key: by, icon: 'Check' as IconName, picked: sort.by === by, label: sortNames[by], onPress: () => { saveSort({ ...sort, by }); setPlacing(by === 'mine'); } })),
          })}>
            <Icon name="ArrowUpDown" size={16} color={INK} />
            <Text style={{ color: INK, fontSize: 14 }}>{sortNames[sort.by]}</Text>
          </TouchableOpacity>
          {sort.by === 'mine' && chatIds.length > 1 && <TouchableOpacity testID="saved-reorder" accessibilityRole="button" style={{ minHeight: 44, paddingHorizontal: 4, justifyContent: 'center' }} onPress={() => setPlacing(!ordering)}>
            <Text style={{ color: INK, fontSize: 14, fontWeight: '600' }}>{ordering ? t('common.done') : t('comments.threadParts.reorder')}</Text>
          </TouchableOpacity>}
          </View>}
          {ordering ? <View>{reorder.order.map(id =>
            <ReorderItem key={id} id={id} ctx={reorder.ctx}>
              <View testID="saved-place" accessible accessibilityRole="adjustable" accessibilityLabel={chatName(id)}
                accessibilityActions={[{ name: 'increment', label: t('savedFolders.moveUp') }, { name: 'decrement', label: t('savedFolders.moveDown') }]}
                onAccessibilityAction={({ nativeEvent }) => saveSort({ ...sort, order: moveSavedChat(chatIds, id, nativeEvent.actionName === 'increment' ? -1 : 1, sort.order) })}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 4, borderRadius: 8, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.1)', backgroundColor: reorder.draggingId === id ? (isLight ? '#0000001F' : '#FFFFFF1F') : undefined }}>
                <GroupFace name={chatName(id)} icon={id === 'saved' ? 'Bookmark' : undefined} photo={face(id)} />
                <Text style={{ color: INK, fontSize: 16, fontWeight: '700', flex: 1 }} numberOfLines={1}>{chatName(id)}</Text>
                <View style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name="Menu" size={20} color={MUTED} /></View>
              </View>
            </ReorderItem>)}</View> : sort.by === 'date' ? [...items].sort((a, b) => sentTime(b) - sentTime(a)).map(line) : chatIds.map(id =>
            <View key={id} style={{ marginTop: 12 }}>
              <GroupHead name={chatName(id)} icon={id === 'saved' ? 'Bookmark' : undefined} photo={face(id)} count={items.filter(item => groupId(item) === id).length}
                open={!closed.includes(id)} onToggle={() => toggleClosed(id)} />
              {!closed.includes(id) && items.filter(item => groupId(item) === id).map(line)}
            </View>)}
          {list.hasNextPage && <Text style={{ color: INK, paddingVertical: 8 }} disabled={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()}>{t('common.loadMore', { defaultValue: 'Load more' })}</Text>}
        </Animated.ScrollView>
        </SwipeBackScroll>
        <BackToTop show={farDown} bottom={insets.bottom + 24} onPress={() => reorder.scrollRef.current?.scrollTo({ y: 0, animated: true })} />
        <GlassModal visible={!!sheet} onClose={() => setSheet(null)} presentation="bottom" surface="theme">
          <View testID="saved-sheet" style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: insets.bottom + 12 }}>
            {!!sheet && <Text style={{ color: MUTED, fontSize: 13, fontWeight: '600', paddingBottom: 4 }} numberOfLines={1}>{sheet.title}</Text>}
            {sheet?.actions.map(a => (
              <TouchableOpacity key={a.key} accessibilityRole="button" style={ROW} disabled={busy} onPress={() => { setSheet(null); if (a.later) setTimeout(a.onPress, 320); else a.onPress(); }}>
                <View style={{ opacity: a.picked === false ? 0 : 1 }}><Icon name={a.icon} size={20} color={a.danger ? '#F87171' : INK} /></View>
                <Text style={{ color: a.danger ? '#F87171' : INK, fontSize: 15, fontWeight: '500' }}>{a.label}</Text>
              </TouchableOpacity>
            ))}
          </View>
        </GlassModal>
        <GlassModal visible={!!moving} onClose={() => setMoving(null)} presentation="bottom" surface="theme">
          <View style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
            <Text style={{ color: INK, fontSize: 17, fontWeight: '600' }}>{t('savedFolders.moveTo', { defaultValue: 'Move to folder' })}</Text>
          </View>
          <SheetScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
            {!!moving && <SavedFolderPickList address={address} folders={folders} current={placements[moving] ?? null} busy={busy} onPick={id => void moveTo(id)} />}
          </SheetScrollView>
        </GlassModal>
      </View>
      </SwipeBackBoundary>
      </GestureHandlerRootView>
    </Modal>
  );
}
