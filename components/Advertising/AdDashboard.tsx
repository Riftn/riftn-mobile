import React, { useState } from 'react';
import LoadErrorState from '../ui/LoadErrorState';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { feedbackCopy } from '../../i18n/adFeedback';
import { choices, showValue, week } from '../../libs/feedback';
import { useInbox } from '../../hooks/useAdResponse';
import { useAdCampaigns } from '../../hooks/useAds';
import ThemePanel from '../ui/ThemePanel';
import { useKitColors } from '../page/PageKit';

interface Props {
  campaign: string | null;
  select: (id: string | null) => void;
  openInbox?: () => void;
}

export function AdDashboard({ campaign, select, openInbox }: Props) {
  const { t, i18n } = useTranslation();
  const copy = feedbackCopy(i18n.language);
  const { activeBg } = useKitColors();
  const metrics = copy.metrics;
  const campaigns = useAdCampaigns();
  const inbox = useInbox(campaign);
  const [day, setDay] = useState(6);
  const [metric, setMetric] = useState(0);
  const result = inbox.data?.pages[0];
  const { days, totals, counts } = week(result);
  const max = Math.max(1, ...days.map(d => d.values[metric]));
  const notes = inbox.data?.pages.flatMap(page => page.notes) ?? [];
  const ctr = totals[0] ? (100 * totals[1] / totals[0]).toFixed(2) + '%' : '—';
  const ecpm = totals[0] ? showValue(2, 1000 * totals[2] / totals[0]) : '—';
  return <ThemePanel frost style={s.panel}>
    <View style={s.row}>
      <Text style={s.title}>{openInbox ? copy.performance : copy.feedback}</Text>
      <Pressable accessibilityRole="button" style={s.button} disabled={inbox.isFetching} onPress={() => void inbox.refetch()}>
        <Text style={s.muted}>{t('common.refresh')}</Text>
      </Pressable>
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
      {[{ id: null, name: copy.all }, ...(campaigns.data ?? [])].map(c =>
        <Pressable key={c.id ?? 'all'} accessibilityRole="button" accessibilityState={{ selected: campaign === c.id }}
          style={[s.filter, campaign === c.id && s.selected]} onPress={() => select(c.id)}>
          <Text style={s.text} numberOfLines={1}>{c.name}</Text>
        </Pressable>)}
    </ScrollView>
    {inbox.isLoadingError && <LoadErrorState compact onRetry={inbox.refetch} />}
    {result && <>
      {openInbox ? <>
        <View style={s.row}>
          {metrics.map((name, i) => <Pressable key={name} accessibilityRole="button" accessibilityState={{ selected: metric === i }}
            style={[s.cell, i === metric && s.selected]} onPress={() => setMetric(i)}>
            <Text style={s.muted}>{name}</Text>
            <Text style={s.value} numberOfLines={1} adjustsFontSizeToFit>{showValue(i, totals[i])}</Text>
          </Pressable>)}
        </View>
        <View style={s.row}>
          <Text style={s.muted}>{copy.week} · UTC</Text>
          <Text style={s.text}>{days[day].day} · {showValue(metric, days[day].values[metric])}</Text>
        </View>
        <View style={s.chart}>
          {days.map((d,i) => <Pressable key={d.day} accessibilityRole="button"
            accessibilityLabel={d.day + ' ' + showValue(metric, d.values[metric]) + ' ' + metrics[metric]}
            accessibilityState={{ selected: day === i }} style={s.day} onPress={() => setDay(i)}>
            <View style={s.column}>
              <View style={[s.bar, { backgroundColor: activeBg, height: 96 * d.values[metric] / max, opacity: day === i ? 1 : 0.5 }]}/>
            </View>
            <Text numberOfLines={1} adjustsFontSizeToFit style={[s.muted, day === i && s.active]}>{d.label}</Text>
          </Pressable>)}
        </View>
        <Text style={s.muted}>{ctr} CTR · {ecpm} eCPM</Text>
      </> : <>
        <Text style={s.muted}>{copy.responses} · {totals[3]} · {copy.week} (UTC)</Text>
        {choices.map(key => <View key={key} style={s.row}>
          <Text style={[s.text,{ width: 110 }]}>{copy[key]}</Text>
          <View style={s.track}><View style={[s.bar,{ backgroundColor: activeBg, height: 7, width: (100 * counts[key] / Math.max(1,totals[3]) + '%') as `${number}%` }]}/></View>
          <Text style={s.text}>{counts[key]}</Text>
        </View>)}
      </>}
      <View style={s.row}>
        <Text style={s.heading}>{openInbox ? copy.latest : copy.responses}</Text>
        {!!openInbox && <Pressable accessibilityRole="button" style={s.button} onPress={openInbox}><Text style={s.text}>{copy.view} ↗{"\uFE0E"}</Text></Pressable>}
      </View>
      {!notes.length && <Text style={s.muted}>{copy.empty}</Text>}
      {(openInbox ? notes.slice(0,2) : notes).map(n => <View key={n.id} style={s.note}>
        <View style={s.row}><Text style={s.heading}>{copy[n.reaction]}</Text><Text style={s.muted}>{n.day}</Text></View>
        {!!n.note && <Text style={s.text}>{n.note}</Text>}
        <Text style={s.muted}>{n.campaign} · {n.headline} · {n.placement === 'feed' ? copy.feed : copy.video} · {t('common.anonymous')}</Text>
      </View>)}
      {!openInbox && inbox.hasNextPage && <Pressable accessibilityRole="button" disabled={inbox.isFetching} style={s.filter}
        onPress={() => void inbox.fetchNextPage()}><Text style={s.text}>{t('common.loadMore')}</Text></Pressable>}
    </>}
  </ThemePanel>;
}

const s = StyleSheet.create({
  panel: { padding: 16, gap: 13, backgroundColor: '#101115', borderRadius: 16, marginVertical: 12 },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  cell: { flexBasis: '46%', flexGrow: 1, padding: 12, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.05)', borderColor: 'rgba(255,255,255,0.1)', borderWidth: 1, gap: 4 },
  filter: { minHeight: 44, maxWidth: 250, paddingHorizontal: 13, borderRadius: 12, borderColor: 'rgba(255,255,255,0.16)', borderWidth: 1, justifyContent: 'center' },
  selected: { backgroundColor: 'rgba(255,255,255,0.14)', borderColor: 'rgba(255,255,255,0.6)' },
  title: { color: '#fafafa', fontWeight: '700', fontSize: 20 },
  value: { color: '#fafafa', fontWeight: '700', fontSize: 24, fontVariant: ['tabular-nums'] },
  heading: { color: '#fafafa', fontWeight: '700', fontSize: 16 },
  text: { color: '#f6f7fa', fontSize: 14, lineHeight: 20 },
  muted: { color: '#bec2cc', fontSize: 12, lineHeight: 18 },
  active: { color: '#fafafa', textDecorationLine: 'underline' },
  chart: { flexDirection: 'row', gap: 6 },
  column: { justifyContent: 'flex-end', height: 100, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.14)' },
  day: { flex: 1, gap: 5, alignItems: 'stretch' },
  track: { height: 7, backgroundColor: 'rgba(255,255,255,0.12)', flex: 1, borderRadius: 4, overflow: 'hidden' },
  bar: { borderTopLeftRadius: 4, borderTopRightRadius: 4 },
  note: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.14)', gap: 7, paddingTop: 13 },
  button: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 5 },
});
