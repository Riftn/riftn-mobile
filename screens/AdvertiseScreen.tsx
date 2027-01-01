import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import Slider from '@react-native-community/slider';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { shortDay } from '../libs/date.util';
import Svg, { Ellipse } from 'react-native-svg';
import { useIsFocused } from '@react-navigation/native';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useAuthActions, useAuthState } from '../context/AuthContext';
import { AD_CPM_USD, budgetUsd, viewsFor } from '../libs/adPlan';
import { AD_SHAPES } from '../libs/adShapes';
import { formatCount } from '../libs/format-count';
import { plannerCopy } from '../i18n/adPlanner';
import { ScreenNames } from '../navigation/ScreenNames';
import type { AppStackScreenProps } from '../navigation/types';
import { TAB_BAR_CONTENT_INSET } from '../navigation/tabBarLayout';
import { useAppTheme } from '../context/ThemeContext';

const site = 'https://riftn.com';
const globe = site + '/brand-kit/icons/globe-480.webp';
const dollars = (amount: number) => '$' + amount.toLocaleString();
const logo = { uri: site + '/brand/riftn-wordmark-white.png' };

async function audienceStats({ signal }: { signal: AbortSignal }) {
  const response = await fetch('https://api.dehub.io/api/stats/users', { signal });
  if (!response.ok) throw new Error('Audience unavailable');
  const body = await response.json();
  if (body?.ok !== true) throw new Error('Audience unavailable');
  return body;
}

function selectAudience(body: { fetchedAt: string; totals: { total: number }; active: { monthly: number; weekly: number } }) {
  const values = [body.totals?.total, body.active?.monthly, body.active?.weekly];
  if (!values.every(value => Number.isSafeInteger(value) && value >= 0)) throw new Error('Missing activity');
  return { values, date: shortDay(body.fetchedAt) };
}

