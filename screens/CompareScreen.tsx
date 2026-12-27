import { sortFeatures, supportCount, type ComparisonSort } from '../libs/platform-comparison-sort';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useRoute, type RouteProp } from '@react-navigation/native';
import type { AppStackParamList } from '../navigation/types';
import { ScreenNames } from '../navigation/ScreenNames';
import ScreenHeader from '../components/ScreenHeader';
import { PageEmpty, PageSection, PageTabs, ScenePane, PaneRow, usePageTop } from '../components/page/PageKit';
import Icon from '../components/ui/Icon';
import { useAppTheme } from '../context/ThemeContext';
import { openExternalLink } from '../libs/links.utils';
import { CATEGORIES, FEATURES, PLATFORMS, COMPETITOR_REVIEWED_ON, UPDATES_REVIEWED_ON, SOURCES, COMPARISON_FALLBACK_NOTES, STATUS_LABELS, entryFor, featureTotals, filterFeatures, isReviewNote, markFor, type PlatformId, type ComparisonEntry } from '../libs/platform-comparison';
import { comparisonPlatform, inComparisonView, type ComparisonView } from '../libs/platform-comparison-views';
import { DIGITAL_PURCHASES_ENABLED } from '../config/storefront';

/** The launchpad is not in the App Store build (config/storefront), so its source link is left off there. */
const linkedSource = (source?: string): source is string => !!source && !!SOURCES[source] && (DIGITAL_PURCHASES_ENABLED || source !== 'dehubLaunchpad');

const categoryKey = (category: string) => category.toLowerCase().replace(/[^a-z0-9]+(.)?/g, (_, c: string | undefined) => (c ? c.toUpperCase() : ''));

