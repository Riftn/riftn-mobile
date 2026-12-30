import React, { useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { randomUUID } from 'expo-crypto';
import { setStringAsync } from 'expo-clipboard';
import ScreenHeader from '../components/ScreenHeader';
import PageContentSkeleton from '../components/common/PageContentSkeleton';
import { PageEmpty, PageTabs, ScenePane, usePageTop } from '../components/page/PageKit';
import PrimaryButton from '../components/ui/PrimaryButton';
import Icon from '../components/ui/Icon';
import { useAppTheme } from '../context/ThemeContext';
import { useKidsModeLock } from '../hooks/useKidsModeLock';
import { TAB_BAR_CONTENT_INSET } from '../navigation/tabBarLayout';
import { apiClient } from '../libs/api.client';
import env from '../config/env';
import { isKidsModeLocked } from '../libs/kids-mode-lock';
import { shareWithRef } from '../libs/shareRef';
import { commissionCopy } from '../libs/commission-copy';
import { canonical, categories, privateRequest, useCommission, type CommissionApi, type Tab } from '../libs/use-commission';

const guest = { isAuthRequired: false };
const relay = (env.APP_ORIGIN || 'https://riftn.com').replace(/\/+$/, '') + '/_api/api';
const api: CommissionApi = {
  list: () => apiClient.get('/games/sec', guest),
  file: body => privateRequest(relay, 'reports', body, isKidsModeLocked()),
  status: receipt => privateRequest(relay, 'status', { receipt }, isKidsModeLocked()),
  uuid: randomUUID,
};

function Registry() {
  const { i18n } = useTranslation();
  const w = commissionCopy(i18n.language);
  const c = useCommission(api);
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const top = usePageTop();
  const scroll = useRef<ScrollView>(null);
  const [limit, setLimit] = useState(30);
  const [copied, setCopied] = useState('');
  const d = c.draft;
  const item = c.current;
  const ink = { color: colors.foreground };
  const muted = { color: colors.mutedForeground };
  const line = { borderColor: colors.border };
  const tabs = (['board','report','track'] as const).map(id => ({ id, label: w[id] }));
  const move = () => scroll.current?.scrollTo({ y: 0, animated: false });
  const button = (label: string, press: () => void, disabled = false) =>
    <PrimaryButton title={label} onPress={press} disabled={disabled || c.busy} style={styles.button} />;
  const link = (label: string, press: () => void) =>
    <Pressable accessibilityRole="button" onPress={press} disabled={c.busy} style={styles.link}>
      <Text style={[styles.label, ink]}>{label}</Text>
    </Pressable>;
  const input = (label: string, value: string, onChangeText: (value: string) => void, maxLength: number, multiline = false) =>
    <View style={styles.field}>
      <Text style={[styles.label, ink]}>{label}</Text>
      <TextInput value={value} onChangeText={onChangeText} editable={!c.busy} multiline={multiline}
        style={[styles.input, ink, line, multiline && styles.details]} maxLength={maxLength}
        accessibilityLabel={label} autoCorrect={false} autoCapitalize="none" autoComplete="off" />
    </View>;
  const submit = async () => { await c.send(); move(); };
  return <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
    <ScrollView ref={scroll} keyboardShouldPersistTaps="handled"
      contentContainerStyle={[styles.page, { paddingTop: top, paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET + 24 }]}>
      <ScenePane gutter={16}>
        <View style={styles.toolbar}>
          <View style={styles.fill}><PageTabs<Tab> tabs={tabs} value={c.tab} style={styles.tabs}
            onChange={next => { if (next === 'report' && c.tab !== 'report') c.start(); else c.go(next); move(); }} /></View>
          <Pressable accessibilityRole="button" accessibilityLabel={w.share} style={styles.share}
            onPress={() => void shareWithRef({ url: canonical, message: w.title + ' ' + canonical }).catch(() => undefined)}>
            <Icon name="Share2" size={19} color={colors.foreground} />
          </Pressable>
        </View>
        {c.tab === 'board' && (c.board.isPending ? <PageContentSkeleton section={false} count={6} /> :
          c.board.isError ? <PageEmpty title={w.load} action={button(w.retry, () => void c.board.refetch())} /> :
          item ? <View style={styles.form}>
            {link(w.board, () => c.go('board'))}
            <Text style={muted}>{w[item.category]}</Text>
            <Text style={[styles.name, ink]}>{item.name}</Text>
            {!!item.aliases && <Text style={ink}>{item.aliases}</Text>}
            <Text style={[styles.body, ink]}>{item.summary}</Text>
            {[[w.reports, String(item.reports)], [w.first, new Date(item.first).toLocaleDateString()], [w.last, new Date(item.latest).toLocaleDateString()]].map(([key, value]) =>
              <View key={key} style={styles.toolbar}><Text style={[styles.fill, muted]}>{key}</Text><Text style={ink}>{value}</Text></View>)}
            {button(w.add, () => { c.start(item); move(); })}
            {link(w.correction, () => { c.start(item, true); move(); })}
          </View> : !c.board.data.length ? <PageEmpty icon="ShieldCheck" title={w.none} action={button(w.new, () => c.start())} /> :
          <View>
            {c.searchable && <View style={styles.search}>
              <TextInput style={[styles.input, styles.fill, ink, line]} accessibilityLabel={w.search} placeholder={w.search}
                placeholderTextColor={colors.mutedForeground} autoCorrect={false} value={c.query} onChangeText={c.setQuery} />
              <Pressable accessibilityRole="button" style={styles.link} accessibilityState={{ selected: c.recent }} onPress={() => c.setRecent(!c.recent)}>
                <Text style={[styles.label, ink]}>{c.recent ? w.ranked : w.recent}</Text>
              </Pressable>
            </View>}
            {!c.rows.length ? <PageEmpty title={w.noMatch} action={link(w.clear, () => c.setQuery(''))} /> : <>
              <Text style={[styles.countLabel, muted]}>{w.reports}</Text>
              {c.rows.slice(0, limit).map(row => <Pressable key={row.id} accessibilityRole="button"
                accessibilityLabel={[row.rank, row.name, w.reports, row.reports].join(', ')}
                onPress={() => { c.select(row.id); move(); }} style={({ pressed }) => [styles.row, line, pressed && styles.pressed]}>
                <Text style={[styles.rank, muted]}>{row.rank}</Text>
                <Text style={[styles.fill, styles.label, ink]}>{row.name}</Text>
                <Text style={[styles.label, ink]}>{row.reports.toLocaleString()}</Text>
                <Icon name="ChevronRight" color={colors.mutedForeground} size={16} />
              </Pressable>)}
              {c.rows.length > limit && link(w.more, () => setLimit(limit + 30))}
            </>}
          </View>)}
        {c.tab === 'report' && (c.saved ? <View style={styles.form}>
          <Text accessibilityLiveRegion="polite" style={[styles.label, ink]}>{w.save}</Text>
          <Text selectable style={ink}>{c.saved}</Text>
          {button(copied === c.saved ? w.copied : w.copy, () => {
            void setStringAsync(c.saved).then(ok => { if (ok) setCopied(c.saved); }).catch(() => undefined);
          })}
          {link(w.new, () => c.start())}
        </View> : <View style={styles.form}>
          {d.target ? <><Text style={[styles.name, ink]}>{d.subject}</Text>{link(w.new, () => c.start())}</> : <>
            {input(w.name, d.subject, subject => c.change({ subject }), 80)}
            {c.match && link(w.match + ' · ' + c.match.name, () => {
              if (c.match) c.change({ target: c.match.id, subject: c.match.name, category: c.match.category });
            })}
            <View>
              <Text style={[styles.label, ink]}>{w.category}</Text>
              <View style={styles.categories}>
                {categories.map(category => <Pressable key={category} style={styles.choice} accessibilityRole="radio"
                  accessibilityState={{ checked: d.category === category, selected: d.category === category }}
                  onPress={() => c.change({ category })}>
                  <View style={[styles.radio, { borderColor: colors.foreground }, d.category === category && styles.chosen]} />
                  <Text style={ink}>{w[category]}</Text>
                </Pressable>)}
              </View>
            </View>
          </>}
          {input((d.correction ? w.change : w.details) + ' (' + w.minimum + ' 24)', d.details, details => c.change({ details }), 2000, true)}
          {input(w.proof + ' (' + w.minimum + ' 8)', d.evidence, evidence => c.change({ evidence }), 600)}
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: d.anonymous }} disabled={c.busy}
            onPress={() => c.change({ anonymous: !d.anonymous })} style={styles.choice}>
            <Text style={[styles.fill, styles.label, ink]}>{w.anonymous}</Text>
            <Icon name={d.anonymous ? 'Check' : 'Square'} size={21} color={colors.foreground} />
          </Pressable>
          {!d.anonymous && input(w.contact, d.contact, contact => c.change({ contact }), 80)}
          <Text style={muted}>{w.privacy}</Text>
          {c.problem && <Text accessibilityRole="alert" style={ink}>{w.error}</Text>}
          {button(c.busy ? w.sending : w.send, () => void submit(), !c.valid)}
        </View>)}
        {c.tab === 'track' && <View style={styles.form}>
          {input(w.receipt, c.receipt, c.check, 48)}
          {button(w.check, () => void c.send(), !c.trackable)}
          {c.problem ? <Text accessibilityRole="alert" style={ink}>{w.missing}</Text> : c.status &&
            <Text accessibilityLiveRegion="polite" style={ink}>{w[c.status.state]}</Text>}
          {!!c.status?.caseId && link(w.open, () => { c.go('board'); c.select(c.status?.caseId ?? ''); move(); })}
        </View>}
      </ScenePane>
    </ScrollView>
  </KeyboardAvoidingView>;
}

