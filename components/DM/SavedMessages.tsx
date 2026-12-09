import React, { useMemo, useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import GlassModal from '../ui/GlassModal';
import Icon from '../ui/Icon';
import { SheetScrollView } from '../ui/DraggableSheet';
import { KitButton } from '../page/PageKit';
import { toastError, toastSuccess } from '../../libs/toast';
import { formatCount } from '../../libs/format-count';
import {
  MAX_SAVED_FOLDER_DEPTH, MAX_SAVED_FOLDER_NAME, moveSavedMessages, newSavedFolderId, putSavedFolders,
  savedFolderDepth, savedFolderPath, savedFolderTree, savedFoldersKey, setSavedMessage, useSavedFolders, useSavedMessages,
  type SavedFolder, type SavedFolders,
} from '../../services/dm/saved-messages';

interface Props {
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
const ICON_BTN = { width: 44, height: 44, alignItems: 'center' as const, justifyContent: 'center' as const };

export default function SavedMessages({ address, chats, open, onClose, onMessage }: Props) {
  const { t, i18n } = useTranslation();
  const queryClient = useQueryClient();
  /** The folder being looked at; null = the top level. */
  const [folderId, setFolderId] = useState<string | null>(null);
  /** Naming a new folder (`new`) or renaming one (its id). */
  const [naming, setNaming] = useState<string | null>(null);
  const [name, setName] = useState('');
  /** The folder whose Rename / Delete row is showing. */
  const [menu, setMenu] = useState<string | null>(null);
  /** The saved message being moved: shows the folder picker. */
  const [moving, setMoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const foldersQuery = useSavedFolders(address, open);
  const list = useSavedMessages(address, open, folderId);
  const folders = useMemo(() => foldersQuery.data?.folders ?? [], [foldersQuery.data]);
  const placements = useMemo(() => foldersQuery.data?.placements ?? {}, [foldersQuery.data]);
  const items = list.data?.pages.flatMap(page => page.items) ?? [];
  const title = t('dm.savedMessages', { defaultValue: 'Saved messages' });
  const path = savedFolderPath(folders, folderId);
  const here = folders.filter(f => f.parent === folderId).sort((a, b) => a.name.localeCompare(b.name));
  const counts = useMemo(() => {
    const out: Record<string, { messages: number; folders: number }> = {};
    for (const f of folders) out[f.id] = { messages: 0, folders: 0 };
    for (const f of folders) if (f.parent && out[f.parent]) out[f.parent].folders += 1;
    for (const id of Object.values(placements)) if (out[id]) out[id].messages += 1;
    return out;
  }, [folders, placements]);
  const canNest = savedFolderDepth(folders, folderId) < MAX_SAVED_FOLDER_DEPTH;

  const failed = () => toastError(t('savedFolders.failed', { defaultValue: 'Could not update your folders' }));
  const store = (next: SavedFolders) => queryClient.setQueryData(savedFoldersKey(address), next);
  const refreshLists = () => queryClient.invalidateQueries({ queryKey: ['saved-dm-messages', address.toLowerCase()] });
  const go = (id: string | null) => { setFolderId(id); setNaming(null); setMenu(null); };

  const submitName = async () => {
    const clean = name.replace(/\s+/g, ' ').trim();
    if (!clean || busy) return;
    const next = naming === 'new'
      ? [...folders, { id: newSavedFolderId(), name: clean, parent: folderId }]
      : folders.map(f => (f.id === naming ? { ...f, name: clean } : f));
    setBusy(true);
    try { store(await putSavedFolders(next)); setNaming(null); setName(''); }
    catch { failed(); }
    finally { setBusy(false); }
  };

  /** Everything inside moves up one level; nothing gets unsaved. */
  const deleteFolder = async (folder: SavedFolder) => {
    setBusy(true);
    try {
      const inside = Object.entries(placements).filter(([, f]) => f === folder.id).map(([m]) => m);
      if (inside.length && folder.parent) await moveSavedMessages(inside, folder.parent);
      const next = folders.filter(f => f.id !== folder.id).map(f => (f.parent === folder.id ? { ...f, parent: folder.parent } : f));
      store(await putSavedFolders(next));
      await refreshLists();
      setMenu(null);
      toastSuccess(t('savedFolders.deleted', { defaultValue: 'Folder deleted. What was inside moved up a level' }));
    } catch { failed(); }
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
      toastSuccess(t('savedFolders.moved', { defaultValue: 'Moved to {{name}}', name: target ? folders.find(f => f.id === target)?.name : title }));
    } catch { failed(); }
    finally { setBusy(false); }
  };

  const close = () => { setFolderId(null); setNaming(null); setMoving(null); setMenu(null); onClose(); };

  const nameRow = (
    <View testID="saved-folder-name" style={{ gap: 8, paddingVertical: 4 }}>
      <View style={{ height: 44, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)', backgroundColor: 'rgba(255,255,255,0.06)', paddingHorizontal: 12, justifyContent: 'center' }}>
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

  const picker = moving && (
    <View testID="saved-folder-picker">
      <View style={ROW}>
        <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('savedFolders.back', { defaultValue: 'Back' })} style={[ICON_BTN, { marginLeft: -12 }]} onPress={() => setMoving(null)}>
          <Icon name="ChevronLeft" size={18} color={MUTED} />
        </TouchableOpacity>
        <Text style={{ color: INK, fontSize: 14, fontWeight: '600' }}>{t('savedFolders.moveTo', { defaultValue: 'Move to folder' })}</Text>
      </View>
      <TouchableOpacity accessibilityRole="button" disabled={busy || !placements[moving]} onPress={() => void moveTo(null)} style={[ROW, { opacity: !placements[moving] ? 0.45 : 1 }]}>
        <Icon name="Bookmark" size={18} color={MUTED} />
        <Text style={{ color: INK, fontSize: 14 }} numberOfLines={1}>{title}</Text>
      </TouchableOpacity>
      {savedFolderTree(folders).map(({ folder, depth }) => (
        <TouchableOpacity key={folder.id} accessibilityRole="button" disabled={busy || placements[moving] === folder.id} onPress={() => void moveTo(folder.id)}
          style={[ROW, { paddingLeft: depth * 20, opacity: placements[moving] === folder.id ? 0.45 : 1 }]}>
          <Icon name="Folder" size={18} color={MUTED} />
          <Text style={{ color: INK, fontSize: 14, flex: 1 }} numberOfLines={1}>{folder.name}</Text>
        </TouchableOpacity>
      ))}
      {!folders.length && <Text style={{ color: MUTED, fontSize: 13, paddingVertical: 8 }}>{t('savedFolders.noFolders', { defaultValue: 'No folders yet. Make one with New folder' })}</Text>}
    </View>
  );

  return <>
    <GlassModal visible={open} onClose={close} presentation="bottom" surface="theme">
      <View testID="saved-breadcrumb" style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 8, gap: 4 }}>
        {!!folderId && (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('savedFolders.back', { defaultValue: 'Back' })} style={[ICON_BTN, { marginLeft: -12 }]}
            onPress={() => go(path.length > 1 ? path[path.length - 2].id : null)}>
            <Icon name="ChevronLeft" size={18} color={MUTED} />
          </TouchableOpacity>
        )}
        <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 4, minWidth: 0 }}>
          <Text onPress={() => go(null)} numberOfLines={1} style={{ fontSize: 17, fontWeight: '600', flexShrink: 0, color: path.length ? MUTED : INK }}>{title}</Text>
          {path.map((folder, i) => (
            <View key={folder.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1, minWidth: 0 }}>
              <Icon name="ChevronRight" size={15} color="#71717A" />
              <Text onPress={() => go(folder.id)} numberOfLines={1} style={{ fontSize: 17, fontWeight: '600', flexShrink: 1, color: i < path.length - 1 ? MUTED : INK }}>{folder.name}</Text>
            </View>
          ))}
        </View>
      </View>
      <SheetScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
        {picker || <>
          {naming === 'new' ? nameRow : canNest && (
            <TouchableOpacity testID="saved-folder-new" accessibilityRole="button" style={ROW} onPress={() => { setNaming('new'); setName(''); setMenu(null); }}>
              <Icon name="FolderPlus" size={18} color={MUTED} />
              <Text style={{ color: INK, fontSize: 14, fontWeight: '500' }}>{t('savedFolders.newFolder', { defaultValue: 'New folder' })}</Text>
            </TouchableOpacity>
          )}
          {here.map(folder => naming === folder.id ? <View key={folder.id}>{nameRow}</View> : (
            <View key={folder.id} testID="saved-folder">
              <View style={ROW}>
                <TouchableOpacity accessibilityRole="button" style={[ROW, { flex: 1, paddingVertical: 6 }]} onPress={() => go(folder.id)}>
                  <Icon name="Folder" size={20} color="#D4D4D8" />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ color: INK, fontSize: 14, fontWeight: '500' }} numberOfLines={1}>{folder.name}</Text>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 2 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Icon name="Bookmark" size={12} color={MUTED} />
                        <Text style={{ color: MUTED, fontSize: 12 }}>{formatCount(counts[folder.id]?.messages ?? 0)}</Text>
                      </View>
                      {!!counts[folder.id]?.folders && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Icon name="Folder" size={12} color={MUTED} />
                        <Text style={{ color: MUTED, fontSize: 12 }}>{formatCount(counts[folder.id].folders)}</Text>
                      </View>}
                    </View>
                  </View>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('savedFolders.options', { defaultValue: 'Folder options' })} style={[ICON_BTN, { marginRight: -12 }]}
                  onPress={() => setMenu(menu === folder.id ? null : folder.id)}>
                  <Icon name="Ellipsis" size={18} color={MUTED} />
                </TouchableOpacity>
              </View>
              {menu === folder.id && (
                <View style={{ flexDirection: 'row', gap: 8, paddingBottom: 8 }}>
                  <KitButton variant="quiet" style={{ flex: 1 }} icon={<Icon name="Pencil" size={15} color="#fff" />} label={t('savedFolders.rename', { defaultValue: 'Rename' })}
                    onPress={() => { setNaming(folder.id); setName(folder.name); setMenu(null); }} />
                  <KitButton variant="quiet" style={{ flex: 1 }} disabled={busy} icon={<Icon name="Trash2" size={15} color="#F87171" />} label={t('savedFolders.delete', { defaultValue: 'Delete folder' })}
                    onPress={() => void deleteFolder(folder)} />
                </View>
              )}
            </View>
          ))}
          {list.isLoading && <Text style={{ color: MUTED, fontSize: 13, paddingVertical: 8 }}>{t('common.loading', { defaultValue: 'Loading…' })}</Text>}
          {list.isError && <Text style={{ color: INK, paddingVertical: 8 }} onPress={() => void list.refetch()}>{t('common.retry', { defaultValue: 'Retry' })}</Text>}
          {list.isSuccess && !items.length && !here.length && (
            <Text style={{ color: MUTED, fontSize: 13, paddingVertical: 12 }}>
              {folderId ? t('savedFolders.empty', { defaultValue: 'This folder is empty. Use the folder button on a saved message to move it here' })
                : t('dm.noSavedMessages', { defaultValue: 'No saved messages yet' })}
            </Text>
          )}
          {Array.from(new Set(items.map(item => item.conversationId))).map(id =>
            <View key={id} style={{ marginTop: 8 }}>
              <Text style={{ color: MUTED, fontSize: 12, fontWeight: '600', paddingBottom: 2 }}>{chats.find(chat => chat.id === id)?.name || t('dm.conversation', { defaultValue: 'Conversation' })}</Text>
              {items.filter(item => item.conversationId === id).map(({ messageId }) =>
                <View key={messageId} testID="saved-message" style={ROW}>
                  <TouchableOpacity accessibilityRole="button" style={{ flex: 1, paddingVertical: 10 }} onPress={() => { close(); onMessage(id, messageId); }}>
                    <Text style={{ color: INK, fontSize: 14 }} numberOfLines={1}>
                      {new Date(parseInt(messageId.slice(0, 8), 16) * 1000).toLocaleString(i18n.language, { dateStyle: 'medium', timeStyle: 'short' })}
                    </Text>
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('savedFolders.moveTo', { defaultValue: 'Move to folder' })} style={ICON_BTN} onPress={() => { setMoving(messageId); setMenu(null); }}>
                    <Icon name="FolderInput" size={17} color={MUTED} />
                  </TouchableOpacity>
                  <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('common.remove', { defaultValue: 'Remove' })} style={[ICON_BTN, { marginRight: -12 }]} onPress={async () => {
                    try { await setSavedMessage(id, messageId, false); await Promise.all([list.refetch(), foldersQuery.refetch()]); }
                    catch { toastError(t('dm.removeSaveFailed', { defaultValue: 'Could not remove saved message' })); }
                  }}><Icon name="Trash2" size={17} color={MUTED} /></TouchableOpacity>
                </View>)}
            </View>)}
          {list.hasNextPage && <Text style={{ color: INK, paddingVertical: 8 }} disabled={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()}>{t('common.loadMore', { defaultValue: 'Load more' })}</Text>}
        </>}
      </SheetScrollView>
    </GlassModal>
  </>;
}