export default function AdvertiseScreen({ navigation }: AppStackScreenProps<ScreenNames.Advertise>) {
  const { t, i18n } = useTranslation();
  const { isLight } = useAppTheme();
  const copy = plannerCopy(i18n.language);
  const focused = useIsFocused();
  const { isSignedIn, needsUsername } = useAuthState();
  const { requireAuth } = useAuthActions();
  const [amount, setAmount] = useState('100');
  const [bound, setBound] = useState(500);
  const [image, setImage] = useState(true);
  const [faq, setFaq] = useState<number | null>(0);
  const stats = useQuery({
    queryKey: ['public-user-stats'], queryFn: audienceStats, select: selectAudience,
    enabled: focused, staleTime: 45_000, refetchInterval: focused ? 60_000 : false, retry: 1,
  });
  const budget = budgetUsd(amount);
  const price = { amount: '$' + AD_CPM_USD };
  const shapes = { square: t('ads.shapeSquare'), tall: t('ads.shapeTall'), wide: t('ads.shapeWide'), upright: t('ads.shapeUpright') };
  const start = () => {
    if (!budget) return;
    const open = () => navigation.navigate(ScreenNames.Ads, { budget: String(budget) });
    if (!isSignedIn || needsUsername) requireAuth(open);
    else open();
  };
  const action = <Pressable accessibilityRole="button" disabled={!budget} onPress={start}
    style={[s.action, !budget && { opacity: 0.55 }]}>
    <Text style={s.actionText}>{copy.manager} ↗{"\uFE0E"}</Text>
  </Pressable>;
  const amountField = <View style={s.money}>
    <Text style={s.amount}>$</Text>
    <TextInput value={amount} maxLength={4} keyboardType="number-pad" accessibilityLabel={t('ads.totalBudget')}
      selectTextOnFocus placeholder="0" placeholderTextColor="#85888F"
      style={[s.amount, { flex: 1, padding: 0 }, amount.length === 4 && { fontSize: 43 }]}
      onChangeText={value => {
        if (!/^\d{0,4}$/.test(value)) return;
        setAmount(value);
        setBound(Math.min(9999, Math.max(500, Math.ceil(Number(value) / 500) * 500)));
      }} />
  </View>;
  const labels = [t('communities.membersLabel'), t('stats.range30d'), t('stats.range7d')];
  const questions = [
    [copy.launch, copy.steps], [copy.cost, `${t('ads.priceTitle', price)}. ${t('ads.priceBody')}`],
    [copy.count, t('ads.priceCounts')], [copy.pay, copy.payHow],
  ];
  return <ScrollView style={s.page} keyboardShouldPersistTaps="handled"
    contentContainerStyle={{ paddingBottom: TAB_BAR_CONTENT_INSET + 24 }}>
    <View style={s.section}>
      <View style={s.row}>
        <Pressable style={s.brand} accessibilityRole="button" accessibilityLabel={t('common.goBack')} onPress={() => navigation.canGoBack() ? navigation.goBack() : navigation.navigate(ScreenNames.Root)}>
          <Text style={s.title}>‹</Text><Image source={logo} style={s.logo} tintColor={isLight ? '#0B0B0D' : undefined} contentFit="contain" />
        </Pressable>
        <Pressable disabled={!budget} style={s.nav} onPress={start} accessibilityRole="button"><Text style={s.light}>{t('nav.ads')} ↗{"\uFE0E"}</Text></Pressable>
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
        {amountField}
      </View>
      <Slider minimumValue={1} maximumValue={bound} step={1} value={budget ?? 1}
        accessibilityLabel={t('ads.totalBudget')} thumbTintColor="#FFFFFF" minimumTrackTintColor="#FFFFFF"
        maximumTrackTintColor="#41434A" onValueChange={value => setAmount(String(value))} style={s.slider} />
      <View style={s.row}><Text style={s.dim}>$1</Text><Text style={s.dim}>{dollars(bound)}</Text></View>
      {!budget && <Text style={s.dim}>$1 – $9,999</Text>}
      <View style={s.panel}>
        <View style={s.row}>
          <View style={s.grow}><Text style={s.dim}>{copy.max}</Text>
            <Text style={s.result} accessibilityLiveRegion="polite" numberOfLines={1} adjustsFontSizeToFit>
              {budget ? `${formatCount(viewsFor(budget))} ${t('ads.viewsWord')}` : '—'}</Text></View>
          <View style={[s.grow,s.border]}><Text style={s.dim}>{t('ads.perThousand')}</Text>
            <Text style={s.result} numberOfLines={1} adjustsFontSizeToFit>{price.amount}</Text></View>
        </View>
        {action}
      </View>
      <Text style={s.dim}>{t('ads.priceBody')}</Text>
    </View>
    <View style={s.section}>
      <Text style={s.title}>{t('ads.sizesTitle')}</Text>
      {AD_SHAPES.map(({ id, ratio, size }) => <View key={id} style={[s.row, s.size]}>
        <View style={s.seat}><View style={[s.shape, ratio > 1 ? { width: 34, height: 34 / ratio } : { height: 34, width: 34 * ratio }]} /></View>
        <Text style={[s.light, s.grow]}>{shapes[id]}</Text><Text style={s.dim}>{size}</Text>
      </View>)}
      <Text style={s.dim}>{t('ads.sizesHint')}</Text>
    </View>
    <View style={s.section}>
      <Pressable accessibilityRole="link" onPress={() => navigation.navigate(ScreenNames.Stats)}><Text style={s.title}>{copy.people} ↗{"\uFE0E"}</Text></Pressable>
      {stats.data && <View style={s.row}>{stats.data.values.map((n,i) => n > 0 && <View style={s.grow} key={labels[i]}>
        <Text style={s.result} numberOfLines={1} adjustsFontSizeToFit>{formatCount(n)}</Text><Text style={s.dim}>{labels[i]}</Text>
      </View>)}</View>}
      {stats.data && <Text style={s.dim}>{stats.data.date} · {copy.activity}</Text>}
      {stats.isPending && <View style={s.row} accessible={false}>{labels.map(label =>
        <View key={label} style={s.grow}><View style={s.placeholder} /><Text style={s.dim}>{label}</Text></View>
      )}</View>}
      {stats.isLoadingError && <Pressable onPress={() => void stats.refetch()}><Text style={s.light}>{t('common.retry')}</Text></Pressable>}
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
      <View style={s.panel}><Text style={s.title}>{copy.ready}</Text><Text style={s.dim}>{copy.carry}</Text>{action}</View>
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
  grow: { flex: 1 },
  placeholder: { height: 32, marginVertical: 4, width: '75%', backgroundColor: '#ffffff20', borderRadius: 4 },
  panel: { padding: 17, gap: 14, borderRadius: 18, backgroundColor: '#191B20', borderWidth: 1, borderColor: '#303239' },
  border: { borderLeftWidth: 1, borderLeftColor: '#3D4148', paddingLeft: 15 },
  result: { fontSize: 31, color: 'white', letterSpacing: -1.3, marginTop: 3, fontWeight: '700', fontVariant: ['tabular-nums'] },
  action: { padding: 15, alignItems: 'center', backgroundColor: '#FAFAFA', borderRadius: 11 },
  actionText: { color: '#111215', fontWeight: '700', fontSize: 16 },
  paper: { backgroundColor: '#F5F6F7' },
  ink: { color: '#181A1E', fontSize: 14, fontWeight: '600' },
  size: { minHeight: 46, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: '#34363A' },
  seat: { width: 44, height: 38, alignItems: 'center', justifyContent: 'center' },
  shape: { borderWidth: 1.5, borderRadius: 3, borderColor: '#FAFAFA' },
  art: { aspectRatio: 1.85, justifyContent: 'center', paddingLeft: '7%', overflow: 'hidden', borderRadius: 12 },
  show: { fontSize: 38, fontWeight: '800', letterSpacing: -2.4, lineHeight: 39, color: '#131416' },
  mic: { position:'absolute', width:'58%', height:'118%', right:'-7%', transform:[{rotate:'14deg'}] },
  question: { paddingVertical: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor:'#34363A' },
});