export default function CommissionScreen() {
  const kids = useKidsModeLock();
  const { i18n } = useTranslation();
  const w = commissionCopy(i18n.language);
  return <View style={styles.fill} className="bg-theme-background">
    <ScreenHeader title={'SEC · ' + w.short} icon="arcade" />
    {kids ? <PageEmpty title={w.closed} /> : <Registry />}
  </View>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  page: { width: '100%', maxWidth: 740, alignSelf: 'center', paddingHorizontal: 16 },
  toolbar: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  tabs: { paddingHorizontal: 0, minHeight: 44 },
  share: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 12, marginVertical: 12 },
  field: { gap: 8 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, minHeight: 46, fontSize: 16 },
  details: { minHeight: 120, textAlignVertical: 'top' },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', paddingVertical: 12, gap: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  rank: { minWidth: 24, fontVariant: ['tabular-nums'] },
  countLabel: { textAlign: 'right', fontSize: 12, marginVertical: 8 },
  label: { fontWeight: '600', fontSize: 15 },
  name: { fontWeight: '700', fontSize: 23 },
  body: { fontSize: 16, lineHeight: 24 },
  form: { gap: 14, paddingVertical: 16 },
  categories: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 18 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  radio: { width: 16, height: 16, borderRadius: 8, borderWidth: 1 },
  chosen: { borderWidth: 5 },
  button: { minHeight: 44, borderRadius: 10 },
  link: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  pressed: { opacity: 0.65 },
});
