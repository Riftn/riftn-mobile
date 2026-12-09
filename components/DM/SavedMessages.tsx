import React, { useMemo, useState } from 'react';
import { Modal, ScrollView, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import GlassModal from '../ui/GlassModal';
import Icon from '../ui/Icon';
import { SheetScrollView } from '../ui/DraggableSheet';
import { KitButton } from '../page/PageKit';
import ScreenHeader, { SCREEN_HEADER_TITLE_FONT_SIZE } from '../ScreenHeader';
import { useAppTheme } from '../../context/ThemeContext';
import { LIGHT_PAGE_FILL } from '../../theme/colors';
import { toastError, toastSuccess } from '../../libs/toast';
import { formatCount } from '../../libs/format-count';
import { SavedFolderPickList } from './SavedFolderPicker';
import SavedMessageLine from './SavedMessageLine';
import {
  MAX_SAVED_FOLDER_NAME, moveSavedMessages, newSavedFolderId, pinSavedMessage, putSavedFolders,
  savedFoldersKey, setSavedMessage, useSavedFolders, useSavedMessages,
  type SavedFolder, type SavedFolders, type SavedMessage,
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

/**
 * Saved messages as a full screen of its own, solid like an open chat:
 * folders (one level) on the top level, pinned messages first, then each
 * saved line as the chat shows it.
 */
export default function SavedMessages({ address, chats, open, onClose, onMessage }: Props) {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { isLight, pageColors } = useAppTheme();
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
  const pins = useMemo(() => new Set(foldersQuery.data?.pins ?? []), [foldersQuery.data]);
  const pinned = list.data?.pages[0]?.pinned ?? [];
  const items = list.data?.pages.flatMap(page => page.items) ?? [];
  const title = t('dm.savedMessages', { defaultValue: 'Saved messages' });
  const folder = folders.find(f => f.id === folderId) ?? null;
  const here = folderId ? [] : [...folders].sort((a, b) => a.name.localeCompare(b.name));
  const counts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const id of Object.values(placements)) out[id] = (out[id] ?? 0) + 1;
    return out;
  }, [placements]);

  const failed = () => toastError(t('savedFolders.failed', { defaultValue: 'Could not update your folders' }));
  const store = (next: SavedFolders) => queryClient.setQueryData(savedFoldersKey(address), next);
  const refreshLists = () => queryClient.invalidateQueries({ queryKey: ['saved-dm-messages', address.toLowerCase()] });
  const go = (id: string | null) => { setFolderId(id); setNaming(null); setMenu(null); };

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
      setMenu(null);
      if (folderId === target.id) setFolderId(null);
      toastSuccess(t('savedFolders.deletedTop', { defaultValue: 'Folder deleted. What was inside is back in Saved messages' }));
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

  const close = () => { setFolderId(null); setNaming(null); setMoving(null); setMenu(null); onClose(); };
  const back = () => { if (folderId) go(null); else close(); };
  const chatName = (id: string) => chats.find(chat => chat.id === id)?.name || t('dm.conversation', { defaultValue: 'Conversation' });

  const line = (item: SavedMessage) => (
    <SavedMessageLine
      key={item.messageId}
      item={item}
      pinned={pins.has(item.messageId)}
      onOpen={() => { close(); onMessage(item.conversationId, item.messageId); }}
      onPin={() => void togglePin(item)}
      onMove={() => { setMoving(item.messageId); setMenu(null); }}
      onRemove={async () => {
        try { await setSavedMessage(item.conversationId, item.messageId, false); await Promise.all([list.refetch(), foldersQuery.refetch()]); }
        catch { toastError(t('dm.removeSaveFailed', { defaultValue: 'Could not remove saved message' })); }
      }}
    />
  );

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

  const folderActions = (target: SavedFolder) => (
    <View style={{ flexDirection: 'row', gap: 8, paddingBottom: 8 }}>
      <KitButton variant="quiet" style={{ flex: 1 }} icon={<Icon name="Pencil" size={15} color="#fff" />} label={t('savedFolders.rename', { defaultValue: 'Rename' })}
        onPress={() => { setNaming(target.id); setName(target.name); setMenu(null); }} />
      <KitButton variant="quiet" style={{ flex: 1 }} disabled={busy} icon={<Icon name="Trash2" size={15} color="#F87171" />} label={t('savedFolders.delete', { defaultValue: 'Delete folder' })}
        onPress={() => void deleteFolder(target)} />
    </View>
  );

  const headerRight = folder ? (
    <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('savedFolders.options', { defaultValue: 'Folder options' })} style={ICON_BTN}
      onPress={() => setMenu(menu === folder.id ? null : folder.id)}>
      <Icon name="Ellipsis" size={20} color={INK} />
    </TouchableOpacity>
  ) : (
    <TouchableOpacity testID="saved-folder-new" accessibilityRole="button" accessibilityLabel={t('savedFolders.newFolder', { defaultValue: 'New folder' })} style={ICON_BTN}
      onPress={() => { setNaming('new'); setName(''); setMenu(null); }}>
      <Icon name="FolderPlus" size={20} color={INK} />
    </TouchableOpacity>
  );

  const empty = list.isSuccess && !items.length && !pinned.length && !here.length;

  return (
    <Modal visible={open} animationType="slide" presentationStyle="fullScreen" statusBarTranslucent navigationBarTranslucent onRequestClose={back}>
      <View testID="saved-messages" style={{ flex: 1, paddingTop: insets.top, backgroundColor: isLight ? LIGHT_PAGE_FILL : pageColors.background }}>
        {/* Title drawn here with inline colours: class colours lose the theme inside a Modal on System Light. */}
        <ScreenHeader appearance="flat" title="" canGoBack onBackPress={back} rightContent={headerRight}
          leftContent={
            <View accessibilityRole="header">
              <Text numberOfLines={1} style={{ color: INK, fontSize: SCREEN_HEADER_TITLE_FONT_SIZE, fontWeight: '700', letterSpacing: 0.1 }}>{folder ? folder.name : title}</Text>
              {folder ? <Text numberOfLines={1} style={{ color: MUTED, fontSize: 11.5, marginTop: 1 }}>{title}</Text> : null}
            </View>
          } />
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: insets.bottom + 24 }} keyboardShouldPersistTaps="handled">
          {naming === 'new' && nameRow}
          {folder && naming === folder.id && nameRow}
          {folder && menu === folder.id && folderActions(folder)}
          {here.map(f => naming === f.id ? <View key={f.id}>{nameRow}</View> : (
            <View key={f.id} testID="saved-folder">
              <View style={ROW}>
                <TouchableOpacity accessibilityRole="button" style={[ROW, { flex: 1, paddingVertical: 6 }]} onPress={() => go(f.id)}>
                  <Icon name="Folder" size={20} color="#D4D4D8" />
                  <Text style={{ color: INK, fontSize: 14, fontWeight: '500', flex: 1 }} numberOfLines={1}>{f.name}</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                    <Icon name="Bookmark" size={12} color={MUTED} />
                    <Text style={{ color: MUTED, fontSize: 12 }}>{formatCount(counts[f.id] ?? 0)}</Text>
                  </View>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('savedFolders.options', { defaultValue: 'Folder options' })} style={[ICON_BTN, { marginRight: -12 }]}
                  onPress={() => setMenu(menu === f.id ? null : f.id)}>
                  <Icon name="Ellipsis" size={18} color={MUTED} />
                </TouchableOpacity>
              </View>
              {menu === f.id && folderActions(f)}
            </View>
          ))}
          {list.isLoading && <Text style={{ color: MUTED, fontSize: 13, paddingVertical: 8 }}>{t('common.loading', { defaultValue: 'Loading…' })}</Text>}
          {list.isError && <Text style={{ color: INK, paddingVertical: 8 }} onPress={() => void list.refetch()}>{t('common.retry', { defaultValue: 'Retry' })}</Text>}
          {empty && (
            <Text style={{ color: MUTED, fontSize: 13, paddingVertical: 24, textAlign: 'center' }}>
              {folderId ? t('savedFolders.emptyFolder', { defaultValue: 'This folder is empty. Use the message menu on a saved message to move it here' })
                : t('dm.noSavedMessages', { defaultValue: 'No saved messages yet' })}
            </Text>
          )}
          {!!pinned.length && (
            <View testID="saved-pins" style={{ marginTop: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingBottom: 2 }}>
                <Icon name="Pin" size={14} color="#D4D4D8" />
                <Text style={{ color: '#D4D4D8', fontSize: 12, fontWeight: '600' }}>{t('savedFolders.pinned', { defaultValue: 'Pinned' })}</Text>
              </View>
              {pinned.map(line)}
            </View>
          )}
          {Array.from(new Set(items.map(item => item.conversationId))).map(id =>
            <View key={id} style={{ marginTop: 12 }}>
              <Text style={{ color: '#D4D4D8', fontSize: 12, fontWeight: '600', paddingBottom: 2 }}>{chatName(id)}</Text>
              {items.filter(item => item.conversationId === id).map(line)}
            </View>)}
          {list.hasNextPage && <Text style={{ color: INK, paddingVertical: 8 }} disabled={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()}>{t('common.loadMore', { defaultValue: 'Load more' })}</Text>}
        </ScrollView>
        <GlassModal visible={!!moving} onClose={() => setMoving(null)} presentation="bottom" surface="theme">
          <View style={{ paddingHorizontal: 16, paddingVertical: 8 }}>
            <Text style={{ color: INK, fontSize: 17, fontWeight: '600' }}>{t('savedFolders.moveTo', { defaultValue: 'Move to folder' })}</Text>
          </View>
          <SheetScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16 }} keyboardShouldPersistTaps="handled">
            {!!moving && <SavedFolderPickList address={address} folders={folders} current={placements[moving] ?? null} busy={busy} onPick={id => void moveTo(id)} />}
          </SheetScrollView>
        </GlassModal>
      </View>
    </Modal>
  );
}
