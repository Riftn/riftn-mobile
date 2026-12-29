import MotionClipPlayer from './MotionClipPlayer';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { FlatList, Modal, Pressable, ScrollView, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { formatCount } from '../../libs/format-count';
import Icon from '../ui/Icon';
import { useTranslation } from 'react-i18next';
import { clipName } from '../../i18n/motionClipNames';
import '../../i18n/registerMotionLibrary';
import PageSafeArea from '../common/PageSafeArea';
import ThemeSurface from '../ui/ThemeSurface';
import SmartImage from '../common/SmartImage';
import PageContentSkeleton from '../common/PageContentSkeleton';
import SkeletonBlock from '../Feed/SkeletonBlock';
import LoadErrorState from '../ui/LoadErrorState';
import StepOver from '../ui/StepOver';
import { KitButton, usePickedChip } from '../page/PageKit';
import { useSearchFieldMaterial } from '../../hooks/useSearchFieldMaterial';
import { featuredMotionClips, loadFeaturedMotionClips, loadMotionCatalog, searchMotionClips, type MotionClip } from '../../libs/motionLibrary';
import { SceneGlass, SceneLine, useOnScene } from '../page/tileGlass';
import KeyboardSpace from '../ui/KeyboardSpace';
import SheetEmpty from '../ui/SheetEmpty';
import { spanText } from '../../libs/short-span';

const HEAD = { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' } as const;

/** One look on the wall: a placeholder until its picture is there, then the picture with its words. */
function LookTile({ clip, width, height }: { clip: MotionClip; width: number; height: number }) {
  const [drawn, setDrawn] = useState(false);
  return <View style={{ width, height, borderRadius: 10, overflow: 'hidden' }}>
    <SkeletonBlock style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 0 }} />
    <SmartImage source={{ uri: clip.poster }} recyclingKey={clip.id} contentFit="cover" transition={140} onLoad={() => setDrawn(true)} style={{ width, height }} />
    {drawn && <>
      <LinearGradient pointerEvents="none" colors={['transparent', 'rgba(0,0,0,0.72)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: height / 2 }} />
      <View pointerEvents="none" style={{ position: 'absolute', top: 6, left: 6, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: 'hsla(0,0%,0%,0.6)' }}>
        <Text style={{ color: 'hsla(0,0%,100%,1)', fontSize: 11, fontWeight: '700' }}>{spanText({ second: Math.ceil(clip.seconds) })}</Text>
      </View>
      <View pointerEvents="none" style={{ position: 'absolute', left: 8, right: 8, bottom: 8 }}>
        <Text style={{ color: 'hsla(0,0%,100%,1)', fontSize: 12, fontWeight: '700' }} numberOfLines={1}>{clipName(clip.name)}</Text>
      </View>
    </>}
  </View>;
}

/**
 * The Creator Studio's motion clips. `rail` is the Creator page's big carousel;
 * `grid` fills the empty studio with a two-column wall of looks; `showroom`
 * (Scroller theme) plays one look full width with a trending row under it.
 * Every variant opens the same preview sheet with Recast / Copy motion.
 */
export default function MotionLibraryShowcase({ onPick, onMaboroshi, compact = false, variant = 'rail', extraChip, limit = 24 }: { onPick: (clip: MotionClip, workflow: 'swap' | 'motion') => void; onMaboroshi?: (clip: MotionClip) => void; compact?: boolean; variant?: 'rail' | 'grid' | 'showroom'; extraChip?: ReactNode; /** Looks on the page before the full library takes over. */ limit?: number }) {
  const { t } = useTranslation();
  const searchField = useSearchFieldMaterial();
  const onScene = useOnScene();
  const picked = usePickedChip();
  const { width } = useWindowDimensions();
  const [clips, setClips] = useState<MotionClip[]>(() => featuredMotionClips()?.clips ?? []);
  // The full library is a list of its own. Put in place of the page's looks, it
  // emptied the page behind it and moved the chips about.
  const [catalog, setCatalog] = useState<MotionClip[]>([]);
  const [total, setTotal] = useState(() => featuredMotionClips()?.total ?? clips.length);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [library, setLibrary] = useState(false);
  const [preview, setPreview] = useState<MotionClip | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');
  const [shelf, setShelf] = useState('All');
  const rail = useRef<ScrollView>(null);
  const railOffset = useRef(0);
  useEffect(() => { let cancelled = false; setError(false);
    loadFeaturedMotionClips().then(data => { if (!cancelled) { setClips(data.clips); setTotal(data.total ?? data.clips.length); } }).catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; };
  }, [attempt]);
  const [catalogFailed, setCatalogFailed] = useState(false);
  useEffect(() => {
    if (!library || catalog.length) return;
    let cancelled = false; setCatalogFailed(false);
    loadMotionCatalog().then(data => { if (!cancelled) setCatalog(data.clips); }).catch(() => { if (!cancelled) setCatalogFailed(true); });
    return () => { cancelled = true; };
  }, [attempt, library, catalog.length]);
  const featured = clips.filter(clip => clip.variants.length && (category === 'All' || clip.category === category)).slice(0, 12);
  const results = searchMotionClips(catalog, query, shelf);
  const categories = ['All', ...new Set(clips.map(clip => clip.category))];
  const shelves = catalog.length ? ['All', ...new Set(catalog.map(clip => clip.category))] : categories;
  const choose = (clip: MotionClip, workflow: 'swap' | 'motion') => { setLibrary(false); setPreview(null); onPick(clip, workflow); };
  // One step at a time: a clip opened from the list goes back to it.
  const leave = () => { if (!preview) setLibrary(false); setPreview(null); };
  const actions = (clip: MotionClip, modal = false) => <View className="mt-3 gap-2"><View className="flex-row gap-2">
    <Pressable accessibilityRole="button" onPress={() => choose(clip, 'swap')} className="min-h-11 flex-1 justify-center rounded-[10px] bg-white px-3 py-2"><Text className="text-center text-sm font-semibold text-black">{t('motionLibrary.recast')}</Text></Pressable>
    <Pressable accessibilityRole="button" onPress={() => choose(clip, 'motion')} className={`min-h-11 flex-1 justify-center rounded-xl border px-3 py-2 ${modal ? 'border-white/20' : 'border-theme-neutrals-600'}`}><Text className={`text-center text-sm font-semibold ${modal ? 'text-white' : 'text-theme-neutrals-100'}`}>{t('motionLibrary.copyMotion')}</Text></Pressable>
    </View>{onMaboroshi && <Pressable accessibilityRole="button" onPress={() => { setLibrary(false); setPreview(null); onMaboroshi(clip); }} className={`min-h-11 justify-center rounded-[10px] border px-3 py-2 ${modal ? 'border-white/20' : 'border-theme-neutrals-600'}`}><Text className={`text-center text-sm font-semibold ${modal ? 'text-white' : 'text-theme-neutrals-100'}`}>{t('creator.toolMaboroshi')}</Text></Pressable>}
  </View>;
  const card = (clip: MotionClip, size: number, modal = false) => <View style={{ width: size }}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('motionLibrary.preview', { name: clipName(clip.name) })} onPress={() => setPreview(clip)}>
      <SkeletonBlock style={{ position: 'absolute', left: 0, top: 0, width: size, height: size * 4 / 3, borderRadius: 14 }} />
      <SmartImage source={{ uri: clip.poster }} recyclingKey={clip.id} contentFit="cover" style={{ width: size, height: size * 4 / 3, borderRadius: 14 }} />
      <View style={{ position: 'absolute', left: 12, bottom: 12, padding: 12, borderRadius: 24, backgroundColor: '#000b' }}><Icon name="Play" color="hsla(0,0%,100%,1)" size={16} fill="hsla(0,0%,100%,1)" /></View>
    </Pressable>
    <Text className={`mt-3 text-base font-semibold ${modal ? 'text-white' : 'text-theme-neutrals-100'}`} numberOfLines={1}>{clipName(clip.name)}</Text>
    <Text className={`mt-1 text-xs ${modal ? 'text-white/60' : 'text-theme-neutrals-400'}`}>{t(`motionLibrary.category${clip.category}`)} · {spanText({ second: Math.ceil(clip.seconds) })}</Text>{modal ? null : actions(clip)}
  </View>;
  const modal = <>
    <Modal visible={library || !!preview} animationType="slide" onRequestClose={leave}>
      <ThemeSurface page />
      <PageSafeArea above>
        <View className="flex-row items-center justify-between px-4 py-2"><Text className="flex-1 text-xl font-bold text-white" numberOfLines={2}>{preview ? clipName(preview.name) : t('motionLibrary.title')}</Text><Pressable accessibilityRole="button" accessibilityLabel={t(preview && library ? 'motionLibrary.back' : 'common.close')} onPress={leave} className="h-12 w-12 items-center justify-center"><Icon name={preview && library ? 'ArrowLeft' : 'X'} color="white" size={24} /></Pressable></View>
        <StepOver over={preview ? <ScrollView contentContainerStyle={{ padding: 16 }}><MotionClipPlayer key={preview.id} clip={preview} width={width - 32} />{actions(preview, true)}</ScrollView> : null}>{library ? <>
          <TextInput value={query} onChangeText={setQuery} onFocus={searchField.onFocus} onBlur={searchField.onBlur} style={searchField.surface} placeholder={t('motionLibrary.search')} accessibilityLabel={t('motionLibrary.search')} placeholderTextColor="#a1a1aa" className="mx-4 my-2 min-h-12 rounded-[12px] px-4 text-white" />
          <View><ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, padding: 16 }}>{shelves.map(item => <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: shelf === item }} onPress={() => setShelf(item)} className={`min-h-11 justify-center rounded-xl px-4 ${item === shelf ? 'bg-white' : 'border border-white/20'}`}><Text style={{ color: shelf === item ? '#09090b' : '#d4d4d8' }}>{t(`motionLibrary.category${item}`)}</Text></Pressable>)}</ScrollView></View>
          <FlatList data={results} numColumns={2} keyExtractor={clip => clip.id} initialNumToRender={12} maxToRenderPerBatch={12} windowSize={5} contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 16, gap: 24 }} columnWrapperStyle={{ gap: 12 }}
            ListEmptyComponent={catalogFailed ? <LoadErrorState compact onRetry={() => setAttempt(value => value + 1)} />
              : catalog.length ? <SheetEmpty icon="search" text={t('explorePage.noResults')} />
              : <PageContentSkeleton section shape="tiles" count={6} style={{ paddingHorizontal: 0 }} />}
            renderItem={({ item }) => card(item, (width - 44) / 2, true)} />
        </> : null}</StepOver>
        <KeyboardSpace />
      </PageSafeArea>
    </Modal>
  </>;
  const [hero, setHero] = useState(0);
  const looks = clips.filter(clip => clip.variants.length && (category === 'All' || clip.category === category)).slice(0, limit);
  // The Creator page insets everything by 16, the studio by 12.
  const inset = onScene ? 8 : limit < 24 ? 16 : 12;
  const head = (title: string) => <SceneLine fill style={[HEAD, onScene ? { marginHorizontal: 8, marginBottom: 8 } : { paddingHorizontal: inset, paddingBottom: 10 }]}>
    <Text accessibilityRole="header" className="text-[17px] font-extrabold text-theme-neutrals-100">{title}</Text>
    <Pressable accessibilityRole="button" onPress={() => setLibrary(true)} hitSlop={8} className="min-h-11 justify-center">
      <Text className="text-[13px] font-bold text-theme-neutrals-400">{clips.length ? t('creator.looksCount', { count: total, formatted: formatCount(total), defaultValue: '{{formatted}} clips' }) : ''}</Text>
    </Pressable>
  </SceneLine>;
  if (variant === 'grid') {
    const column = Math.floor((width - inset * 2 - 8) / 2);
    const tile = (clip: MotionClip, index: number) => {
      const height = Math.round(column * (index % 3 === 0 ? 1.45 : 1.15));
      return <Pressable key={clip.id} accessibilityRole="button" accessibilityLabel={t('motionLibrary.preview', { name: clipName(clip.name) })} onPress={() => setPreview(clip)} style={{ marginBottom: 8 }}>
        <LookTile clip={clip} width={column} height={height} />
      </Pressable>;
    };
    return <View className="pt-3">
      {head(t('creator.startFromLook', { defaultValue: 'Start from a look' }))}
      {error ? <LoadErrorState compact onRetry={() => setAttempt(value => value + 1)} /> : <>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6, paddingHorizontal: inset, paddingBottom: 12 }}>
          {extraChip}
          {categories.slice(0, 8).map(item => <Pressable key={item} accessibilityRole="button" accessibilityState={{ selected: category === item }} onPress={() => setCategory(item)}>
            {/* Fill on an inner View: the app's control repaint skips it. */}
            <View className={`h-8 justify-center rounded-lg px-3 ${item === category ? 'bg-theme-neutrals-100' : 'border border-theme-neutrals-700 bg-theme-neutrals-800'}`} style={item === category && picked?.box}>
              {item === category ? null : <SceneGlass radius={8} />}
              <Text className={`text-[13px] font-semibold ${item === category ? 'text-theme-neutrals-900' : 'text-theme-neutrals-100'}`} style={item === category && picked?.word}>{t(`motionLibrary.category${item}`)}</Text>
            </View>
          </Pressable>)}
          {!clips.length && [46, 62, 62, 68, 54].map((chip, index) => <SkeletonBlock key={index} style={{ width: chip, height: 32, borderRadius: 8 }} />)}
        </ScrollView>
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: inset }}>
          {[0, 1].map(side => <View key={side} style={{ width: column }}>
            {!looks.length && [0, 1, 2].map(n => <SkeletonBlock key={n} style={{ width: column, height: column * (n === side ? 1.45 : 1.15), borderRadius: 10, marginBottom: 8 }} />)}
            {looks.filter((_, index) => index % 2 === side).map((clip, index) => tile(clip, index * 2 + side))}
          </View>)}
        </View>
        {limit < 24 && looks.length > 0 && <KitButton style={{ marginHorizontal: inset, marginTop: 4 }} variant="quiet" label={t('motionLibrary.browse', { count: total, formatted: formatCount(total) })} onPress={() => setLibrary(true)} />}
      </>}
      {modal}
    </View>;
  }
  if (variant === 'showroom') {
    const heroHeight = Math.round(width * 1.25);
    const pick = looks.length ? looks[hero % looks.length] : undefined;
    return <View>
      <ScrollView horizontal pagingEnabled showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={event => setHero(Math.round(event.nativeEvent.contentOffset.x / width))}>
        {(looks.length ? looks.slice(0, 5) : [undefined]).map((clip, index) => <View key={clip?.id ?? index} style={{ width, height: heroHeight }} className="bg-theme-neutrals-800">
          {clip && <SmartImage source={{ uri: clip.poster }} recyclingKey={clip.id} contentFit="cover" style={{ width, height: heroHeight }} />}
          <LinearGradient pointerEvents="none" colors={['rgba(0,0,0,0.35)', 'transparent', 'rgba(0,0,0,0.85)']} locations={[0, 0.35, 1]} style={{ position: 'absolute', inset: 0 }} />
        </View>)}
      </ScrollView>
      {pick && <View pointerEvents="box-none" style={{ position: 'absolute', left: 16, right: 16, top: heroHeight - 196 }}>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {[t('creator.madeOnDehub'), `${t(`motionLibrary.category${pick.category}`)} · ${spanText({ second: Math.ceil(pick.seconds) })}`].map(label => <View key={label} style={{ paddingHorizontal: 7, paddingVertical: 3, borderRadius: 6, backgroundColor: 'hsla(0,0%,0%,0.6)' }}><Text style={{ color: 'hsla(0,0%,100%,1)', fontSize: 11, fontWeight: '700' }}>{label}</Text></View>)}
        </View>
        <Text style={{ color: 'hsla(0,0%,100%,1)', fontSize: 30, fontWeight: '800', letterSpacing: -0.6, lineHeight: 33, marginTop: 10 }} numberOfLines={2}>{clipName(pick.name)}</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 14 }}>
          <Pressable accessibilityRole="button" onPress={() => choose(pick, 'swap')} style={({ pressed }) => ({ flex: 1, opacity: pressed ? 0.85 : 1 })}>
            <View style={{ height: 44, borderRadius: 10, backgroundColor: 'hsla(0,0%,100%,1)', alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: 'hsla(240,10%,4%,1)', fontSize: 14, fontWeight: '700' }}>{t('creator.useThisLook', { defaultValue: 'Use this look' })}</Text></View>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t('motionLibrary.preview', { name: clipName(pick.name) })} onPress={() => setPreview(pick)} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
            <View style={{ width: 44, height: 44, borderRadius: 10, backgroundColor: 'hsla(0,0%,0%,0.35)', borderWidth: 1, borderColor: 'hsla(0,0%,100%,0.3)', alignItems: 'center', justifyContent: 'center' }}><Icon name="Play" color="hsla(0,0%,100%,1)" size={18} fill="hsla(0,0%,100%,1)" /></View>
          </Pressable>
        </View>
        <View style={{ flexDirection: 'row', gap: 5, marginTop: 14 }}>
          {looks.slice(0, 5).map((clip, index) => <View key={clip.id} style={{ height: 6, width: index === hero ? 18 : 6, borderRadius: 3, backgroundColor: index === hero ? 'hsla(0,0%,100%,1)' : 'hsla(0,0%,100%,0.4)' }} />)}
        </View>
      </View>}
      <View className="pt-4">
        {head(t('creator.trendingLooks', { defaultValue: 'Trending' }))}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingHorizontal: 12, paddingBottom: 12 }}>
          {extraChip}
          {looks.slice(5, 17).map(clip => <Pressable key={clip.id} accessibilityRole="button" accessibilityLabel={t('motionLibrary.preview', { name: clipName(clip.name) })} onPress={() => setPreview(clip)}>
            <SmartImage source={{ uri: clip.poster }} recyclingKey={clip.id} contentFit="cover" style={{ width: 104, height: 140, borderRadius: 10 }} />
            <LinearGradient pointerEvents="none" colors={['transparent', 'rgba(0,0,0,0.72)']} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 70, borderRadius: 10 }} />
            <Text pointerEvents="none" style={{ position: 'absolute', left: 8, right: 8, bottom: 8, color: 'hsla(0,0%,100%,1)', fontSize: 12, fontWeight: '700' }} numberOfLines={1}>{clipName(clip.name)}</Text>
          </Pressable>)}
        </ScrollView>
      </View>
      {modal}
    </View>;
  }
  return <View className="py-6">
    {!compact && <View className="px-4"><Text className="text-[30px] font-black leading-[33px] text-theme-neutrals-100">{t('motionLibrary.title')}</Text><Text className="mt-3 text-sm text-theme-neutrals-400">{t('motionLibrary.intro')}</Text></View>}
    {error ? <LoadErrorState compact onRetry={() => setAttempt(value => value + 1)} /> : <>
      <View className={`${compact ? 'mb-2' : 'my-4'} flex-row items-center justify-between px-4`}><Pressable accessibilityRole="button" onPress={() => setLibrary(true)} className={compact ? 'min-h-11 justify-center px-3' : 'min-h-11 justify-center'}>{compact ? <SceneGlass radius={10} /> : null}<Text className="text-sm font-semibold text-theme-neutrals-100 underline">{clips.length ? t('motionLibrary.browse', { count: total }) : t('common.loading')}</Text></Pressable>
        {!compact && <View className="flex-row gap-2">{[-1, 1].map(direction => <Pressable key={direction} accessibilityRole="button" accessibilityLabel={t(direction < 0 ? 'maboroshiShowcase.previous' : 'maboroshiShowcase.next')} onPress={() => rail.current?.scrollTo({ x: Math.max(0, railOffset.current + direction * width * .8), animated: true })} className="h-11 w-11 items-center justify-center rounded-full border border-white/20"><Icon name={direction < 0 ? 'ArrowLeft' : 'ArrowRight'} color="white" size={18} /></Pressable>)}</View>}
      </View>
      {!compact && <ScrollView ref={rail} horizontal showsHorizontalScrollIndicator={false} onScroll={event => { railOffset.current = event.nativeEvent.contentOffset.x; }} scrollEventThrottle={64} snapToInterval={Math.min(width * .7, 300) + 16} decelerationRate="fast" contentContainerStyle={{ gap: 16, paddingHorizontal: 16 }}>{featured.map(clip => <View key={clip.id}>{card(clip, Math.min(width * .7, 300))}</View>)}</ScrollView>}
    </>}
    {modal}
  </View>;
}
