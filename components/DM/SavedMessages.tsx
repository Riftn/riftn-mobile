import React, { useState } from 'react';
import { Text, TouchableOpacity, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import GlassModal from '../ui/GlassModal';
import { SheetScrollView } from '../ui/DraggableSheet';
import { toastError } from '../../libs/toast';
import { setSavedMessage, useSavedMessages } from '../../services/dm/saved-messages';

interface Props {
  address: string;
  chats: { id: string; name: string }[];
  onMessage: (id: string, messageId: string) => void;
}

export default function SavedMessages({ address, chats, onMessage }: Props) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const list = useSavedMessages(address, open);
  const items = list.data?.pages.flatMap(page => page.items) ?? [];
  const title = t('dm.savedMessages', { defaultValue: 'Saved messages' });
  return <>
    <TouchableOpacity accessibilityRole="button" className="flex-row items-center gap-2 px-4 py-3" onPress={() => setOpen(true)}>
      <Ionicons name="bookmark-outline" color="#888" size={18}/><Text className="text-theme-neutrals-100">{title}</Text>
    </TouchableOpacity>
    <GlassModal visible={open} onClose={() => setOpen(false)} presentation="bottom" surface="theme">
      <Text className="px-4 py-2 text-lg font-semibold text-theme-neutrals-100">{title}</Text>
      <SheetScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ padding: 16 }}>
        {list.isLoading && <Text className="text-theme-neutrals-100">{t('common.loading', { defaultValue: 'Loading…' })}</Text>}
        {list.isError && <Text className="text-theme-neutrals-100 py-2" onPress={() => void list.refetch()}>{t('common.retry', { defaultValue: 'Retry' })}</Text>}
        {list.isSuccess && !items.length && <Text className="text-theme-neutrals-100">{t('dm.noSavedMessages', { defaultValue: 'No saved messages yet' })}</Text>}
        {Array.from(new Set(items.map(item => item.conversationId))).map(id =>
          <View key={id} className="mb-3">
            <Text className="font-semibold text-theme-neutrals-100">{chats.find(chat => chat.id === id)?.name || t('dm.conversation', { defaultValue: 'Conversation' })}</Text>
            {items.filter(item => item.conversationId === id).map(({ messageId }) =>
              <View key={messageId} className="flex-row items-center">
                <TouchableOpacity accessibilityRole="button" className="flex-1 py-3" onPress={() => { setOpen(false); onMessage(id, messageId); }}>
                  <Text className="text-theme-neutrals-100">{new Date(parseInt(messageId.slice(0, 8), 16) * 1000).toLocaleString(i18n.language)}</Text>
                </TouchableOpacity>
                <TouchableOpacity accessibilityRole="button" accessibilityLabel={t('common.remove', { defaultValue: 'Remove' })} className="p-3" onPress={async () => {
                  try { await setSavedMessage(id, messageId, false); await list.refetch(); }
                  catch { toastError(t('dm.removeSaveFailed', { defaultValue: 'Could not remove saved message' })); }
                }}><Ionicons name="trash-outline" size={18} color="#888"/></TouchableOpacity>
              </View>)}
          </View>)}
        {list.hasNextPage && <Text className="text-theme-neutrals-100 py-2" disabled={list.isFetchingNextPage} onPress={() => void list.fetchNextPage()}>{t('common.loadMore', { defaultValue: 'Load more' })}</Text>}
      </SheetScrollView>
    </GlassModal>
  </>;
}
