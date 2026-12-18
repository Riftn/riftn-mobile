import { sortFeatures, supportCount, type ComparisonSort } from '../libs/platform-comparison-sort';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useRoute, type RouteProp } from '@react-navigation/native';
import type { AppStackParamList } from '../navigation/types';
import { ScreenNames } from '../navigation/ScreenNames';
import ScreenHeader from '../components/ScreenHeader';
import { PageEmpty, PageSection, PageTabs } from '../components/page/PageKit';
import { useAppTheme } from '../context/ThemeContext';
import { openExternalLink } from '../libs/links.utils';
import { CATEGORIES, FEATURES, PLATFORMS, COMPETITOR_REVIEWED_ON, UPDATES_REVIEWED_ON, SOURCES, COMPARISON_FALLBACK_NOTES, STATUS_LABELS, entryFor, featureTotals, filterFeatures, type PlatformId, type ComparisonEntry } from '../libs/platform-comparison';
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
  const note = (value: ComparisonEntry) => {
    if (value.note === COMPARISON_FALLBACK_NOTES.unavailable) return copy('unavailableOnRiftn', value.note);
    if (value.note === COMPARISON_FALLBACK_NOTES.unverified) return copy('equivalentUnverified', value.note);
    return value.note;
  };
  const summary = (value: ComparisonEntry, name: string) => (
    <View key={name} style={styles.entryHeading}>
      <Text style={[styles.name, { color: colors.foreground }]}>{name}</Text>
      <Text style={{ color: colors.mutedForeground, flexShrink: 1 }}>{copy(`status.${value.status}`, STATUS_LABELS[value.status])}</Text>
    </View>
  );
  const entry = (value: ComparisonEntry, name: string, restricted = false) => <View style={styles.entry}>
    <View style={styles.entryHeading}><Text style={[styles.name, { color: colors.foreground }]}>{name}</Text><Text style={{ color: colors.mutedForeground }}>{copy(`status.${value.status}`, STATUS_LABELS[value.status])}</Text></View>
    <Text style={[styles.body, { color: colors.mutedForeground }]}>{note(value)}</Text>
    {restricted && <Text style={[styles.body, { color: colors.mutedForeground }]}>{copy('ios', 'Purchase and reward actions are unavailable in the iOS app.')}</Text>}
    {linkedSource(value.source) && <Pressable accessibilityRole="link" onPress={() => { void openExternalLink(SOURCES[value.source!].url); }} style={styles.link}>
      <Text style={{ color: colors.foreground, textDecorationLine: 'underline' }}>{SOURCES[value.source].title}</Text>
    </Pressable>}
    {value.relatedSources?.map(source => linkedSource(source) && <Pressable key={source} accessibilityRole="link" onPress={() => { void openExternalLink(SOURCES[source].url); }} style={styles.link}><Text style={{ color: colors.foreground, textDecorationLine: 'underline' }}>{SOURCES[source].title}</Text></Pressable>)}
  </View>;
  return <View style={styles.root}>
    <ScreenHeader title={t('comparison.title')} icon="glossary" tabs={<PageTabs<PlatformId | 'all'> tabs={[{ id: 'all', label: copy('allPlatforms', 'All platforms') }, ...PLATFORMS.map(p => ({ id: p.id, label: p.name }))]} value={platform} onChange={setPlatform} />}>
      <TextInput value={query} onChangeText={setQuery} accessibilityLabel={copy('search', 'Search features')} placeholder={copy('search', 'Search features')} placeholderTextColor={colors.mutedForeground} autoCorrect={false} style={[styles.input, { color: colors.foreground, borderColor: colors.border }]} />
    </ScreenHeader>
    <FlatList data={sorted} keyExtractor={item => item.id} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: insets.bottom + 90 }} initialNumToRender={8}
      ListHeaderComponent={<>
        <PageSection>
          <Text style={{ color: colors.mutedForeground }}>{copy('edition', 'English research edition')} · {COMPETITOR_REVIEWED_ON}</Text>
          {(platform === 'bluesky' || platform === 'all') && !query.trim() && category === 'all' && view === 'all' && (
            <View style={{ gap: 6 }}>
              <Text accessibilityRole="header" style={[styles.name, { color: colors.foreground }]}>{copy('liveChoiceTitle', 'Riftn or Bluesky for a live community?')}</Text>
              <Text style={[styles.body, { color: colors.mutedForeground }]}>{copy('liveChoiceBody', 'Riftn hosts the broadcast and live chat together. Bluesky’s Live Now badge sends viewers to Twitch or Streamplace. If you already stream there, use Bluesky to bring followers to the show. For a live Q&A inside the same app, start on Riftn.')}</Text>
              <Text style={[styles.body, { color: colors.mutedForeground }]}>{copy('liveFundingBody', 'A first viewer can tip where available. A 100-unit tip leaves the host 90 at the standard tier or 99 at Megalodon before other costs. A funded bounty pays eligible viewers separately.')}</Text>
              <Text style={[styles.body, { color: colors.mutedForeground }]}>{copy('liveCommunityBody', 'Plan in Discord roles, announce in a Telegram channel or publish a signed update through Nostr relays. On Riftn, Following shows newer posts first and the host moderates live chat.')}</Text>
              <Pressable accessibilityRole="link" onPress={() => { void openExternalLink('https://riftn.com/guides/bluesky-vs-mastodon-vs-farcaster-vs-riftn-privacy'); }} style={styles.link}>
                <Text style={{ color: colors.foreground, textDecorationLine: 'underline' }}>{copy('creatorGuide', 'Compare feeds and creator income')}</Text>
              </Pressable>
              <Pressable accessibilityRole="link" onPress={() => { void openExternalLink('https://riftn.com/guides/riftn-vs-hive-blog-vs-3speak-creator-rewards'); }} style={styles.link}>
                <Text style={{ color: colors.foreground, textDecorationLine: 'underline' }}>{copy('rewardsGuide', 'Compare creator rewards on Riftn, Hive Blog and 3Speak')}</Text>
              </Pressable>
              <Pressable accessibilityRole="link" onPress={() => { void openExternalLink('https://riftn.com/guides/social-networks-with-chronological-feeds-2026'); }} style={styles.link}>
                <Text style={{ color: colors.foreground, textDecorationLine: 'underline' }}>{copy('timelineGuide', 'Find a chronological feed')}</Text>
              </Pressable>
              <Pressable accessibilityRole="link" onPress={() => { void openExternalLink('https://riftn.com/guides/how-monetization-works-on-social-media-apps'); }} style={styles.link}>
                <Text style={{ color: colors.foreground, textDecorationLine: 'underline' }}>{copy('paymentGuide', 'Compare fees on tips and subscriptions')}</Text>
              </Pressable>
              <Pressable accessibilityRole="link" onPress={() => { void openExternalLink('https://riftn.com/guides/protect-your-live-community'); }} style={styles.link}>
                <Text style={{ color: colors.foreground, textDecorationLine: 'underline' }}>{copy('protectGuide', 'Check why a stream disappeared')}</Text>
              </Pressable>
              <Pressable accessibilityRole="link" onPress={() => { void openExternalLink('https://riftn.com/guides/best-watch-to-earn-platforms-2026'); }} style={styles.link}>
                <Text style={{ color: colors.foreground, textDecorationLine: 'underline' }}>{copy('bountyGuide', 'Set a viewer reward budget')}</Text>
              </Pressable>
              <Pressable accessibilityRole="link" onPress={() => { void openExternalLink('https://riftn.com/guides/riftn-vs-discord-vs-telegram'); }} style={styles.link}>
                <Text style={{ color: colors.foreground, textDecorationLine: 'underline' }}>{copy('groupGuide', 'Compare community tools')}</Text>
              </Pressable>
              <Pressable accessibilityRole="link" onPress={() => { void openExternalLink(SOURCES.bsky2026.url); }} style={styles.link}>
                <Text style={{ color: colors.foreground, textDecorationLine: 'underline' }}>{SOURCES.bsky2026.title}</Text>
              </Pressable>
            </View>
          )}
          <Text style={[styles.headline, { color: colors.foreground }]}>{copy('headline', 'Find your fit, feature by feature.')}</Text>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>{FEATURES.length} {copy('features', 'features')} · {CATEGORIES.length} {copy('categories', 'categories')} · {PLATFORMS.length} {copy('platforms', 'other platforms')}</Text>
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: method }} onPress={() => setMethod(value => !value)} style={styles.link}><Text style={{ color: colors.foreground, textDecorationLine: 'underline' }}>{copy('method', 'How to read this comparison')}</Text></Pressable>
          {method && <View style={{ gap: 12 }}>
            <Text style={[styles.body, { color: colors.mutedForeground }]}>{copy('nativeEvidenceMethod', 'The catalogue includes Riftn capabilities and features gathered from competitors’ help, creator and product pages. Documented, Conditional and Related product describe supported or partial equivalents. Explicit limitations, announcements and unresolved equivalents remain separate. Not established by sources or Not verified does not mean that a platform definitely lacks the feature.')}</Text>
            <Text style={[styles.body, { color: colors.mutedForeground }]}>{copy('scope', 'This is a growing catalogue of Riftn capabilities, not a score or an exhaustive audit of every competitor. Platform documentation can lag product changes. Older sources establish a feature, not its current price or limits.')}</Text>
            <Text style={[styles.body, { color: colors.mutedForeground }]}>{copy('parity', 'Riftn web, Android and iOS capabilities differ. The iOS app does not offer crypto purchases or reward actions. Device-specific notes remain beside the relevant features. Documentation is not a guarantee of availability or earnings.')}</Text>
            <Text style={[styles.body, { color: colors.mutedForeground }]}>{copy('researchLimit', 'This is a documentation comparison, not an end-to-end test of every account, region or device. Riftn source references pin the reviewed code revisions. Independent editors and payment providers count only where explicitly identified as related products. Counts describe catalogue rows, not unique advantages or a feature score.')}</Text>
            <Text style={[styles.body, { color: colors.mutedForeground }]}>{copy('peerReviewDate', 'Competitor documentation reviewed:')} {COMPETITOR_REVIEWED_ON} · {copy('updatedOn', 'updated')} {UPDATES_REVIEWED_ON}</Text>
          </View>}
          <Text style={[styles.body, { color: colors.mutedForeground, marginTop: 12 }]}>{copy('nativeCountMethod', 'Counts below show documented or conditional support among the matching rows. Related products and announcements are counted separately; unknown entries are not treated as absence.')}</Text>
          {[{ id: 'dehub' as const, name: 'Riftn' }, ...peers].map(item => <Text key={item.id} style={[styles.body, { color: colors.mutedForeground }]}>{item.name}: {totals[item.id].yes} / {filtered.length} · {totals[item.id].partial} {copy('nativePartial', 'partial or related-product entries')}</Text>)}
        </PageSection>
        <PageTabs<ComparisonView> tabs={[{ id: 'all', label: copy('viewAll', 'All features') }, { id: 'social', label: copy('viewSocial', 'Social only') }, { id: 'lacks', label: copy('viewLacks', 'What Riftn lacks') }]} value={view} onChange={setView} />
        <PageTabs<string> tabs={[{ id: 'all', label: copy('allCategories', 'All categories') }, ...CATEGORIES.map(c => ({ id: c, label: categoryName(c) }))]} value={category} onChange={setCategory} />
        <Text style={[styles.count, { color: colors.mutedForeground }]}>{copy('sortBy', 'Sort by')}</Text>
        <PageTabs<ComparisonSort> tabs={sortOptions} value={sort} onChange={setSort} />
        <Text accessibilityLiveRegion="polite" style={[styles.count, { color: colors.mutedForeground }]}>{filtered.length} {copy('matching', 'matching features')}</Text>
      </>}
      renderItem={({ item }) => <PageSection>
        <Text style={{ color: colors.mutedForeground }}>{categoryName(item.category)}{(sort === 'most' || sort === 'fewest') && `  \u00b7  ${supportCount(item)}/${PLATFORMS.length + 1}`}</Text>
        <Text style={[styles.feature, { color: colors.foreground }]}>{featureName(item)}</Text>
        {platform === 'all' && (
          <Pressable accessibilityRole="button" accessibilityState={{ expanded: expandedId === item.id }}
            onPress={() => setExpandedId(id => id === item.id ? null : item.id)} style={styles.link}>
            <Text style={{ color: colors.foreground, textDecorationLine: 'underline' }}>
              {expandedId === item.id ? copy('hideDetails', 'Hide details') : copy('showDetails', 'Details and sources')}
            </Text>
          </Pressable>
        )}
        {platform === 'all' && expandedId !== item.id ? <>
          {summary(item.dehub, 'Riftn')}
          {item.iosRestricted && <Text style={[styles.body, { color: colors.mutedForeground }]}>{copy('ios', 'Purchase and reward actions are unavailable in the iOS app.')}</Text>}
          {peers.map(peer => summary(entryFor(item, peer.id), peer.name))}
        </> : <>
        {entry(item.dehub, 'Riftn', item.iosRestricted)}
        {peers.map(peer => <View key={peer.id}>{entry(entryFor(item, peer.id), peer.name)}</View>)}
        </>}
      </PageSection>}
      ListEmptyComponent={<PageEmpty title={copy('empty', 'No matching features')} body={copy('emptyBody', 'Try another phrase or clear the category filter.')} action={<Pressable accessibilityRole="button" onPress={() => { setPlatform('all'); setQuery(''); setCategory('all'); setView('all'); }} style={styles.link}><Text style={{ color: colors.foreground, textDecorationLine: 'underline' }}>{copy('reset', 'Clear filters')}</Text></Pressable>} />}
    />
  </View>;
}
const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: 'transparent' },
  input: { minHeight: 44, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, fontSize: 16 },
  headline: { fontSize: 27, fontWeight: '700', marginVertical: 12 },
  body: { fontSize: 14, lineHeight: 21 },
  count: { paddingHorizontal: 16, paddingVertical: 12, fontSize: 13 },
  feature: { fontSize: 18, fontWeight: '700', marginTop: 4 },
  entry: { gap: 6, marginTop: 18 },
  entryHeading: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 },
  name: { fontSize: 15, fontWeight: '600' },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
});
