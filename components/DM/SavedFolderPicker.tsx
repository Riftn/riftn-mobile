import React, { useState } from 'react';
import { Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import GlassModal from '../ui/GlassModal';
import Icon from '../ui/Icon';
import { SheetScrollView } from '../ui/DraggableSheet';
import { KitButton } from '../page/PageKit';
import { toastError, toastSuccess } from '../../libs/toast';
import {
  MAX_SAVED_FOLDER_NAME, newSavedFolderId, putSavedFolders, savedFolderTree, savedFoldersKey, setSavedMessage, useSavedFolders,
  type SavedFolder, type SavedFolders,
} from '../../services/dm/saved-messages';
import PageContentSkeleton from '../common/PageContentSkeleton';

const MUTED = '#A1A1AA';
/** Written dark: System Light's tone pass turns it to ink. */
const INK = '#FFFFFF';
const ROW = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12, minHeight: 44 };

/**
 * Where a saved message goes: the top of Saved messages, any folder (shown as
 * a tree), or a new top-level folder made right here.
 */
export function SavedFolderPickList({ address, folders, current, busy, onPick }: {
  address: string;
  folders: SavedFolder[];
  /** Where the message is now (undefined = not saved yet, null = top level). */
  current?: string | null;
  busy?: boolean;
  onPick: (folderId: string | null) => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [naming, setNaming] = useState(false);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const title = t('dm.savedMessages', { defaultValue: 'Saved messages' });

  const create = async () => {
    const clean = name.replace(/\s+/g, ' ').trim();
    if (!clean || creating) return;
    setCreating(true);
    const id = newSavedFolderId();
    try {
      queryClient.setQueryData(savedFoldersKey(address), await putSavedFolders([...folders, { id, name: clean, parent: null }]));
      setNaming(false);
      setName('');
      onPick(id);
    } catch { toastError(t('savedFolders.failed', { defaultValue: 'Could not update your folders' })); }
    finally { setCreating(false); }
  };

  return (
    <View testID="saved-folder-picker">
      <TouchableOpacity accessibilityRole="button" disabled={busy || current === null} onPress={() => onPick(null)} style={[ROW, { opacity: current === null ? 0.45 : 1 }]}>
        <Icon name="Bookmark" size={18} color={MUTED} />
        <Text style={{ color: INK, fontSize: 14, flex: 1 }} numberOfLines={1}>{title}</Text>
      </TouchableOpacity>
      {savedFolderTree(folders).map(({ folder, depth }) => (
        <TouchableOpacity key={folder.id} accessibilityRole="button" disabled={busy || current === folder.id} onPress={() => onPick(folder.id)}
          style={[ROW, { paddingLeft: depth * 20, opacity: current === folder.id ? 0.45 : 1 }]}>
          <Icon name="Folder" size={18} color={MUTED} />
          <Text style={{ color: INK, fontSize: 14, flex: 1 }} numberOfLines={1}>{folder.name}</Text>
        </TouchableOpacity>
      ))}
      {naming ? (
        <View testID="saved-folder-name" style={{ gap: 8, paddingTop: 4 }}>
          <View style={{ height: 44, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(255,255,255,0.15)', backgroundColor: 'rgba(255,255,255,0.06)', paddingHorizontal: 12, justifyContent: 'center' }}>
            <TextInput
              autoFocus
              value={name}
              onChangeText={setName}
              maxLength={MAX_SAVED_FOLDER_NAME}
              onSubmitEditing={() => void create()}
              returnKeyType="done"
              placeholder={t('savedFolders.folderName', { defaultValue: 'Folder name' })}
              placeholderTextColor="#71717A"
              style={{ color: '#fff', fontSize: 16 }}
            />
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <KitButton variant="quiet" style={{ flex: 1 }} label={t('common.cancel', { defaultValue: 'Cancel' })} onPress={() => setNaming(false)} />
            <KitButton style={{ flex: 1 }} disabled={!name.trim() || creating} onPress={() => void create()} label={t('savedFolders.create', { defaultValue: 'Create' })} />
          </View>
        </View>
      ) : (
        <TouchableOpacity testID="saved-folder-new" accessibilityRole="button" disabled={busy} style={ROW} onPress={() => { setNaming(true); setName(''); }}>
          <Icon name="FolderPlus" size={18} color={MUTED} />
          <Text style={{ color: INK, fontSize: 14, fontWeight: '500' }}>{t('savedFolders.newFolder', { defaultValue: 'New folder' })}</Text>
        </TouchableOpacity>
      )}
    </View>
  );
}

/** "Save message" from a chat's message menu: pick where it goes, saved and filed in one step. */
export function SaveToFolderSheet({ address, target, onClose }: {
  address: string;
  /** The message to save; null keeps the sheet closed. */
  target: { conversationId: string; messageId: string } | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const folders = useSavedFolders(address, !!target);
  const [busy, setBusy] = useState(false);
  const save = async (folderId: string | null) => {
    if (!target || busy) return;
    setBusy(true);
    try {
      await setSavedMessage(target.conversationId, target.messageId, true, folderId);
      const name = folderId ? queryClient.getQueryData<SavedFolders>(savedFoldersKey(address))?.folders.find(f => f.id === folderId)?.name : null;
      void queryClient.invalidateQueries({ queryKey: savedFoldersKey(address) });
      void queryClient.invalidateQueries({ queryKey: ['saved-dm-messages', address.toLowerCase()] });
      toastSuccess(name
        ? t('savedFolders.savedTo', { defaultValue: 'Saved to {{name}}', name })
        : t('dm.messageSaved', { defaultValue: 'Message saved' }));
      onClose();
    } catch { toastError(t('dm.saveFailed', { defaultValue: 'Could not save this message' })); }
    finally { setBusy(false); }
  };
  return (
    <GlassModal visible={!!target} onClose={onClose} presentation="bottom" surface="theme">
      <View testID="save-to-folder" style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
        <Text style={{ color: INK, fontSize: 17, fontWeight: '600' }}>{t('savedFolders.saveTo', { defaultValue: 'Save to' })}</Text>
      </View>
      <SheetScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
        {folders.isLoading
          ? <PageContentSkeleton section style={{ paddingHorizontal: 0, paddingVertical: 8 }} />
          : <SavedFolderPickList address={address} folders={folders.data?.folders ?? []} busy={busy} onPick={(id) => void save(id)} />}
      </SheetScrollView>
    </GlassModal>
  );
}