export default function CompareScreen() {
  const { t, i18n } = useTranslation();
  const locale = (i18n.resolvedLanguage ?? i18n.language)?.replace('_', '-');
  const featureName = useCallback((feature: (typeof FEATURES)[number]) => t(`comparison.f.${feature.id}`, { defaultValue: feature.name }), [t]);
  const categoryName = useCallback((category: string) => t(`comparison.c.${categoryKey(category)}`, { defaultValue: category }), [t]);
  const copy = (key: string, fallback: string) => t(`comparison.${key}`, { defaultValue: fallback });
  const { colors } = useAppTheme();
  const insets = useSafeAreaInsets();
  const pageTop = usePageTop();
  const route = useRoute<RouteProp<AppStackParamList, ScreenNames.Compare>>();
  const [platform, setPlatform] = useState<PlatformId | 'all'>(() => comparisonPlatform(route.params?.platform));
  const [category, setCategory] = useState('all');
  const [query, setQuery] = useState('');
  const [view, setView] = useState<ComparisonView>('all');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [sort, setSort] = useState<ComparisonSort>('category');
  const sortOptions: { id: ComparisonSort; label: string }[] = [
    { id: 'category', label: copy('sortCategory', 'Category') },
    { id: 'az', label: copy('sortAsc', 'A-Z') },
    { id: 'za', label: copy('sortDesc', 'Z-A') },
    { id: 'most', label: copy('sortMost', 'Most platforms') },
    { id: 'fewest', label: copy('sortFewest', 'Fewest platforms') },
  ];
  const [method, setMethod] = useState(false);
  useEffect(() => {
    setExpandedId(null);
    const incoming = route.params;
    setPlatform(comparisonPlatform(incoming?.platform));
    setCategory(CATEGORIES.includes(incoming?.category ?? '') ? incoming!.category! : 'all');
    setQuery(incoming?.q ?? '');
    setView(incoming?.view === 'social' || incoming?.view === 'lacks' ? incoming.view : 'all');
  }, [route.params]);
  const filtered = useMemo(() => {
    const english = new Set(filterFeatures(query, category).map(feature => feature.id));
    const words = query.trim().toLocaleLowerCase(locale).split(/\s+/).filter(Boolean);
    return FEATURES.filter(feature => {
      if ((category !== 'all' && feature.category !== category) || !inComparisonView(feature, view)) return false;
      if (english.has(feature.id)) return true;
      const label = `${featureName(feature)} ${categoryName(feature.category)}`.toLocaleLowerCase(locale);
      return words.every(word => label.includes(word));
    });
  }, [query, category, view, locale, featureName, categoryName]);
  const sorted = useMemo(() => sortFeatures(filtered, sort, featureName, locale), [filtered, sort, featureName, locale]);
  const peers = PLATFORMS.filter(item => platform === 'all' || item.id === platform);
  const totals = useMemo(() => featureTotals(filtered), [filtered]);
  const known = (value: ComparisonEntry) => markFor(value) !== 'unknown';
  const stateIcon = (state: ReturnType<typeof markFor>) => <Icon name={state === 'yes' ? 'Check' : state === 'partial' ? 'CircleMinus' : 'X'} size={16} color={state === 'yes' ? '#10b981' : state === 'partial' ? '#f59e0b' : '#f43f5e'} />;
  const mark = (value: ComparisonEntry) => stateIcon(markFor(value));
  const entry = (value: ComparisonEntry, name: string, restricted = false) => <View key={name} style={styles.entry}>
    <View style={styles.entryHeading}>
      <Text style={[styles.name, { color: colors.foreground }]}>{name}</Text>{mark(value)}
      {markFor(value) !== 'yes' && <Text style={{ color: colors.mutedForeground, flexShrink: 1 }}>{copy(`status.${value.status}`, STATUS_LABELS[value.status])}</Text>}
    </View>
    {!isReviewNote(value.note) && <Text style={[styles.body, { color: colors.mutedForeground }]}>{value.note === COMPARISON_FALLBACK_NOTES.unavailable ? copy('unavailableOnRiftn', value.note) : value.note}</Text>}
    {restricted && <Text style={[styles.body, { color: colors.mutedForeground }]}>{copy('ios', 'Purchase and reward actions are unavailable in the iOS app.')}</Text>}
    {linkedSource(value.source) && <Pressable accessibilityRole="link" onPress={() => { void openExternalLink(SOURCES[value.source!].url); }} style={styles.link}>
      <Text style={{ color: colors.foreground, textDecorationLine: 'underline' }}>{SOURCES[value.source].title}</Text>
    </Pressable>}
  </View>;
  return <View style={styles.root}>
    <ScreenHeader title={t('comparison.title')} icon="glossary" tabs={<PageTabs<PlatformId | 'all'> tabs={[{ id: 'all', label: copy('allPlatforms', 'All platforms') }, ...PLATFORMS.map(p => ({ id: p.id, label: p.name }))]} value={platform} onChange={setPlatform} />}>
      <TextInput value={query} onChangeText={setQuery} accessibilityLabel={copy('search', 'Search features')} placeholder={copy('search', 'Search features')} placeholderTextColor={colors.mutedForeground} autoCorrect={false} style={[styles.input, { color: colors.foreground, borderColor: colors.border }]} />
    </ScreenHeader>
    <FlatList data={sorted} keyExtractor={item => item.id} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingTop: pageTop, paddingBottom: insets.bottom + 90 }} initialNumToRender={8}
      ListHeaderComponent={<>
        <PageSection>
          <Text style={[styles.headline, { color: colors.foreground }]}>{copy('headline', 'Find your fit, feature by feature.')}</Text>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>{FEATURES.length} {copy('features', 'features')} · {CATEGORIES.length} {copy('categories', 'categories')} · {PLATFORMS.length} {copy('platforms', 'other platforms')}</Text>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: method }} onPress={() => setMethod(value => !value)} style={styles.link}><Text style={{ color: colors.foreground, textDecorationLine: 'underline' }}>{copy('method', 'How to read this comparison')}</Text></Pressable>
          {method && <View style={{ gap: 12 }}>
            <Text style={[styles.body, { color: colors.mutedForeground }]}>{copy('nativeEvidenceMethod', 'The catalogue includes Riftn capabilities and features gathered from competitors’ help, creator and product pages. Documented, Conditional and Related product describe supported or partial equivalents. Explicit limitations, announcements and unresolved equivalents remain separate. Not established by sources or Not verified does not mean that a platform definitely lacks the feature.')}</Text>
            <Text style={[styles.body, { color: colors.mutedForeground }]}>{copy('scope', 'This is a growing catalogue of Riftn capabilities, not a score or an exhaustive audit of every competitor. Platform documentation can lag product changes. Older sources establish a feature, not its current price or limits.')}</Text>
            <Text style={[styles.body, { color: colors.mutedForeground }]}>{copy('parity', 'Riftn web, Android and iOS capabilities differ. The iOS app does not offer crypto purchases or reward actions. Device-specific notes remain beside the relevant features. Documentation is not a guarantee of availability or earnings.')}</Text>
            <Text style={[styles.body, { color: colors.mutedForeground }]}>{copy('researchLimit', 'This is a documentation comparison, not an end-to-end test of every account, region or device. Riftn source references pin the reviewed code revisions. Independent editors and payment providers count only where explicitly identified as related products. Counts describe catalogue rows, not unique advantages or a feature score.')}</Text>
            <Text style={[styles.body, { color: colors.mutedForeground }]}>{copy('nativeCountMethod', 'Counts below show documented or conditional support among the matching rows. Related products and announcements are counted separately; unknown entries are not treated as absence.')}</Text>
            <Text style={[styles.body, { color: colors.mutedForeground }]}>{copy('peerReviewDate', 'Competitor documentation reviewed:')} {COMPETITOR_REVIEWED_ON} · {copy('updatedOn', 'updated')} {UPDATES_REVIEWED_ON}</Text>
          </View>}
          <View style={styles.totals}>
            <View style={styles.total} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <Text style={styles.totalName} />
              <View style={styles.totalCell}>{stateIcon('yes')}</View>
              <View style={styles.totalCell}>{stateIcon('partial')}</View>
            </View>
            {[{ id: 'dehub' as const, name: 'Riftn' }, ...peers].map(item => <View key={item.id} style={styles.total} accessible accessibilityLabel={`${item.name}: ${totals[item.id].yes} / ${filtered.length} · ${totals[item.id].partial} ${copy('nativePartial', 'partial or related-product entries')}`}>
              <Text numberOfLines={1} style={[styles.totalName, { color: colors.foreground }]}>{item.name}</Text>
              <Text style={[styles.totalCell, styles.totalNumber, { color: colors.foreground }]}>{totals[item.id].yes}</Text>
              <Text style={[styles.totalCell, styles.totalNumber, { color: colors.mutedForeground }]}>{totals[item.id].partial}</Text>
            </View>)}
          </View>
        </PageSection>
        <ScenePane edge>
        <PageTabs<ComparisonView> tabs={[{ id: 'all', label: copy('viewAll', 'All features') }, { id: 'social', label: copy('viewSocial', 'Social only') }, { id: 'lacks', label: copy('viewLacks', 'What Riftn lacks') }]} value={view} onChange={setView} />
        <PageTabs<string> tabs={[{ id: 'all', label: copy('allCategories', 'All categories') }, ...CATEGORIES.map(c => ({ id: c, label: categoryName(c) }))]} value={category} onChange={setCategory} />
        <Text style={[styles.count, { color: colors.mutedForeground }]}>{copy('sortBy', 'Sort by')}</Text>
        <PageTabs<ComparisonSort> tabs={sortOptions} value={sort} onChange={setSort} />
        <Text accessibilityLiveRegion="polite" style={[styles.count, { color: colors.mutedForeground }]}>{filtered.length} {copy('matching', 'matching features')}</Text>
        </ScenePane>
      </>}
      renderItem={({ item, index }) => {
        const shown = expandedId === item.id;
        const rows = [{ name: 'Riftn', value: item.dehub }, ...peers.map(peer => ({ name: peer.name, value: entryFor(item, peer.id) }))];
        const missing = rows.filter(row => !known(row.value)).map(row => row.name);
        return <PaneRow first={index === 0} last={index === filtered.length - 1}><View style={[styles.featureRow, { borderColor: colors.border }]}>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: shown }} onPress={() => setExpandedId(shown ? null : item.id)} style={styles.row}>
            <Text style={[styles.feature, { color: colors.foreground }]}>{featureName(item)}</Text>
            {platform === 'all'
              ? <Text style={{ color: colors.mutedForeground, fontVariant: ['tabular-nums'] }}>{supportCount(item)}/{PLATFORMS.length + 1}</Text>
              : known(rows[1].value) ? mark(rows[1].value) : null}
            <Icon name={shown ? 'ChevronUp' : 'ChevronDown'} size={18} color={colors.mutedForeground} />
          </Pressable>
          {shown && <>
            {rows.filter(row => known(row.value)).map(row => entry(row.value, row.name, row.name === 'Riftn' && item.iosRestricted))}
            {missing.length > 0 && <Text style={[styles.body, { color: colors.mutedForeground, marginTop: 14 }]}>{copy('markUnknown', 'Not found in their docs')}: {missing.join(', ')}</Text>}
          </>}
        </View></PaneRow>;
      }}
      ListEmptyComponent={<PageEmpty icon="search" title={copy('empty', 'No matching features')} body={copy('emptyBody', 'Try another phrase or clear the category filter.')} action={<Pressable accessibilityRole="button" onPress={() => { setPlatform('all'); setQuery(''); setCategory('all'); setView('all'); }} style={styles.link}><Text style={{ color: colors.foreground, textDecorationLine: 'underline' }}>{copy('reset', 'Clear filters')}</Text></Pressable>} />}
    />
  </View>;
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'transparent' },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
  featureRow: { paddingHorizontal: 16, borderBottomWidth: StyleSheet.hairlineWidth },
  headline: { fontSize: 27, fontWeight: '700', marginVertical: 12 },
  body: { fontSize: 14, lineHeight: 21 },
  totals: { marginTop: 12 },
  total: { flexDirection: 'row', alignItems: 'center', minHeight: 30 },
  totalName: { flex: 1, fontSize: 14 },
  totalCell: { width: 56, alignItems: 'flex-end' },
  totalNumber: { fontSize: 14, textAlign: 'right', fontVariant: ['tabular-nums'] },
  count: { paddingHorizontal: 16, paddingVertical: 12, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  feature: { flex: 1, fontSize: 15, fontWeight: '600' },
  entry: { gap: 6, marginTop: 18 },
  entryHeading: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  name: { fontSize: 15, fontWeight: '600' },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
});
