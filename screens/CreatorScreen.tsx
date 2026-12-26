import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import LoadErrorState from '../components/ui/LoadErrorState';
import { Alert, Animated, FlatList, Pressable, StyleSheet, Text, View, useWindowDimensions, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import SmartImage from '../components/common/SmartImage';
import CreatorMediaPreview from '../components/Assistant/CreatorMediaPreview';
import { MarketingWorkspace } from '../components/Assistant/MarketingWorkspace';
import ViralTemplateShowcase from '../components/Assistant/ViralTemplateShowcase';
import MotionLibraryShowcase from '../components/Assistant/MotionLibraryShowcase';
import MeshThumbnailQueue from '../components/Assistant/MeshThumbnailQueue';
import CreatorLibraryManager from '../components/Assistant/CreatorLibraryManager';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { useNavigation, useRoute, type RouteProp } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import ScreenHeader from '../components/ScreenHeader';
import { DeHubRefreshControl } from '../components/Feed/DeHubRefreshControl';
import { KitButton, PageEmpty, PageTabs } from '../components/page/PageKit';
import { useOpenSignIn } from '../hooks/useOpenSignIn';
import { CharactersTab } from '../components/Creator/CharactersTab';
import { characterCover, characterPrompt, type UserCharacter } from '../services/characters.service';
import SubscriptionCreditsPill from '../components/SubscriptionCreditsPill';
import { listCreatorAssets, type CreatorAsset } from '../services/creator.service';
import { openInApp } from '../libs/links.utils';
import { saveToLibrary, shareAudio } from '../libs/assistantMedia';
import type { CreatorMode } from '../libs/creatorStudio';
import { useUser } from '../context/AuthContext';
import { useAppTheme } from '../context/ThemeContext';
import { themeIconUrl } from '../theme/icons';
import { DIGITAL_PURCHASES_ENABLED } from '../config/storefront';
import { ScreenNames } from '../navigation/ScreenNames';
import type { AppStackParamList, CreatorTab } from '../navigation/types';
import SkeletonBlock from '../components/Feed/SkeletonBlock';
import { useRouteBusy } from '../context/RouteBusyContext';
import { SceneGlass } from '../components/page/tileGlass';

const GAP = 10;
const PAD = 16;
const NO_ASSETS: CreatorAsset[] = [];

/** The Start button's colours per theme, the same ones the web page uses. */
const STAGE_ACCENT: Record<string, { colors: [string, string, ...string[]]; ink: string }> = {
  system: { colors: ['#ffffff', '#e4e4e7', '#a1a1aa', '#f4f4f5'], ink: '#09090b' },
  minimal: { colors: ['#ffffff', '#e4e4e7', '#a1a1aa', '#f4f4f5'], ink: '#09090b' },
  light: { colors: ['#ffffff', '#e4e4e7', '#a1a1aa', '#f4f4f5'], ink: '#09090b' },
  hazy: { colors: ['#e879f9', '#a855f7', '#6366f1'], ink: '#ffffff' },
  cosmic: { colors: ['#93c5fd', '#6366f1', '#a855f7'], ink: '#ffffff' },
  swarms: { colors: ['#fde68a', '#f59e0b', '#d97706'], ink: '#1c1003' },
  lavalamp: { colors: ['#ffb347', '#ff7a1a', '#ff3d5a'], ink: '#2a0604' },
  winter: { colors: ['#f0f9ff', '#bae6fd', '#7dd3fc'], ink: '#082f49' },
  osaka: { colors: ['#ff4fa3', '#ff7a59', '#ffb45c'], ink: '#2a0715' },
  jungle: { colors: ['#d4f58a', '#8fd14f', '#4fae3a'], ink: '#102004' },
  war: { colors: ['#5ff5dc', '#1fb8a2'], ink: '#03120f' },
  island: { colors: ['#a7f3d0', '#2dd4bf', '#0ea5e9'], ink: '#042f2e' },
  hacker: { colors: ['#86efac', '#22c55e'], ink: '#03170a' },
  horror: { colors: ['#fca5a5', '#dc2626', '#7f1d1d'], ink: '#ffffff' },
};

/**
 * Creator, laid out like the web page: Explore (start, mediums, looks), your
 * characters, your generations, campaigns and the other tools, one tab each.
 * Each medium opens the native generation studio.
 */
export default function CreatorScreen() {
  const { t } = useTranslation();
  const nav = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const openSignIn = useOpenSignIn();
  const route = useRoute<RouteProp<AppStackParamList, ScreenNames.Creator>>();
  const [tab, setTab] = useState<CreatorTab>(route.params?.tab ?? 'explore');
  useEffect(() => { if (route.params?.tab) setTab(route.params.tab); }, [route.params?.tab]);
  const list = useRef<FlatList<CreatorAsset>>(null);
  const user = useUser();
  const appTheme = useAppTheme();
  const themeName: string = appTheme.theme ?? (appTheme.isMinimal ? 'minimal' : 'system');
  const glass = appTheme.skin?.material === 'glass';
  const stage = useMemo(() => glass ? {
    colors: ['rgba(225,255,255,0.28)', `rgba(${appTheme.accent.join(',')},0.24)`] as [string, string],
    ink: '#efffff',
  } : STAGE_ACCENT[themeName] ?? STAGE_ACCENT.system, [glass, themeName, appTheme.accent]);
  const accentInk = stage.ink;
  const { width } = useWindowDimensions();
  const half = Math.floor((width - PAD * 2 - GAP) / 2);
  const wallet = user?.walletAddress || user?.address;
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const onPreview = useCallback((id: string, posterUrl: string) => {
    setPreviews((previous) => ({ ...previous, [id]: posterUrl }));
  }, []);
  const query = useInfiniteQuery({
    queryKey: ['creator-library', wallet],
    initialPageParam: 0,
    queryFn: ({ pageParam }) => listCreatorAssets(pageParam),
    getNextPageParam: (page) => page.nextOffset ?? undefined,
    enabled: !!wallet,
  });

  // The spinner answers a pull. A saved library catching up by itself shows nothing.
  const [pulled, setPulled] = useState(false);
  const { refetch } = query;
  const onPull = useCallback(() => { setPulled(true); void refetch().finally(() => setPulled(false)); }, [refetch]);

  const jobs = useMemo(() => query.data?.pages.flatMap(page => page.jobs) ?? [], [query.data]);
  const previewJobs = useMemo(() => jobs.map(item => ({ ...item, posterUrl: item.posterUrl ?? previews[item.id] })), [jobs, previews]);
  const openStudio = useCallback((mode: CreatorMode = 'image', workflow?: 'swap' | 'motion') => nav.navigate(ScreenNames.CreatorStudio, { mode, workflow, marketingHandoff: undefined }), [nav]);

  // Concept C: once the Start button scrolls away, a dark floating island
  // holds a menu of every medium and tool, a prompt line and Create.
  const heroBottom = useRef(260);
  const [parked, setParked] = useState(false);
  const parkedRef = useRef(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const islandFade = useRef(new Animated.Value(0)).current;
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const next = e.nativeEvent.contentOffset.y > heroBottom.current - 24;
    if (tab !== 'explore' || parkedRef.current === next) return;
    parkedRef.current = next;
    setParked(next);
    Animated.timing(islandFade, { toValue: next ? 1 : 0, duration: 180, useNativeDriver: true }).start();
    if (!next) setMenuOpen(false);
  }, [islandFade, tab]);
  const openTab = useCallback((next: CreatorTab) => {
    list.current?.scrollToOffset({ offset: 0, animated: false });
    // The floating Create bar belongs to Explore, where the Start button is.
    parkedRef.current = false;
    islandFade.setValue(0);
    setParked(false);
    setMenuOpen(false);
    setTab(next);
  }, [islandFade]);
  const tabs = useMemo(() => [
    { id: 'explore' as const, label: t('creator.navExplore') },
    { id: 'characters' as const, label: t('creator.toolCharacters') },
    { id: 'library' as const, label: t('creator.yourGenerations') },
    { id: 'campaigns' as const, label: t('creator.navMarketing') },
    { id: 'tools' as const, label: t('creator.moreTools') },
  ], [t]);
  /** Opens a fresh studio draft with the character's picture and looks filled in. */
  const applyCharacter = useCallback((character: UserCharacter) => {
    const cover = characterCover(character);
    const open = (kind: 'image' | 'video') => nav.navigate(ScreenNames.CreatorStudio, {
      mode: kind, editorDraft: undefined, initialPrompt: undefined, workflow: undefined, clip: undefined, effect: undefined,
      marketingHandoff: {
        id: `character-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`, owner: wallet ?? null,
        draft: { kind, prompt: characterPrompt(character), ...(cover ? { references: [{ url: cover, label: character.name }] } : {}) },
      },
    });
    Alert.alert(character.name, undefined, [
      { text: t('creator.navImage'), onPress: () => open('image') },
      { text: t('creator.navVideo'), onPress: () => open('video') },
      { text: t('common.cancel'), style: 'cancel' },
    ], { cancelable: true });
  }, [nav, t, wallet]);
  const menuRows = useMemo(() => [
    { key: 'image', label: t('creator.navImage'), open: () => openStudio('image') },
    { key: 'video', label: t('creator.navVideo'), open: () => openStudio('video') },
    { key: 'audio', label: t('creator.navAudio'), open: () => openStudio('audio') },
    { key: '3d', label: t('creator.door3d'), open: () => openStudio('3d') },
    // Remake runs a web studio with paid renders: not in the App Store build.
    ...(DIGITAL_PURCHASES_ENABLED ? [{ key: 'remake', label: t('creator.toolRemake'), open: () => nav.navigate(ScreenNames.CreatorRemake), divider: true }] : []),
    { key: 'agents', label: t('creator.navAgents'), open: () => nav.navigate(ScreenNames.Root, { screen: ScreenNames.AIChat }), divider: !DIGITAL_PURCHASES_ENABLED },
    { key: 'editor', label: t('creator.editor'), open: () => nav.navigate(ScreenNames.MediaEditor) },
    { key: 'flow', label: t('creator.flow'), open: () => nav.navigate(ScreenNames.CreatorFlow) },
    // Builder is not in the App Store build (config/storefront): no row there.
    ...(DIGITAL_PURCHASES_ENABLED ? [{ key: 'builder', label: t('creator.toolBuilder'), open: () => nav.navigate(ScreenNames.Builder) }] : []),
  ], [t, openStudio, nav]);

  const header = useMemo(() => {
  const mediums = [
    { key: 'image', icon: 'images', label: t('creator.navImage'), open: () => openStudio('image') },
    { key: 'video', icon: 'videos', label: t('creator.navVideo'), open: () => openStudio('video') },
    { key: 'audio', icon: 'audio', label: t('creator.navAudio'), open: () => openStudio('audio') },
    { key: '3d', icon: 'fractions', label: t('creator.door3d'), open: () => openStudio('3d') },
  ];
  const tools = [
    ...(DIGITAL_PURCHASES_ENABLED ? [{ key: 'remake', icon: 'videos', label: t('creator.toolRemake'), open: () => nav.navigate(ScreenNames.CreatorRemake) }] : []),
    { key: 'agents', icon: 'assistant', label: t('creator.navAgents'), open: () => nav.navigate(ScreenNames.Root, { screen: ScreenNames.AIChat }) },
    { key: 'editor', icon: 'tv', label: t('creator.editor'), open: () => nav.navigate(ScreenNames.MediaEditor) },
    { key: 'flow', icon: 'command', label: t('creator.flow'), open: () => nav.navigate(ScreenNames.CreatorFlow) },
    ...(DIGITAL_PURCHASES_ENABLED ? [{ key: 'builder', icon: 'stores', label: t('creator.toolBuilder'), open: () => nav.navigate(ScreenNames.Builder) }] : []),
    { key: 'learn', icon: 'features', label: t('creator.learn.title'), open: () => nav.navigate(ScreenNames.CreatorLearning) },
  ];

  const tile = (item: { key: string; icon: string; label: string; open: () => void }) => {
    const iconUrl = themeIconUrl(themeName, item.icon);
    return (
      <Pressable
        key={item.key}
        accessibilityRole="button"
        accessibilityLabel={item.label}
        onPress={item.open}
        className="border border-white/10 bg-theme-neutrals-800 p-3.5"
        style={[glass && appTheme.skin?.card, { width: half, minHeight: 112, borderRadius: 16, gap: 12, justifyContent: 'space-between' }]}
      >
        <SceneGlass radius={16} />
        {iconUrl ? (
          <SmartImage source={{ uri: iconUrl }} recyclingKey={iconUrl} transition={140} style={{ width: 40, height: 40 }} contentFit="contain" />
        ) : <View style={{ width: 40, height: 40 }} />}
        <Text className="text-[15px] font-bold text-theme-neutrals-100">{item.label}</Text>
      </Pressable>
    );
  };

  const heading = (text: string) => <Text accessibilityRole="header" className="px-4 pb-3 text-[18px] font-bold text-theme-neutrals-100">{text}</Text>;

  if (tab === 'characters') return <CharactersTab onUse={applyCharacter} />;
  if (tab === 'campaigns') return (
    <MarketingWorkspace onPrepare={(draft) => nav.navigate(ScreenNames.CreatorStudio, {
      mode: draft.kind === 'video' ? 'video' : 'image',
      editorDraft: undefined, initialPrompt: undefined, workflow: undefined, clip: undefined, effect: undefined,
      marketingHandoff: { id: `campaign-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`, owner: wallet ?? null, draft },
    })} />
  );
  if (tab === 'tools') return (
    <View className="flex-row flex-wrap px-4 pt-3" style={{ gap: GAP }}>{tools.map(tile)}</View>
  );
  if (tab === 'library') return (
    <View className="pt-3">
      {heading(t('creator.yourGenerations'))}
      
      <KitButton style={{ marginHorizontal: PAD, marginBottom: 12 }} variant="quiet" label={t('creator.gallery.browse')} onPress={() => nav.navigate(ScreenNames.CreatorGallery)} />
      <CreatorLibraryManager wallet={wallet} />
      {query.isLoading && <LibraryCardsLoading width={half} />}
    </View>
  );
  return (
    <View>
      <View className="items-center px-4 pb-6 pt-6" onLayout={(e) => { heroBottom.current = e.nativeEvent.layout.y + e.nativeEvent.layout.height; }}>
        <Text className="text-center text-[32px] font-extrabold leading-[36px] text-theme-neutrals-100">{t('creator.heroTitle')}</Text>
        <Text className="mt-2 text-center text-[14px] text-theme-neutrals-400">{t('creator.heroSubtitle')}</Text>
        <Pressable accessibilityRole="button" onPress={() => openStudio()} className="mt-5 w-full">
          <LinearGradient
            colors={stage.colors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={[glass && appTheme.skin?.card, { borderRadius: 16, flexDirection: 'row', alignItems: 'center', padding: 8, gap: 12 }]}
          >
            <View className="h-12 w-12 items-center justify-center rounded-full" style={{ backgroundColor: 'rgba(0,0,0,0.85)' }}>
              <SmartImage source={require('../assets/web-icons/dehub-coin.png')} style={{ width: 30, height: 30 }} contentFit="contain" />
            </View>
            <Text className="flex-1 text-[17px] font-bold" style={{ color: accentInk }}>{t('creator.startCreating')}</Text>
            <View className="h-11 w-11 items-center justify-center rounded-full" style={{ backgroundColor: 'rgba(0,0,0,0.14)' }}>
              <Ionicons name="arrow-forward" size={20} color={accentInk} />
            </View>
          </LinearGradient>
        </Pressable>
      </View>

      {heading(t('creator.pickMedium'))}
      <View className="flex-row flex-wrap px-4" style={{ gap: GAP }}>{mediums.map(tile)}</View>
      <View className="pt-4">
        <MotionLibraryShowcase variant="grid" limit={8} onPick={(clip, workflow) => nav.navigate(ScreenNames.CreatorStudio, { mode: 'video', workflow, clip: clip.id })} onMaboroshi={clip => nav.navigate(ScreenNames.Maboroshi, { clip: clip.id })} />
      </View>
      <ViralTemplateShowcase onPick={effect => nav.navigate(ScreenNames.CreatorStudio, { mode: 'video', effect: effect.id })} />
    </View>
  );

  }, [t, themeName, half, nav, openStudio, accentInk, stage, query.isLoading, glass, appTheme.skin, wallet, tab, applyCharacter]);
  const renderAsset = useCallback(({ item }: { item: CreatorAsset }) => <CreatorLibraryCard item={item} posterUrl={item.posterUrl ?? previews[item.id]} width={half} />, [half, previews]);

  return (
    <View className="flex-1 bg-theme-neutrals-900">
      <MeshThumbnailQueue jobs={previewJobs} wallet={wallet} onPreview={onPreview} />
      {/* Subscription tokens: the balance AI generation here is paid from. */}
      <ScreenHeader
        title={t('commandCentre.creator')}
        tabs={<PageTabs value={tab} onChange={openTab} tabs={tabs} />}
        rightContent={DIGITAL_PURCHASES_ENABLED && wallet ? <SubscriptionCreditsPill /> : undefined}
      />
      <View style={{ flex: 1 }}>
      <FlatList
        ref={list}
        data={tab === 'library' ? jobs : NO_ASSETS}
        keyboardShouldPersistTaps="handled"
        onScroll={onScroll}
        scrollEventThrottle={32}
        keyExtractor={(item) => item.id}
        numColumns={2}
        ListHeaderComponent={header}
        refreshControl={<DeHubRefreshControl refreshing={pulled} onRefresh={onPull} />}
        onEndReached={() => { if (tab === 'library' && query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage(); }}
        columnWrapperStyle={{ gap: GAP, paddingHorizontal: PAD }}
        contentContainerStyle={{ paddingBottom: 32, gap: GAP }}
        ListEmptyComponent={tab !== 'library' ? null : !wallet ? (
          <PageEmpty icon="creator" title={t('creator.signInToSee')} action={<KitButton label={t('common.signIn')} onPress={() => openSignIn()} />} />
        ) : query.isLoading ? null : query.error ? (
          <LoadErrorState onRetry={query.refetch} />
        ) : <PageEmpty icon="creator" title={t('creator.libraryEmpty')} />}
        renderItem={renderAsset}
        initialNumToRender={6}
        maxToRenderPerBatch={6}
        windowSize={7}
      />
      <Animated.View pointerEvents={parked ? 'box-none' : 'none'} style={[island.wrap, { opacity: islandFade, transform: [{ translateY: islandFade.interpolate({ inputRange: [0, 1], outputRange: [-8, 0] }) }] }]}>
        <View style={island.bar}>
          <Pressable accessibilityRole="button" accessibilityLabel={t('creator.moreTools')} accessibilityState={{ expanded: menuOpen }} onPress={() => setMenuOpen((v) => !v)} style={island.logo}>
            <SmartImage source={require('../assets/web-icons/dehub-mark.png')} style={{ width: 16, height: 20 }} contentFit="contain" tintColor="#ffffff" />
            <Ionicons name={menuOpen ? 'chevron-up' : 'chevron-down'} size={14} color="rgba(255,255,255,0.6)" />
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => openStudio()} style={{ flex: 1, paddingHorizontal: 4 }}>
            <Text numberOfLines={1} style={island.prompt}>{t('creator.studioPrompt')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => openStudio()}>
            <LinearGradient colors={stage.colors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={island.create}>
              <SmartImage source={require('../assets/web-icons/dehub-coin.png')} style={{ width: 22, height: 22 }} contentFit="contain" />
              <Text style={[island.createText, { color: accentInk }]}>{t('creator.studioCreate')}</Text>
            </LinearGradient>
          </Pressable>
        </View>
        {menuOpen && (
          <View style={island.menu}>
            {menuRows.map((row) => (
              <View key={row.key}>
                {row.divider && <View style={island.divider} />}
                <Pressable accessibilityRole="menuitem" onPress={() => { setMenuOpen(false); row.open(); }} style={({ pressed }) => [island.row, pressed && { backgroundColor: 'rgba(255,255,255,0.06)' }]}>
                  <Text style={island.rowText}>{row.label}</Text>
                </Pressable>
              </View>
            ))}
          </View>
        )}
      </Animated.View>
      </View>
    </View>
  );
}

const island = StyleSheet.create({
  wrap: { position: 'absolute', top: 8, left: 8, right: 8 },
  bar: {
    flexDirection: 'row', alignItems: 'center', gap: 8, padding: 6, borderRadius: 20,
    backgroundColor: 'rgba(10,11,12,0.96)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.12)',
    shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 24, shadowOffset: { width: 0, height: 12 }, elevation: 12,
  },
  logo: {
    flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 10, borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.07)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)',
  },
  prompt: { color: 'rgba(255,255,255,0.6)', fontSize: 14 },
  create: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingLeft: 6, paddingRight: 14, borderRadius: 14 },
  createText: { fontSize: 14, fontWeight: '800' },
  menu: {
    marginTop: 8, width: 240, padding: 8, borderRadius: 18, backgroundColor: '#0e0f11',
    borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)', elevation: 14,
    shadowColor: '#000', shadowOpacity: 0.6, shadowRadius: 30, shadowOffset: { width: 0, height: 20 },
  },
  divider: { height: 1, marginVertical: 6, marginHorizontal: 4, backgroundColor: 'rgba(255,255,255,0.08)' },
  row: { paddingHorizontal: 10, paddingVertical: 10, borderRadius: 10 },
  rowText: { color: 'rgba(255,255,255,0.85)', fontSize: 14, fontWeight: '600' },
});

