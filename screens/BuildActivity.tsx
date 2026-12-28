import { useTranslation } from 'react-i18next';
import React from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { PageSection, PageTabs } from '../components/page/PageKit';
import LoadErrorState from '../components/ui/LoadErrorState';
import Icon from '../components/ui/Icon';
import { useActivity, contributionGrid, breakdown, type Activity } from './useActivity';
import PageContentSkeleton from '../components/common/PageContentSkeleton';
import { shortDay } from '../libs/date.util';

function Portrait({ person }: { person: Activity }) {
  return person.avatar
    ? <Image style={s.avatar} source={{ uri: person.avatar }} />
    : <View style={s.avatar}><Text style={s.title}>{person.name.slice(0, 2).toUpperCase()}</Text></View>;
}

export function BuildActivity({ preview = false }: { preview?: boolean }) {
  const { t } = useTranslation();
  const a = useActivity();
  const p = a.selected;
  const grid = p ? contributionGrid(p, a.year) : null;
  const unit = a.code ? t('riftnDirectory.commits') : t('riftnDirectory.actions');
  if (a.error) return <LoadErrorState compact={preview} onRetry={a.retry} />;
  if (!a.history) return <PageContentSkeleton round count={4} />;
  return (
    <PageSection style={{ gap: 12 }}>
      <View style={{ marginHorizontal: -16 }}>
        <PageTabs
          tabs={[
            { id: 'builders', label: t('riftnDirectory.builders'), count: a.builders.length },
            { id: 'code', label: t('dao.contributors'), count: a.authors.length },
          ]}
          value={a.code ? 'code' : 'builders'}
          onChange={(id) => a.changeTab(id === 'code')}
        />
      </View>
      {p && grid ? <>
        <Pressable accessibilityRole="button" onPress={() => a.open(null)} hitSlop={6} style={s.back}>
          <Icon name="ChevronLeft" size={16} color="#A1A1AA" />
          <Text style={s.note}>{a.code ? t('riftnDirectory.allContributors') : t('riftnDirectory.allBuilders')}</Text>
        </Pressable>
        <View style={s.row}><Portrait person={p} /><Text style={s.title}>{p.name} · {p.total.toLocaleString()} {unit}</Text></View>
        <Text style={s.note}>{breakdown(p, t)}</Text>
        <View style={s.row}>
          {grid.years.map(y => <Pressable key={y} onPress={() => { a.setYear(y); a.setDate(''); }} hitSlop={4}>
            <Text style={y === a.year ? s.title : s.note}>{y || t('riftnDirectory.year')}</Text>
          </Pressable>)}
        </View>
        <Text style={s.note}>{grid.total.toLocaleString()} {unit}</Text>
        <ScrollView key={a.year} horizontal contentOffset={{ x: 1000, y: 0 }}>
          <View style={s.grid}>
            {grid.cells.map(c => <Pressable key={c.date} disabled={c.hidden} accessibilityRole="button"
              accessibilityLabel={c.date + ' · ' + c.count + ' ' + unit}
              style={{ backgroundColor: c.hidden ? 'transparent' : c.color, borderRadius: 2, width: 11, height: 11 }}
              onPress={() => a.setDate(c.date)} />)}
          </View>
        </ScrollView>
        <Text style={s.note}>{a.date ? a.date + ' · ' + (p.days[a.date] ?? 0) + ' ' + unit : t('riftnDirectory.day')}</Text>
      </> : <>
        <Text style={s.note}>{t('riftnDirectory.summary', { date: shortDay(`${a.history.asOf.slice(0, 10)}T12:00:00Z`), total: a.history.commits.toLocaleString() })}</Text>
        {!preview && <TextInput placeholder={t('photoTags.search')} placeholderTextColor="#A1A1AA" style={s.input}
          value={a.filter} onChangeText={a.setFilter} autoCapitalize="none" />}
        <View style={preview ? s.avatars : undefined}>
          {a.rows.map(row => <Pressable key={row.id} accessibilityRole="button" onPress={() => a.open(row)}
            accessibilityLabel={row.name + ' · ' + row.total + ' ' + unit} style={preview ? undefined : s.person}>
            <Portrait person={row} />
            {!preview && <><Text numberOfLines={1} style={[s.title, { flex: 1 }]}>{row.name}</Text>
              <Text style={s.note}>{row.total.toLocaleString()} {unit}</Text></>}
          </Pressable>)}
          {!a.rows.length && <Text style={s.note}>{t('filters.noMatches')}</Text>}
        </View>
      </>}
    </PageSection>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  avatar: { width: 34, height: 34, borderRadius: 9, backgroundColor: 'rgba(255,255,255,0.10)', alignItems: 'center', justifyContent: 'center' },
  avatars: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  title: { color: '#FFFFFF', fontWeight: '600', fontSize: 14 },
  note: { color: '#A1A1AA', fontSize: 12, lineHeight: 18 },
  grid: { flexDirection: 'column', flexWrap: 'wrap', gap: 3, height: 95, width: 742 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: 1, borderColor: 'rgba(255,255,255,0.12)' },
  input: { color: 'white', paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', backgroundColor: 'rgba(255,255,255,0.05)' },
});
