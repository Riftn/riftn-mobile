import { CharCount } from "../ui/CharCount";
import React from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppTheme } from '../../context/ThemeContext';
import { useAdResponse } from '../../hooks/useAdResponse';
import { useTranslation } from 'react-i18next';
import { feedbackCopy } from '../../i18n/adFeedback';
import { choices } from '../../libs/feedback';
import SheetModal from '../ui/SheetModal';
import { DrawerSurface } from '../ui/SheetGlass';
import KeyboardSpace from '../ui/KeyboardSpace';

export function AdResponse({ serve, advertiser, pause }: {
  serve: string; advertiser: string; pause: () => void;
}) {
  const { t, i18n } = useTranslation();
  const copy = feedbackCopy(i18n.language);
  const f = useAdResponse(serve);
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  function open(type: 'report' | 'feedback') {
    pause();
    f.setForm(type);
  }
  return <View style={s.actions}>
    <Pressable accessibilityRole="button" disabled={f.done.report} onPress={() => open('report')} style={s.link}>
      <Ionicons name="flag-outline" color={colors.foreground} size={15}/>
      <Text style={{ color: colors.foreground }}>{f.done.report ? copy.reported : copy.report}</Text>
    </Pressable>
    <Pressable accessibilityRole="button" disabled={f.done.feedback} onPress={() => open('feedback')}
      style={[s.link, s.pill, { borderColor: colors.border }]}>
      <Ionicons name={f.done.feedback ? 'checkmark' : 'chatbubble-outline'} size={15} color={colors.foreground}/>
      <Text style={{ color: colors.foreground, fontWeight: '600' }}>{f.done.feedback ? copy.sent : copy.give}</Text>
    </Pressable>
    <SheetModal visible={!!f.form} onRequestClose={() => { if (!f.sending) f.close(); }}>
      <KeyboardAvoidingView style={s.backdrop} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable accessibilityLabel={t('common.close')} accessibilityRole="button" disabled={f.sending} style={StyleSheet.absoluteFill} onPress={f.close}/>
        <View style={[s.sheet, { paddingBottom: Math.max(20, insets.bottom + 10) }]}>
          <DrawerSurface />
          <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 14 }}>
            <View style={s.row}>
              <Text style={s.title}>{f.report ? copy.report : copy.give}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t('common.close')} hitSlop={10} disabled={f.sending} onPress={f.close}>
                <Ionicons name="close" size={25} color="#fafafa"/>
              </Pressable>
            </View>
            <Text style={s.muted}>{f.report ? copy.private
              : copy.recipient.replace('{name}', () => advertiser)}</Text>
            {!f.report && <View style={s.wrap}>
              {choices.map(key => <Pressable key={key} accessibilityRole="radio" disabled={f.sending}
                accessibilityState={{ checked: key === f.reaction }} onPress={() => f.setReaction(key)}
                style={[s.choice, key === f.reaction && s.selected]}>
                <Text style={s.text}>{copy[key]}</Text>
              </Pressable>)}
            </View>}
            <Text style={s.text}>{f.report ? copy.review : copy.comment + ' ' + t('common.optionalSuffix')}</Text>
            <TextInput multiline textAlignVertical="top" accessibilityLabel={f.report ? copy.review : copy.comment}
              value={f.note} maxLength={240} editable={!f.sending} onChangeText={f.setNote} style={s.input}/>
            <View style={s.row}><Text style={s.muted}>{copy.privacy}</Text><CharCount style={s.muted} length={f.note.length} max={240} /></View>
            {!!f.error && <Text accessibilityRole="alert" style={s.text}>{f.error === 'unavailable' ? copy.wait : t('common.somethingWentWrong') + ' · ' + t('common.tryAgain')}</Text>}
            <Pressable accessibilityRole="button" disabled={!f.canSend} onPress={() => void f.send()} style={[s.send, !f.canSend && { opacity: 0.45 }]}>
              <Text style={s.label}>{f.sending ? copy.sending : f.report ? copy.sendReport : copy.send}</Text>
            </Pressable>
          </ScrollView>
          <KeyboardSpace />
        </View>
      </KeyboardAvoidingView>
    </SheetModal>
  </View>;
}

const s = StyleSheet.create({
  actions: { paddingTop: 8, flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'space-between' },
  link: { minHeight: 44, flexDirection: 'row', gap: 7, alignItems: 'center' },
  pill: { minHeight: 40, borderWidth: 1, borderRadius: 10, paddingHorizontal: 14 },
  backdrop: { flex: 1, justifyContent: 'flex-end' },
  sheet: { maxHeight: '92%', overflow: 'hidden', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  title: { color: '#fafafa', fontWeight: '700', fontSize: 21 },
  text: { color: '#fafafa', fontWeight: '600', fontSize: 14 },
  muted: { color: '#c4c6cf', fontSize: 13, lineHeight: 19 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choice: { flexGrow: 1, flexBasis: '46%', minHeight: 48, padding: 9, backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)', justifyContent: 'center', alignItems: 'center' },
  selected: { backgroundColor: 'rgba(255,255,255,0.14)', borderColor: 'rgba(255,255,255,0.6)' },
  input: { height: 88, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', borderRadius: 12, padding: 12, fontSize: 16, color: '#fafafa' },
  send: { padding: 15, backgroundColor: '#fafafa', borderRadius: 12, alignItems: 'center' },
  label: { color: '#181A1E', fontSize: 16, fontWeight: '700' },
});
