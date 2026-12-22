import React, { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Slider from '@react-native-community/slider';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import Svg, { Ellipse } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useIsFocused } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useAuthActions, useAuthState } from '../context/AuthContext';
import { tierLabel } from '../hooks/useAds';
import { useFeedAdRates } from '../hooks/useFeedAdRates';
import { budgetUsd, maximum, planParams } from '../libs/adPlan';
import { plannerCopy } from '../i18n/adPlanner';
import { ScreenNames } from '../navigation/ScreenNames';
import type { AppStackScreenProps } from '../navigation/types';
import { TAB_BAR_CONTENT_INSET } from '../navigation/tabBarLayout';

const site = 'https://riftn.com';
const globe = site + '/brand-kit/icons/globe-480.webp';
const badge = (name: string) => name === 'none' ? globe :
  site + '/brand/share-badges/' + name.toLowerCase().replace(/ /g, '-') + '.png';
const dollars = (amount: number) => '$' + amount.toLocaleString();
const logo = { uri: site + '/brand/riftn-wordmark-white.png' };

async function audienceStats({ signal }: { signal: AbortSignal }) {
  const response = await fetch('https://api.dehub.io/api/stats/users', { signal });
  if (!response.ok) throw new Error('Audience unavailable');
  const body = await response.json();
  const values: number[] = [body?.totals?.registered, body?.recorded?.monthly, body?.recorded?.weekly];
  if (!body?.ok || !values.every(value => Number.isSafeInteger(value) && value >= 0)) throw new Error('Missing activity');
  return { values, date: new Date(body.fetchedAt).toLocaleString() };
}

