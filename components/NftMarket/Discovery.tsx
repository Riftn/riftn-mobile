import { useTranslation } from 'react-i18next';
import React, { useEffect } from 'react';
import { BackHandler, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import Icon from '../ui/Icon';
import { GlowTabs } from '../ui/GlowTabs';
import { NftArt, formatPrice } from './NftTile';
import { boards, networks, orders, keyOf, display, changeText, dateText, useDiscovery, type Entry } from '../../libs/market/useDiscovery';
import type { OpenSeaListing } from '../../services/nft-market.service';
import { useNavigation } from '@react-navigation/native';
import { ScreenNames } from '../../navigation/ScreenNames';
import { FractionPostNumber } from '../Fractions/FractionPostNumber';
import { useMarketListings } from '../../hooks/useFractionMarket';
import { cdnImage } from '../../libs/cdnImage';
import { PAGE_LEAD } from '../../libs/pageLead';
import { KitButton, PageEmpty, PaneRow, ScenePane, useTileGlass } from '../page/PageKit';
import LoadErrorState from '../ui/LoadErrorState';
import PageContentSkeleton from '../common/PageContentSkeleton';
import { DeHubRefreshControl } from '../Feed/DeHubRefreshControl';
import SkeletonBlock from '../Feed/SkeletonBlock';

/** Fractions for sale that match an NFT search, above the OpenSea results. */
function FractionResults({ search }: { search: string }) {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { data: listings = [] } = useMarketListings('newest', search);
  const shown = listings.slice(0, 6);
  if (!shown.length) return null;
  return <View style={s.fractions}>
    <Text style={s.label}>{t('fractions.title', { defaultValue: 'Fractions' })}</Text>
    {shown.map(l => <Pressable key={l.id} accessibilityRole="button" style={s.row}
      onPress={() => navigation.navigate(ScreenNames.FeedDetail, { postId: l.token_id })}>
      <NftArt uri={l.post_image_url ? cdnImage(l.post_image_url, { width: 120 }) : null} width={36} style={s.thumb} />
      <View style={s.flex}>
        <Text numberOfLines={1} style={s.label}>{l.post_title?.trim() || `#${l.token_id}`}</Text>
        <FractionPostNumber title={l.post_title} tokenId={l.token_id} />
        <Text numberOfLines={1} style={s.sub}>{t('fractions.availableCount', { count: l.quantity - l.filled_quantity, defaultValue: '{{count}} available' })}</Text>
      </View>
    </Pressable>)}
  </View>;
}

function Tabs({ options, value, select }: { options: string[][]; value: string; select: (v: string) => void }) {
  return <GlowTabs tabs={options.map(([id, label]) => ({ id, label }))} value={value} onChange={select} />;
}
function Chart({ values }: { values: number[] }) {
  const min = Math.min(...values), spread = Math.max(...values) - min;
  const points = values.map((v, i) => (i * 300 / (values.length - 1)) + ',' + (spread ? 76 - (v - min) * 70 / spread : 40)).join(' ');
  return <Svg width="100%" height={82} viewBox="0 0 300 82" preserveAspectRatio="none">
    <Polyline points={points} stroke="#438aff" strokeWidth={2} fill="none" strokeLinejoin="round" />
  </Svg>;
}
/** What the list says when it has no rows to show. */
const STATUS = {
  loading: '', saved: 'No collections saved yet', hidden: 'No matches on this page', none: 'Nothing found',
} as const;
const fields = [['trait', 'Trait type'], ['value', 'Trait value'], ['rarity', 'Max rank']] as const;
/** One NFT in a collection's grid. */
function ItemTile({ entry, width, onPress }: { entry: Entry; width: number; onPress: () => void }) {
  const { t } = useTranslation();
  const { pane, frost } = useTileGlass();
  return <Pressable style={({ pressed }) => [s.tile, { width }, pane && [s.tilePane, pane], pressed && { opacity: 0.85 }]} accessibilityRole="button" onPress={onPress}>
    {frost}
    <NftArt uri={entry.image} width={Math.ceil(width)} style={[s.art, !!pane && s.artOnPane]} />
    <View style={[s.tileWords, !!pane && s.tileWordsOnPane]}>
      <Text style={s.label} numberOfLines={1}>{entry.name}</Text>
      <Text style={s.sub} numberOfLines={1}>{entry.rarity ? t('market.discovery.rarity', { defaultValue: 'Rarity' }) + ' #' + entry.rarity : '#' + entry.tokenId}</Text>
    </View>
  </Pressable>;
}

export function Discovery({ viewer, focused, canTrade, bottom, onBuy, onNative }: {
  viewer: string; focused: boolean; canTrade: boolean; bottom: number; onBuy: (l: OpenSeaListing) => void; onNative: (r: Entry) => void;
}) {
  const { t } = useTranslation();
  const localize = (items: string[][]) => items.map(([id, label]) => [id, t(`market.discovery.${id || "networks"}`, { defaultValue: label })]);
  const d = useDiscovery(viewer, focused, canTrade);
  const { item, collection, order, mode, feed, details, listing } = d;
  const { width } = useWindowDimensions();
  const grid = mode === 'items';
  const stats = !['new', 'saved', 'search', 'creators', 'activity'].includes(mode);
  const chart = details.data?.chart;
  const meta = details.data?.collection || collection;
  useEffect(() => {
    if (!focused || (!item && !collection)) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { d.back(); return true; });
    return () => sub.remove();
  }, [focused, item, collection, d.back]);
  const star = (r: Entry) => <Pressable accessibilityRole="button" accessibilityState={{ selected: d.watching(r) }}
    accessibilityLabel={d.watching(r) ? t('market.discovery.removeWatch', { name: r.name, defaultValue: 'Remove {{name}} from watchlist' }) : t('market.discovery.addWatch', { name: r.name, defaultValue: 'Add {{name}} to watchlist' })} onPress={() => d.toggle(r)} style={s.star}>
    <Icon name="Star" size={18} color={d.watching(r) ? '#FFFFFF' : '#a1a1aa'} fill={d.watching(r) ? '#FFFFFF' : 'transparent'} strokeWidth={1.6} />
  </Pressable>;
  const back = <Pressable accessibilityRole="button" style={s.row} onPress={d.back}>
    <Icon name="ChevronLeft" size={18} color="#a1a1aa" /><Text numberOfLines={1} style={[s.label, s.flex]}>{item && collection ? collection.name : t('market.rankings', { defaultValue: 'Rankings' })}</Text>
  </Pressable>;
  if (item) return <ScrollView contentContainerStyle={{ paddingTop: 8, paddingBottom: bottom }}>
    <ScenePane edge><View style={s.header}>
      {back}
      <NftArt uri={item.image} width={width - 32} style={s.art} />
      <Text style={s.title}>{item.name}</Text>
      <Text selectable style={s.sub}>{item.chain} · {item.contract} · #{item.tokenId}</Text>
      {item.rarity != null && <Text style={s.label}>{t('market.discovery.rarity', { defaultValue: 'Rarity' })} #{item.rarity}</Text>}
      {canTrade && (listing ? <KitButton label={`${t('market.discovery.review', { defaultValue: 'Review purchase' })} · ${formatPrice(listing.price, listing.currencyDecimals)} ETH`} onPress={() => onBuy(listing)} />
        : <Text style={s.sub}>{d.quote.isFetching ? t('market.discovery.checking', { defaultValue: 'Checking listing…' }) : t('market.discovery.noListing', { defaultValue: 'No supported ETH listing available' })}</Text>)}
      {canTrade && d.quote.isError && <KitButton variant="quiet" label={t('market.discovery.checkAgain', { defaultValue: 'Check again' })} onPress={() => d.quote.refetch()} />}
      {!collection && item.slug && <KitButton variant="quiet" label={t('market.discovery.view', { defaultValue: 'View collection' })} onPress={() => { d.back(); d.open({ name: item.slug!, slug: item.slug, image: item.image, chain: item.chain }); }} />}
      <View style={s.wrap}>{item.traits?.map(([name, value], i) => <Pressable key={i} accessibilityRole="button" disabled={!collection} style={s.pill} onPress={() => d.filterBy(name, value)}>
        <Text style={s.label}>{name} · {value}</Text></Pressable>)}</View>
    </View></ScenePane>
  </ScrollView>;
  const header = <ScenePane edge><View style={s.header}>
    {collection && meta ? <>
      {back}
      <View style={s.row}>
        <NftArt uri={meta.image} width={48} style={s.thumb} />
        <View style={s.flex}><Text style={s.title}>{meta.name}</Text><Text style={s.sub}>{meta.chain} · OpenSea</Text></View>
        {star(meta)}
      </View>
    </> : <>
      <TextInput placeholder={t('market.discovery.search', { defaultValue: 'Search collections and NFTs' })} accessibilityLabel={t('market.discovery.search', { defaultValue: 'Search collections and NFTs' })} placeholderTextColor="#a1a1aa"
        value={d.input} onChangeText={d.setInput} maxLength={100} autoCorrect={false} autoCapitalize="none" style={s.field} clearButtonMode="while-editing" />
      <Tabs options={localize(boards)} value={mode} select={d.select} />
      {!['creators','saved'].includes(mode) && <Tabs options={localize(mode === 'new' ? networks.slice(1) : networks)} value={d.chain} select={d.setChain} />}
    </>}
    {(!!collection || !['new', 'saved', 'search'].includes(mode)) && <Tabs options={d.periods} value={d.period} select={d.setPeriod} />}
    {collection && meta && <>
      <View style={s.wrap}>{[[t('market.discovery.floorPrice', { defaultValue: 'Floor' }),display(meta.floor,meta.unit)],[t('market.discovery.volumeLabel', { defaultValue: 'Trading volume' }),display(meta.volume,meta.volumeUnit)],[t('nftMarket.actSales', { defaultValue: 'Sales' }),display(meta.sales)],[t('market.discovery.owners', { defaultValue: 'Owners' }),display(meta.owners)]].map(([label,v]) =>
        <View key={label} style={s.stat}><Text style={s.sub}>{label}</Text><Text style={s.label}>{v}</Text></View>)}</View>
      {chart && chart.points.length > 1 ? <>
        <Text style={s.sub}>{t('market.discovery.history', { defaultValue: 'Floor history' })} · {chart.unit} · {changeText(chart.change)}</Text><Chart values={chart.points} />
      </> : details.isLoading ? <SkeletonBlock style={s.chartWaiting} /> : null}
      <Tabs options={localize(orders)} value={order} select={d.setOrder} />
      {grid && <>
        <View style={s.row}>{fields.map(([key, label]) => <TextInput key={key} accessibilityLabel={t(`market.discovery.field.${key}`, { defaultValue: label })} placeholder={t(`market.discovery.field.${key}`, { defaultValue: label })}
          placeholderTextColor="#a1a1aa" style={[s.field, s.flex]} value={d.draft[key]} autoCorrect={false} autoCapitalize="none"
          maxLength={key === 'rarity' ? 9 : 100} keyboardType={key === 'rarity' ? 'number-pad' : 'default'} onChangeText={v => d.setDraft({ ...d.draft, [key]: v })} />)}</View>
        <View style={s.row}>
          <KitButton label={t('market.discovery.apply', { defaultValue: 'Apply filters' })} disabled={!d.canApply} onPress={d.apply} />
          <KitButton variant="quiet" label={t('common.clear', { defaultValue: 'Clear' })} onPress={d.clear} />
        </View>
      </>}
    </>}
    {mode === 'search' && !d.busy && <FractionResults search={d.search} />}
    {d.saveError && <Text accessibilityRole="alert" style={s.sub}>{t('market.discovery.saveError', { defaultValue: 'Couldn’t save this watchlist on your device.' })}</Text>}
    {!grid && (!!d.source || stats) && <View style={s.heads}><Text style={[s.sub, s.flex]}>{d.source}</Text>
      {stats && <><Text numberOfLines={1} style={[s.sub, s.right]}>{t('market.discovery.floorPrice', { defaultValue: 'Floor' })}</Text><Text numberOfLines={1} style={[s.sub, s.right]}>{d.movers ? t('market.discovery.change', { defaultValue: 'Change' }) : mode === 'sales' ? t('nftMarket.actSales', { defaultValue: 'Sales' }) : t('market.discovery.volumeShort', { defaultValue: 'Vol.' })}</Text><View style={s.star} /></>}</View>}
  </View></ScenePane>;
  const retry = <KitButton variant="quiet" label={t('market.retry', { defaultValue: 'Retry' })} onPress={() => feed.isFetchNextPageError ? feed.fetchNextPage() : feed.refetch()} />;
  const more = <KitButton variant="quiet" disabled={feed.isFetching} label={feed.isFetchingNextPage ? t('market.discovery.loading', { defaultValue: 'Loading…' }) : t('nftMarket.loadMore', { defaultValue: 'Load more' })} onPress={d.more} />;
  const empty = d.status === 'loading'
    ? <ScenePane edge><PageContentSkeleton section shape={grid ? 'tiles' : 'rows'} count={grid ? 4 : 8} style={s.waiting} /></ScenePane>
    : d.status === 'error' ? <LoadErrorState art="nftmarket" onRetry={() => feed.refetch()} />
    : d.status ? <PageEmpty icon="nftmarket"
      title={t(`market.discovery.status.${d.status}`, { defaultValue: STATUS[d.status] })}
      action={d.status === 'hidden' ? more : undefined} /> : null;
  const tile = Math.floor((width - 44) / 2);
  return <FlatList<Entry> key={collection ? collection.slug + (grid ? '-grid' : '-activity') : 'rankings'} data={d.rows}
    numColumns={grid ? 2 : 1} columnWrapperStyle={grid ? s.columns : undefined} contentContainerStyle={{ paddingTop: 8, paddingBottom: bottom }}
    keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" keyExtractor={keyOf} initialNumToRender={10} windowSize={7}
    ListHeaderComponent={header} ListEmptyComponent={empty} onEndReached={() => { if (d.rows.length && !feed.isError) d.more(); }} onEndReachedThreshold={PAGE_LEAD}
    refreshControl={<DeHubRefreshControl enabled={mode !== 'saved' && !d.busy} refreshing={feed.isRefetching && !feed.isFetchingNextPage} onRefresh={() => { void feed.refetch(); if (collection) void details.refetch(); }} />}
    renderItem={({ item: r, index }) => grid ? <ItemTile entry={r} width={tile} onPress={() => d.open(r)} /> : <PaneRow first={index === 0} last={index === d.rows.length - 1}>
      <View style={[s.listRow, index > 0 && s.divider]}>
        <Pressable accessibilityRole="button" style={[s.row, s.flex]} onPress={() => r.mints ? onNative(r) : d.open(r)}>
          {mode !== 'activity' && <Text style={s.rank}>{index + 1}</Text>}
          <NftArt uri={r.image} postTokenId={r.mints ? r.tokenId : undefined} width={36} style={s.thumb} />
          <View style={s.flex}><View style={s.name}><Text style={[s.label, { flexShrink: 1 }]} numberOfLines={/\s/.test(r.name) ? 2 : 1} adjustsFontSizeToFit={!/\s/.test(r.name)} minimumFontScale={0.75}>{r.name}</Text>
            {r.verified && <Icon name="CircleCheck" color="#438aff" size={14} />}</View>
            {!r.mints && <Text style={s.sub} numberOfLines={2}>{r.type ? r.type + ' · ' + dateText(r.at) : r.chain || r.slug}</Text>}</View>
          {r.mints ? <Text style={s.label}>{t('market.discovery.minted', { n: r.mints, defaultValue: '{{n}} minted' })}</Text> : r.type ? <Text style={s.label}>{display(r.price, r.unit)}</Text> : stats && <>
            <Text style={[s.label, s.right]} numberOfLines={2}>{display(r.floor, r.unit)}</Text>
            <Text style={[s.label, s.right]} numberOfLines={2}>{d.movers ? changeText(r.change) : mode === 'sales' ? display(r.sales) : display(r.volume, r.volumeUnit)}</Text>
          </>}
        </Pressable>
        {!r.tokenId && star(r)}
      </View>
    </PaneRow>}
    ListFooterComponent={d.rows.length && mode !== 'saved' && (feed.isError || (feed.hasNextPage && !d.busy)) ? <View style={s.footer}>{feed.isError ? retry : more}</View> : null}
  />;
}
const s = StyleSheet.create({
  header: { gap: 10, paddingHorizontal: 16 }, waiting: { maxWidth: undefined },
  flex: { flex: 1, minWidth: 0 }, row: { flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: 38 },
  listRow: { flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: 52, paddingVertical: 5, paddingHorizontal: 16 },
  heads: { flexDirection: 'row', gap: 6, alignItems: 'center' }, footer: { alignItems: 'center', paddingVertical: 12 },
  wrap: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' }, name: { flexDirection: 'row', gap: 3, alignItems: 'center' },
  title: { fontSize: 20, fontWeight: '800', color: '#fff' }, label: { color: '#fff', fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  sub: { color: '#c0c2cb', fontSize: 12 }, rank: { fontSize: 11, color: '#c0c2cb', minWidth: 14, fontVariant: ['tabular-nums'] },
  pill: { minHeight: 38, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.18)' },
  field: { paddingHorizontal: 12, paddingVertical: 9, color: '#fff', fontSize: 13, backgroundColor: 'rgba(255,255,255,0.05)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', borderRadius: 12 },
  columns: { gap: 12, paddingHorizontal: 16 }, tile: { marginBottom: 12 }, tilePane: { borderRadius: 12, overflow: 'hidden' },
  tileWords: { gap: 3, paddingTop: 6 }, tileWordsOnPane: { paddingHorizontal: 10, paddingBottom: 10 },
  art: { width: '100%', aspectRatio: 1, borderRadius: 12 }, artOnPane: { borderRadius: 0 },
  thumb: { width: 36, height: 36, borderRadius: 10 }, star: { width: 34, height: 42, alignItems: 'center', justifyContent: 'center' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(145,145,155,0.28)' }, chartWaiting: { width: '100%', height: 82, borderRadius: 8 },
  stat: { minWidth: '44%', flexGrow: 1, gap: 3 }, right: { textAlign: 'right', width: '19%' },
  fractions: { gap: 4 },
});
