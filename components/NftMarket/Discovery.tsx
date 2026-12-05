import React, { useEffect } from 'react';
import { BackHandler, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import { Star, BadgeCheck, ChevronLeft } from 'lucide-react-native';
import { NftArt, formatPrice } from './NftTile';
import { boards, networks, orders, keyOf, display, changeText, dateText, useDiscovery, type Entry } from '../../libs/market/useDiscovery';
import type { OpenSeaListing } from '../../services/nft-market.service';

function Tabs({ options, value, select }: { options: string[][]; value: string; select: (v: string) => void }) {
  return <ScrollView horizontal nestedScrollEnabled keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={s.rail}>
    {options.map(([id, title]) => <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected: value === id }}
      onPress={() => select(id)} style={[s.pill, value === id && s.active]}><Text style={s.label}>{title}</Text></Pressable>)}
  </ScrollView>;
}
function Chart({ values }: { values: number[] }) {
  const min = Math.min(...values), spread = Math.max(...values) - min;
  const points = values.map((v, i) => (i * 300 / (values.length - 1)) + ',' + (spread ? 76 - (v - min) * 70 / spread : 40)).join(' ');
  return <Svg width="100%" height={82} viewBox="0 0 300 82" preserveAspectRatio="none">
    <Polyline points={points} stroke="#438aff" strokeWidth={2} fill="none" strokeLinejoin="round" />
  </Svg>;
}
const fields = [['trait', 'Trait type'], ['value', 'Trait value'], ['rarity', 'Max rank']] as const;
export function Discovery({ viewer, focused, canTrade, bottom, onBuy, onNative }: {
  viewer: string; focused: boolean; canTrade: boolean; bottom: number; onBuy: (l: OpenSeaListing) => void; onNative: (r: Entry) => void;
}) {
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
    accessibilityLabel={(d.watching(r) ? 'Unwatch ' : 'Watch ') + r.name} onPress={() => d.toggle(r)} style={s.star}>
    <Star size={18} color={d.watching(r) ? '#639dff' : '#a1a1aa'} fill={d.watching(r) ? '#639dff' : 'transparent'} strokeWidth={1.6} />
  </Pressable>;
  const back = <Pressable accessibilityRole="button" style={s.row} onPress={d.back}>
    <ChevronLeft size={18} color="#8e9bac" /><Text numberOfLines={1} style={[s.label, s.flex]}>{item && collection ? collection.name : 'Rankings'}</Text>
  </Pressable>;
  if (item) return <ScrollView contentContainerStyle={[s.content, { paddingBottom: bottom }]}>
    {back}
    <NftArt uri={item.image} width={width - 32} style={s.art} />
    <Text style={s.title}>{item.name}</Text>
    <Text selectable style={s.sub}>{item.chain} · {item.contract} · #{item.tokenId}</Text>
    {item.rarity != null && <Text style={s.label}>Rarity #{item.rarity}</Text>}
    {canTrade && (listing ? <Pressable accessibilityRole="button" style={[s.pill, s.active]} onPress={() => onBuy(listing)}>
      <Text style={s.label}>Review purchase · {formatPrice(listing.price, listing.currencyDecimals)} ETH</Text>
    </Pressable> : <Text style={s.sub}>{d.quote.isFetching ? 'Checking listing…' : 'No supported ETH listing available'}</Text>)}
    {canTrade && d.quote.isError && <Pressable accessibilityRole="button" style={s.pill} onPress={() => d.quote.refetch()}><Text style={s.label}>Check again</Text></Pressable>}
    {!collection && item.slug && <Pressable accessibilityRole="button" style={s.pill} onPress={() => { d.back(); d.open({ name: item.slug!, slug: item.slug, image: item.image, chain: item.chain }); }}>
      <Text style={s.label}>View collection</Text></Pressable>}
    <View style={s.wrap}>{item.traits?.map(([name, value], i) => <Pressable key={i} disabled={!collection} style={s.pill} onPress={() => d.filterBy(name, value)}>
      <Text style={s.label}>{name} · {value}</Text></Pressable>)}</View>
  </ScrollView>;
  const header = <View style={s.header}>
    {collection && meta ? <>
      {back}
      <View style={s.row}>
        <NftArt uri={meta.image} width={48} style={s.thumb} />
        <View style={s.flex}><Text style={s.title}>{meta.name}</Text><Text style={s.sub}>{meta.chain} · OpenSea</Text></View>
        {star(meta)}
      </View>
    </> : <>
      <Text style={s.title}>Collection rankings</Text>
      <TextInput placeholder="Search collections and NFTs" accessibilityLabel="Search collections and NFTs" placeholderTextColor="#a1a1aa"
        value={d.input} onChangeText={d.setInput} maxLength={100} autoCorrect={false} autoCapitalize="none" style={s.field} clearButtonMode="while-editing" />
      <Tabs options={boards} value={mode} select={d.select} />
      {!['creators','saved'].includes(mode) && <Tabs options={mode === 'new' ? networks.slice(1) : networks} value={d.chain} select={d.setChain} />}
    </>}
    {(!!collection || !['new', 'saved', 'search'].includes(mode)) && <Tabs options={d.periods} value={d.period} select={d.setPeriod} />}
    {collection && meta && <>
      <View style={s.wrap}>{[['Floor',display(meta.floor,meta.unit)],['Volume',display(meta.volume,meta.volumeUnit)],['Sales',display(meta.sales)],['Owners',display(meta.owners)]].map(([label,v]) =>
        <View key={label} style={s.stat}><Text style={s.sub}>{label}</Text><Text style={s.label}>{v}</Text></View>)}</View>
      {chart && chart.points.length > 1 ? <>
        <Text style={s.sub}>Floor history · {chart.unit} · {changeText(chart.change)}</Text><Chart values={chart.points} />
      </> : <Text style={s.sub}>{details.isLoading ? 'Loading history…' : 'No floor history available'}</Text>}
      <Tabs options={orders} value={order} select={d.setOrder} />
      {grid && <>
        <View style={s.row}>{fields.map(([key, label]) => <TextInput key={key} accessibilityLabel={label} placeholder={label}
          placeholderTextColor="#a1a1aa" style={[s.field, s.flex]} value={d.draft[key]} autoCorrect={false} autoCapitalize="none"
          maxLength={key === 'rarity' ? 9 : 100} keyboardType={key === 'rarity' ? 'number-pad' : 'default'} onChangeText={v => d.setDraft({ ...d.draft, [key]: v })} />)}</View>
        <View style={s.row}>
          <Pressable accessibilityRole="button" style={[s.pill, d.canApply && s.active]} disabled={!d.canApply} onPress={d.apply}><Text style={s.label}>Apply filters</Text></Pressable>
          <Pressable accessibilityRole="button" style={s.pill} onPress={d.clear}><Text style={s.label}>Clear</Text></Pressable>
        </View>
      </>}
    </>}
    {d.saveError && <Text accessibilityRole="alert" style={s.sub}>Couldn’t save this watchlist on your device.</Text>}
    {!grid && <Text style={s.sub}>{d.hint}</Text>}
    {!grid && stats && <View style={s.row}><Text style={[s.sub, s.flex]}>Collection</Text>
      <Text style={[s.sub, s.right]}>Floor</Text><Text style={[s.sub, s.right]}>{d.movers ? 'Change' : mode === 'sales' ? 'Sales' : 'Volume'}</Text><View style={s.star} /></View>}
  </View>;
  return <FlatList<Entry> key={collection ? collection.slug + (grid ? '-grid' : '-activity') : 'rankings'} data={d.rows}
    numColumns={grid ? 2 : 1} columnWrapperStyle={grid ? s.columns : undefined} contentContainerStyle={[s.content, { paddingBottom: bottom }]}
    keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" keyExtractor={keyOf} initialNumToRender={10} windowSize={7}
    ListHeaderComponent={header} onEndReached={() => { if (d.rows.length && !feed.isError) d.more(); }} onEndReachedThreshold={0.5}
    refreshing={feed.isRefetching && !feed.isFetchingNextPage} onRefresh={mode === 'saved' || d.busy ? undefined : () => { void feed.refetch(); if (collection) void details.refetch(); }}
    renderItem={({ item: r, index }) => grid ? <Pressable style={s.tile} accessibilityRole="button" onPress={() => d.open(r)}>
      <NftArt uri={r.image} width={Math.ceil((width - 44) / 2)} style={s.art} />
      <Text style={s.label} numberOfLines={1}>{r.name}</Text><Text style={s.sub} numberOfLines={1}>{r.rarity ? 'Rarity #' + r.rarity : '#' + r.tokenId}</Text>
    </Pressable> : <View style={[s.row, s.divider]}>
      <Pressable accessibilityRole="button" style={[s.row, s.flex]} onPress={() => r.mints ? onNative(r) : d.open(r)}>
        {mode !== 'activity' && <Text style={s.rank}>{index + 1}</Text>}
        <NftArt uri={r.image} width={36} style={s.thumb} />
        <View style={s.flex}><View style={s.name}><Text style={[s.label, { flexShrink: 1 }]} numberOfLines={2}>{r.name}</Text>
          {r.verified && <BadgeCheck color="#438aff" size={14} />}</View>
          <Text style={s.sub} numberOfLines={2}>{r.type ? r.type + ' · ' + dateText(r.at) : r.mints ? 'Riftn' : r.chain || r.slug}</Text></View>
        {r.mints ? <Text style={s.label}>{r.mints} minted</Text> : r.type ? <Text style={s.label}>{display(r.price, r.unit)}</Text> : stats && <>
          <Text style={[s.label, s.right]} adjustsFontSizeToFit numberOfLines={2}>{display(r.floor, r.unit)}</Text>
          <Text style={[s.label, s.right]} adjustsFontSizeToFit numberOfLines={2}>{d.movers ? changeText(r.change) : mode === 'sales' ? display(r.sales) : display(r.volume, r.volumeUnit)}</Text>
        </>}
      </Pressable>
      {!r.tokenId && star(r)}
    </View>}
    ListFooterComponent={<View style={s.header}>
      {!!d.status && <Text accessibilityLiveRegion="polite" style={s.sub}>{d.status}</Text>}
      {feed.isError && mode !== 'saved' ? <Pressable style={s.pill} accessibilityRole="button" onPress={() => feed.isFetchNextPageError ? feed.fetchNextPage() : feed.refetch()}><Text style={s.label}>Retry</Text></Pressable>
        : feed.hasNextPage && mode !== 'saved' && !d.busy ? <Pressable style={s.pill} accessibilityRole="button" disabled={feed.isFetching} onPress={d.more}><Text style={s.label}>{feed.isFetchingNextPage ? 'Loading…' : 'Load more'}</Text></Pressable> : null}
    </View>}
  />;
}
const s = StyleSheet.create({
  content: { paddingHorizontal: 16, gap: 8 }, header: { gap: 10, paddingVertical: 8 },
  flex: { flex: 1, minWidth: 0 }, row: { flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: 38 },
  wrap: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' }, name: { flexDirection: 'row', gap: 3, alignItems: 'center' },
  title: { fontSize: 20, fontWeight: '800', color: '#fff' }, label: { color: '#fff', fontSize: 13, fontWeight: '600', fontVariant: ['tabular-nums'] },
  sub: { color: '#c0c2cb', fontSize: 12 }, rank: { fontSize: 11, color: '#c0c2cb', minWidth: 14, fontVariant: ['tabular-nums'] },
  rail: { gap: 6, alignItems: 'center' }, pill: { minHeight: 38, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: '#73737e' },
  active: { borderColor: '#458aff', backgroundColor: 'rgba(67,138,255,0.15)' },
  field: { paddingHorizontal: 10, paddingVertical: 9, color: '#fff', fontSize: 13, borderWidth: StyleSheet.hairlineWidth, borderColor: '#73737e', borderRadius: 12 },
  columns: { gap: 12 }, tile: { width: '48%', gap: 5, marginBottom: 10 }, art: { width: '100%', aspectRatio: 1, borderRadius: 14 },
  thumb: { width: 36, height: 36, borderRadius: 10 }, star: { width: 34, height: 42, alignItems: 'center', justifyContent: 'center' },
  divider: { paddingVertical: 5, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: 'rgba(145,145,155,0.28)' },
  stat: { minWidth: '44%', flexGrow: 1, gap: 3 }, right: { textAlign: 'right', width: '19%' },
});