/** The library's own cards with nothing in them yet, standing where the real ones land. */
function LibraryCardsLoading({ width }: { width: number }) {
  const { t } = useTranslation();
  const { skin } = useAppTheme();
  useRouteBusy();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={t('common.loading')}
      style={{ flexDirection: 'row', flexWrap: 'wrap', gap: GAP, paddingHorizontal: PAD, paddingTop: GAP }}>
      {[0, 1, 2, 3, 4, 5].map((card) => (
        <View key={card} className="overflow-hidden rounded-xl border border-white/10 bg-theme-neutrals-800" style={[skin?.material === 'glass' && skin.card, { width, borderRadius: 12 }]}>
          <View style={{ height: width, backgroundColor: 'rgba(255,255,255,0.04)' }} />
          <View style={{ padding: 12, gap: 8, height: 82 }}>
            <SkeletonBlock style={{ width: '88%', height: 11 }} />
            <SkeletonBlock style={{ width: '46%', height: 11 }} />
            <SkeletonBlock style={{ width: '64%', height: 9 }} />
          </View>
        </View>
      ))}
    </View>
  );
}

const CreatorLibraryCard = memo(function CreatorLibraryCard({ item, posterUrl, width }: { item: CreatorAsset; posterUrl?: string; width: number }) {
  const { t } = useTranslation();
  const { skin } = useAppTheme();
  const nav = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  // Tapping a generation offers what web's library card does: edit, download, open.
  const showOptions = useCallback(() => {
    const url = item.url;
    if (!url) return;
    const kind = item.kind;
    if (kind === 'model3d') { void openInApp(url); return; }
    Alert.alert(item.prompt || item.modelName, undefined, [
      { text: t('creator.editor'), onPress: () => nav.navigate(ScreenNames.MediaEditor, { importMedia: { url, kind, name: item.prompt || item.modelName } }) },
      { text: t('postOptions.download'), onPress: () => { void (kind === 'audio' ? shareAudio(url) : saveToLibrary(url, kind)); } },
      { text: t('miniApps.card.open'), onPress: () => { void openInApp(url); } },
    ], { cancelable: true });
  }, [item, nav, t]);
  return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t('creator.openGeneration', { prompt: item.prompt || item.modelName })}
            onPress={showOptions}
            className="overflow-hidden rounded-xl border border-white/10 bg-theme-neutrals-800"
            style={[skin?.material === 'glass' && skin.card, { width: width }]}
          >
            <CreatorMediaPreview kind={item.kind} url={item.url} posterUrl={posterUrl} width={width} height={item.kind === 'audio' ? width * 0.6 : width} />
            <View className="p-3">
              <Text className="text-[13px] text-theme-neutrals-100" numberOfLines={2}>{item.prompt || item.modelName}</Text>
              <Text className="mt-1 text-[12px] text-theme-neutrals-400">{item.kind} · {item.modelName}</Text>
              {item.transcript && <Text selectable className="mt-2 text-[12px] text-theme-neutrals-100" numberOfLines={4}>{item.transcript}</Text>}
            </View>
          </Pressable>

  );
});