export default function AdvertiseScreen({ navigation }: AppStackScreenProps<ScreenNames.Advertise>) {
  const { t, i18n } = useTranslation();
  const copy = plannerCopy(i18n.language);
  const insets = useSafeAreaInsets();
  const focused = useIsFocused();
  const { isSignedIn, needsUsername } = useAuthState();
  const { requireAuth } = useAuthActions();
  const scroll = useRef<ScrollView>(null);
  const rateY = useRef(0);
  const [amount, setAmount] = useState('100');
  const [bound, setBound] = useState(500);
  const [tier, setTier] = useState('none');
  const [image, setImage] = useState(true);
  const [faq, setFaq] = useState<number | null>(0);
  const rates = useFeedAdRates();
  const stats = useQuery({
    queryKey: ['advertise', 'recorded-users'], queryFn: audienceStats,
    enabled: focused, staleTime: 60_000, refetchInterval: focused ? 60_000 : false, retry: 1,
  });
  const rows = rates.isError ? undefined : rates.data;
  const rate = rows?.find(row => row.name === tier);
  const budget = budgetUsd(amount);
  const cap = rate && budget ? maximum(budget, rate.cpmUsd) : null;
  const showRates = () => scroll.current?.scrollTo({ y: rateY.current });
  const top = () => scroll.current?.scrollTo({ y: 0 });
  const start = () => {
    if (!rate || !budget || !cap) return;
    const params = planParams({ tier, budget, cpm: rate.cpmUsd });
    const open = () => navigation.navigate(ScreenNames.Ads, params);
    if (!isSignedIn || needsUsername) requireAuth(open);
    else open();
  };
  const action = <Pressable accessibilityRole="button" disabled={!cap} onPress={start}
    style={[s.action, !cap && { opacity: 0.55 }]}>
    <Text style={s.actionText}>{copy.manager} ↗{"\uFE0E"}</Text>
  </Pressable>;
  const amountField = (compact: boolean) => <View style={[s.money, compact && s.compact]}>
    <Text style={compact ? s.darkMoney : s.amount}>$</Text>
    <TextInput value={amount} maxLength={4} keyboardType="number-pad" accessibilityLabel={t('ads.totalBudget')}
      selectTextOnFocus placeholder="0" placeholderTextColor="#85888F"
      style={[compact ? s.darkMoney : s.amount, { flex: 1, padding: 0 }, !compact && amount.length === 4 && { fontSize: 43 }]}
      onChangeText={value => {
        if (!/^\d{0,4}$/.test(value)) return;
        setAmount(value);
        setBound(Math.min(9999, Math.max(500, Math.ceil(Number(value) / 500) * 500)));
      }} />
  </View>;
  const labels = [copy.registered, t('stats.range30d'), t('stats.range7d')];
  const questions = [[copy.count, copy.view], [copy.badges, copy.holders], [copy.launch, copy.steps]];
  return <ScrollView ref={scroll} style={s.page} keyboardShouldPersistTaps="handled"
    contentContainerStyle={{ paddingTop: insets.top, paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET + 24 }}>
    <View style={s.section}>
      <View style={s.row}>
        <Pressable style={s.brand} accessibilityRole="button" accessibilityLabel={t('common.goBack')} onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate(ScreenNames.Root)}>
          <Text style={s.title}>‹</Text><Image source={logo} style={s.logo} contentFit="contain" />
        </Pressable>
        <Pressable disabled={!cap} style={s.nav} onPress={start} accessibilityRole="button"><Text style={s.light}>{t('nav.ads')} ↗{"\uFE0E"}</Text></Pressable>
      </View>
      <Text style={s.head}>{t('ads.advertiseTitle')}</Text>
      <View style={s.hero}>
        <View pointerEvents="none" style={s.orbit}>
          <Svg width="100%" height="100%" viewBox="0 0 300 210">
            <Ellipse cx="150" cy="105" rx="145" ry="55" rotation={-24} origin="150,105" stroke="#667186" strokeDasharray="2 6" fill="none" />
            <Ellipse cx="150" cy="105" rx="135" ry="34" rotation={-24} origin="150,105" stroke="#687485" fill="none" />
          </Svg>
          <Image source={{ uri: globe }} contentFit="contain" style={s.globe} />
        </View>
        <Text style={[s.light,{maxWidth:'57%'}]}>{t('ads.totalBudget')}</Text>
        {amountField(false)}
      </View>
      <Slider minimumValue={1} maximumValue={bound} step={1} value={budget ?? 1}
        accessibilityLabel={t('ads.totalBudget')} thumbTintColor="#FFFFFF" minimumTrackTintColor="#FFFFFF"
        maximumTrackTintColor="#41434A" onValueChange={value => setAmount(String(value))} style={s.slider} />
      <View style={s.row}><Text style={s.dim}>$1</Text><Text style={s.dim}>{dollars(bound)}</Text></View>
      {!budget && <Text style={s.dim}>$1 – $9,999</Text>}
      <View style={[s.row,s.spaced]}><Text style={s.light}>{copy.audience}</Text>
        <Pressable accessibilityRole="button" onPress={showRates} hitSlop={8}><Text style={s.dim}>{copy.compare} ↓</Text></Pressable></View>
      {rate ? <Pressable accessibilityRole="button" style={[s.row,s.picker]} onPress={showRates}>
        <Image source={{uri:badge(tier)}} style={s.icon} />
        <Text style={[s.light,s.grow]}>{tierLabel(tier)}</Text>
        <Text style={s.dim}>{dollars(rate.cpmUsd)} CPM ⌄</Text>
      </Pressable> : rates.isPending ? <ActivityIndicator /> :
        <Pressable onPress={() => void rates.refetch()} style={s.picker} accessibilityRole="button"><Text style={s.light}>{copy.unavailable}</Text></Pressable>}
      <View style={s.panel}>
        <View style={s.row}>
          <View style={s.grow}><Text style={s.dim}>{copy.max}</Text>
            <Text style={s.result} accessibilityLiveRegion="polite" numberOfLines={1} adjustsFontSizeToFit>{cap?.toLocaleString() ?? '—'}</Text></View>
          <View style={[s.grow,s.border]}><Text style={s.dim}>{copy.each}</Text>
            <Text style={s.result} numberOfLines={1} adjustsFontSizeToFit>{rate ? '$'+(rate.cpmUsd / 1000).toFixed(rate.cpmUsd%10 ? 3 : 2) : '—'}</Text></View>
        </View>
        {action}
      </View>
      <Text style={s.dim}>{copy.limits}</Text>
    </View>
    <View onLayout={e => { rateY.current=e.nativeEvent.layout.y; }} style={[s.section,s.paper]}>
      <Text style={[s.ink,s.title,{color:'#181A1E'}]}>{copy.compare}</Text><Text style={s.explain}>{copy.pricing}</Text>
      <View style={s.row}><Text style={[s.ink,s.grow]}>{t('ads.totalBudget')}</Text>{amountField(true)}</View>
      <View style={[s.row,s.rateRow]}>
        <Text style={[s.explain,s.grow]}>{copy.audience}</Text>
        <Text style={[s.explain,s.price]}>CPM</Text><Text style={[s.explain,s.views]}>{copy.max}</Text><View style={{width:16}} />
      </View>
      {rows?.map(row => <Pressable key={row.name} accessibilityRole="radio" accessibilityState={{checked:tier===row.name}}
        onPress={() => setTier(row.name)} style={[s.row,s.rateRow,tier===row.name && s.selected]}>
        <Image source={{uri:badge(row.name)}} style={s.icon} />
        <Text style={[s.ink,s.grow]}>{tierLabel(row.name)}</Text>
        <Text style={[s.ink,s.price]}>{dollars(row.cpmUsd)}</Text>
        <Text style={[s.ink,s.views]}>{budget ? maximum(budget,row.cpmUsd).toLocaleString() : '—'}</Text>
        <Text style={[s.ink,{width:16}]}>{tier===row.name?'✓':'○'}</Text>
      </Pressable>)}
      {!rows && !rates.isPending && <Pressable onPress={() => void rates.refetch()}><Text style={s.ink}>{copy.unavailable}</Text></Pressable>}
      <Pressable onPress={top} style={[s.row,s.spaced]} accessibilityRole="button">
        <Text style={s.ink}>{tierLabel(tier)}</Text><Text style={s.ink}>{t('ads.totalBudget')} ↑</Text>
      </Pressable>
    </View>
    <View style={s.section}>
      <Pressable accessibilityRole="link" onPress={() => navigation.navigate(ScreenNames.Stats)}><Text style={s.title}>{copy.people} ↗{"\uFE0E"}</Text></Pressable>
      {!stats.isError && stats.data && <View style={s.row}>{stats.data.values.map((n,i) => <View style={s.grow} key={labels[i]}>
        <Text style={s.result} numberOfLines={1} adjustsFontSizeToFit>{n.toLocaleString()}</Text><Text style={s.dim}>{labels[i]}</Text>
      </View>)}</View>}
      {!stats.isError && stats.data && <Text style={s.dim}>{t('stats.activeUsers')} · {stats.data.date}</Text>}
      {stats.isPending && <ActivityIndicator />}
      {stats.isError && <Pressable onPress={() => void stats.refetch()}><Text style={s.light}>{t('common.retry')}</Text></Pressable>}
    </View>
    <View style={s.section}>
      <Text style={s.title}>{copy.creative}</Text>
      <View style={s.brand}>{[true,false].map(flag => <Pressable key={String(flag)} accessibilityRole="button"
        accessibilityState={{selected:image===flag}} style={[s.nav, image===flag && s.paper]} onPress={() => setImage(flag)}>
        <Text style={image===flag?s.ink:s.light}>{flag?copy.image:copy.text}</Text>
      </Pressable>)}</View>
      <View style={s.panel}>
        <Text style={s.light}>{'Signal Radio'} · {t('ads.sponsored')}</Text>
        {image ? <LinearGradient colors={['#FF6639','#FFD2A2']} start={{x:0,y:1}} end={{x:1,y:0}} style={s.art}>
          <Text style={s.show}>{'Late\nSignal'}</Text><Image style={s.mic} source={{uri:site+'/brand-kit/icons/mic-480.webp'}} contentFit="contain" />
        </LinearGradient> : <Text style={s.light}>{copy.show}</Text>}
        <Text style={s.dim}>{copy.sample}</Text>
      </View>
    </View>
    <View style={s.section}>
      <Text style={s.title}>{copy.info}</Text>
      {questions.map(([question, answer],i) => <View key={question} style={s.question}>
        <Pressable accessibilityRole="button" accessibilityState={{expanded:faq===i}} onPress={() => setFaq(faq===i?null:i)} style={s.row}>
          <Text style={[s.light,s.grow]}>{question}</Text><Text style={s.light}>{faq===i?'−':'+'}</Text>
        </Pressable>
        {faq===i && <Text style={[s.dim,s.spaced]}>{answer}</Text>}
      </View>)}
      <View style={s.panel}><Text style={s.title}>{copy.ready}</Text><Text style={s.dim}>{copy.transfer}</Text>{action}</View>
    </View>
  </ScrollView>;
}

