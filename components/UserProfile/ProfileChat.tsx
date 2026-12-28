import React, { useRef } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import GrowingInput from '../ui/GrowingInput';
import AssistantActionCard from '../Assistant/AssistantActionCard';
import { DrawerSurface } from '../ui/SheetGlass';
import { assistantActionIds, withoutAssistantActionLinks } from '../../libs/assistantActionLinks';
import { useProfileChat, type ProfileAsk } from './useProfileChat';
import KeyboardSpace from '../ui/KeyboardSpace';

export default function ProfileChat({ ask, close }: { ask: ProfileAsk; close: () => void }) {
  const { t } = useTranslation();
  const chat = useProfileChat(ask);
  const log = useRef<ScrollView>(null);
  const insets = useSafeAreaInsets();
  return (
    <Modal transparent visible animationType="fade" onRequestClose={close}>
      <KeyboardAvoidingView style={{ flex: 1, justifyContent: 'flex-end', alignItems: 'flex-end', padding: 12, paddingBottom: Math.max(insets.bottom, 12) }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable onPress={close} accessibilityLabel={t('common.close')} className="absolute inset-0 bg-black/30" />
        <View style={{ width: '100%', maxWidth: 400, height: '75%', maxHeight: 550, flexShrink: 1, borderRadius: 20 }}
          className="border border-white/15 overflow-hidden">
          <DrawerSurface />
          <View className="flex-row items-center px-4 py-3 border-b border-white/10">
            <Text numberOfLines={1} className="flex-1 text-white font-semibold">{t('profileAskAi.row')} · {ask.handle}</Text>
            <Pressable onPress={close} accessibilityLabel={t('common.close')} hitSlop={10} className="p-2"><Ionicons name="close" color="white" size={20} /></Pressable>
          </View>
          <ScrollView ref={log} style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 14 }} keyboardShouldPersistTaps="handled"
            onContentSizeChange={() => log.current?.scrollToEnd({ animated: false })}>
            {chat.messages.map((turn, index) => turn.role === 'user'
              ? <Text key={index} className="self-end max-w-[90%] text-white rounded-2xl bg-white/10 px-3 py-2">{turn.content}</Text>
              : <View key={index} style={{ gap: 8 }}>
                  {!!turn.content && <Text selectable className="text-white">{withoutAssistantActionLinks(turn.content)}</Text>}
                  {(turn.cards ?? assistantActionIds(turn.content)).map(id => <AssistantActionCard key={id} actionId={id} />)}
                </View>)}
            {chat.busy && <ActivityIndicator color="white" />}
            {chat.retry && <Pressable onPress={chat.retry}><Text className="text-white underline">{t('assistantCards.failed')} {t('common.retry')}</Text></Pressable>}
          </ScrollView>
          <View className="flex-row items-center p-3 border-t border-white/10">
            <GrowingInput value={chat.draft} onChangeText={chat.setDraft} submitBehavior="submit" onSubmitEditing={chat.submit} returnKeyType="send"
              style={{ flex: 1, color: "#fff", fontSize: 14, paddingHorizontal: 8 }} placeholderTextColor="#999" placeholder={t('profileAskAi.placeholder', { handle: ask.handle })} />
            <Pressable onPress={chat.submit} accessibilityLabel={t('profileAskAi.send')} disabled={chat.busy || !chat.draft.trim()}
              style={{ opacity: chat.busy || !chat.draft.trim() ? 0.4 : 1 }} className="rounded-full bg-white p-2">
              <Ionicons name="arrow-up" size={18} color="black" />
            </Pressable>
          </View>
        </View>
        <KeyboardSpace />
      </KeyboardAvoidingView>
    </Modal>
  );
}