const s = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#090a0d' },
  section: { paddingHorizontal: 22, paddingVertical: 24, gap: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: '#34353B' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 13, minHeight: 44 },
  logo: { width: 84, height: 27 },
  nav: { paddingVertical: 11, paddingHorizontal: 15, backgroundColor: '#1D1F24', borderRadius: 11, minHeight: 44 },
  title: { color: '#FAFAFA', fontSize: 28, fontWeight: '700', letterSpacing: -1.3 },
  head: { color: 'white', fontSize: 35, fontWeight: '700', letterSpacing: -1.6, marginVertical: 10 },
  hero: { minHeight: 115, justifyContent: 'center', gap: 5 },
  orbit: { position: 'absolute', right: -79, width: 280, height: 200, top: -34, alignItems: 'center', justifyContent: 'center' },
  globe: { position: 'absolute', width: 148, height: 148, transform: [{rotate:'-15deg'}] },
  money: { flexDirection: 'row', alignItems: 'center', width: '57%' },
  amount: { color: 'white', fontSize: 54, fontWeight: '700', letterSpacing: -2, fontVariant: ['tabular-nums'] },
  slider: { height: 42, marginVertical: -8 },
  light: { color: '#F6F7FA', fontSize: 15, fontWeight: '600' },
  dim: { color: '#BDC3D0', lineHeight: 19, fontSize: 13 },
  spaced: { marginTop: 10 },
  picker: { padding: 14, borderWidth: 1, borderColor: '#33363D', borderRadius: 12, backgroundColor: '#17181D' },
  icon: { width: 23, height: 23 },
  grow: { flex: 1 },
  panel: { padding: 17, gap: 14, borderRadius: 18, backgroundColor: '#191B20', borderWidth: 1, borderColor: '#303239' },
  border: { borderLeftWidth: 1, borderLeftColor: '#3D4148', paddingLeft: 15 },
  result: { fontSize: 31, color: 'white', letterSpacing: -1.3, marginTop: 3, fontWeight: '700', fontVariant: ['tabular-nums'] },
  action: { padding: 15, alignItems: 'center', backgroundColor: '#FAFAFA', borderRadius: 11 },
  actionText: { color: '#111215', fontWeight: '700', fontSize: 16 },
  paper: { backgroundColor: '#F5F6F7' },
  ink: { color: '#181A1E', fontSize: 14, fontWeight: '600' },
  compact: { width: '46%', borderBottomWidth: 1, borderColor: '#191B21' },
  darkMoney: { fontSize: 27, fontWeight: '700', color: '#111216' },
  explain: { fontSize: 13, lineHeight: 19, color: '#181A1E' },
  price: { width: '18%', textAlign: 'right' },
  views: { width: '23%', textAlign: 'right', fontWeight: '700' },
  rateRow: { paddingVertical: 10, paddingHorizontal: 6, minHeight: 46, gap: 5, marginVertical: -6, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#D5D6D8' },
  selected: { backgroundColor: '#DCE7F9', borderRadius: 10 },
  art: { aspectRatio: 1.85, justifyContent: 'center', paddingLeft: '7%', overflow: 'hidden', borderRadius: 12 },
  show: { fontSize: 38, fontWeight: '800', letterSpacing: -2.4, lineHeight: 39, color: '#131416' },
  mic: { position:'absolute', width:'58%', height:'118%', right:'-7%', transform:[{rotate:'14deg'}] },
  question: { paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor:'#34363A' },
});
