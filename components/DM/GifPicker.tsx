import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import { useSearchFieldMaterial } from '../../hooks/useSearchFieldMaterial';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Platform, KeyboardAvoidingView, ScrollView, Text, TextInput, TouchableOpacity, useWindowDimensions, View } from 'react-native';
import Animated from 'react-native-reanimated';
import SkeletonBlock from '../Feed/SkeletonBlock';
import SmartImage from '../common/SmartImage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useTranslation } from 'react-i18next';
import { PackGrid, PackStrip, StickerPanel, useGifPacks } from '../packs/PackPickerParts';
import SavedGifsPanel from './SavedGifsPanel';
import { usePackWallet } from '../packs/PackGate';
import { useKidsModeLock } from '../../hooks/useKidsModeLock';
import { DrawerSurface } from "../ui/SheetGlass";
import SheetBackdrop, { useSheetBackdrop } from "../ui/SheetBackdrop";
import SheetModal from '../ui/SheetModal';
import KeyboardSpace, { useKeyedHeight } from '../ui/KeyboardSpace';

export type GifPickerProps = {
  visible: boolean;
  onClose: () => void;
  /** A GIPHY GIF, a GIF from a pack, or a sticker — all post the same way. */
  onPick: (url: string) => void;
};

// Google retired the Tenor API in 2026 — every call now answers
// 403 "Tenor API is discontinued". GIPHY is what the web picker
// (dehubweb EmojiGifPicker) has used all along, with this same public beta
// key, so both apps now post URLs from one CDN and render each other's GIFs.
const GIPHY_API_KEY = 'GlVGYHkr3WSBnllca54iNt0yFbjz7L65';
const GIPHY_BASE = 'https://api.giphy.com/v1/gifs';
const PAGE_SIZE = 30;

type GiphyGif = {
  id: string;
  title?: string;
  images?: {
    fixed_width?: { url?: string; width?: string; height?: string };
    fixed_width_small?: { url?: string };
    original?: { url?: string };
  };
};

/** The URL a picked GIF is posted with — `fixed_width` matches web. */
const getGifUrl = (item: GiphyGif): string | null =>
  item.images?.fixed_width?.url || item.images?.original?.url || null;

/** A lighter rendition for the grid tile; falls back to the posted URL. */
const getThumbUrl = (item: GiphyGif): string | null =>
  item.images?.fixed_width_small?.url || getGifUrl(item);

const useDebouncedCallback = (fn: (q: string) => void, delay = 400) => {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  return useCallback((q: string) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => fn(q), delay);
  }, [fn, delay]);
};

const GifPicker: React.FC<GifPickerProps> = ({ visible, onClose, onPick }) => {
  const searchMaterial = useSearchFieldMaterial();
  const insets = useSafeAreaInsets();
  // Android blurs the page behind live and re-samples it on every window
  // draw, so a sheet that scrolls (or plays GIFs) paid for it each frame.
  // A plain scrim there, as the comments sheet and page drawers already use.
  const backdrop = useSheetBackdrop(visible && Platform.OS !== "android");
  const { t } = useTranslation();
  const [query, setQuery] = useSurfaceDraft("components/DM/GifPicker.tsx:query", '');
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<GiphyGif[]>([]);
  const [error, setError] = useState<string | null>(null);
  // A slow trending response must not overwrite the search that replaced it.
  const requestSeq = useRef(0);
  const [tab, setTab] = useState<'gif' | 'sticker'>('gif');
  const gifPacks = useGifPacks();
  const wallet = usePackWallet();
  const [savedOpen, setSavedOpen] = useState(false);
  // Kids Mode: creator packs are unreviewed uploads, the same reason custom
  // emoji are hidden there — GIPHY only, no Stickers tab, no GIF packs.
  const kids = useKidsModeLock();
  const resetGifPack = gifPacks.setActive;

  const fetchGifs = useCallback(async (q?: string) => {
    const seq = ++requestSeq.current;
    setLoading(true);
    setError(null);
    try {
      const trimmed = q?.trim() ?? '';
      const url = trimmed.length > 0
        ? `${GIPHY_BASE}/search?api_key=${GIPHY_API_KEY}&q=${encodeURIComponent(trimmed)}&limit=${PAGE_SIZE}&rating=pg-13`
        : `${GIPHY_BASE}/trending?api_key=${GIPHY_API_KEY}&limit=${PAGE_SIZE}&rating=pg-13`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`GIPHY ${res.status}`);
      const json = await res.json();
      if (seq !== requestSeq.current) return;
      const results: GiphyGif[] = Array.isArray(json?.data) ? json.data : [];
      setItems(results.filter((g) => !!getGifUrl(g)));
    } catch (e: any) {
      if (seq !== requestSeq.current) return;
      setError(t('dm.gifsLoadFailed'));
    } finally {
      if (seq === requestSeq.current) setLoading(false);
    }
  }, [t]);

  const debouncedSearch = useDebouncedCallback((q) => fetchGifs(q), 450);

  useEffect(() => {
    if (visible) {
      fetchGifs('');
    } else {
      requestSeq.current++;
      setQuery.initialize('');
      setItems([]);
      setError(null);
      setLoading(false);
      setTab('gif');
      setSavedOpen(false);
      resetGifPack(null);
    }
  }, [visible, fetchGifs, resetGifPack, setQuery]);

  const onChangeText = useCallback((text: string) => {
    setQuery(text);
    debouncedSearch(text);
  }, [debouncedSearch, setQuery]);

  const renderItem = useCallback(({ item }: { item: GiphyGif }) => {
    const url = getGifUrl(item);
    const thumb = getThumbUrl(item);
    if (!url || !thumb) return null;
    const onPress = () => onPick(url);
    return (
      <TouchableOpacity
        onPress={onPress}
        activeOpacity={0.8}
        className="w-1/3 p-1"
        accessibilityRole="button"
        accessibilityLabel={item.title || undefined}
      >
        {/* The same wash the empty grid had, so a tile only changes once: into its picture. */}
        <SkeletonBlock className="w-full aspect-square rounded-lg overflow-hidden items-center justify-center">
          <SmartImage
            source={{ uri: thumb }}
            recyclingKey={thumb}
            style={{ width: '100%', height: '100%' }}
            contentFit="cover"
          />
        </SkeletonBlock>
      </TouchableOpacity>
    );
  }, [onPick]);

  const keyed = useKeyedHeight(useWindowDimensions().height * 0.7);
  const onPressClose = useCallback(() => onClose(), [onClose]);

  return (
    <SheetModal visible={visible} onRequestClose={onClose} backdrop={<SheetBackdrop backdrop={backdrop} />}>
      {/* Edge-to-edge Android doesn't resize for the keyboard — lift the sheet. */}
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} className="flex-1 justify-end">
        <TouchableOpacity activeOpacity={1} onPress={onClose} className="flex-1" />
        <Animated.View
          className="overflow-hidden rounded-t-[20px] border-t border-white/10 p-3"
          style={[{ paddingBottom: insets.bottom + 12 }, keyed]}
        >
          <DrawerSurface blur={Platform.OS !== "android"} backdropBlurred={backdrop.blurred} />
          <View className="flex-row items-center mb-2">
            <View className="flex-1 flex-row rounded-lg bg-theme-neutrals-800 p-0.5">
              {(kids ? (['gif'] as const) : (['gif', 'sticker'] as const)).map((k) => (
                <TouchableOpacity
                  key={k}
                  onPress={() => setTab(k)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: tab === k }}
                  className={`flex-1 h-9 rounded-md items-center justify-center ${tab === k ? 'bg-white/15' : ''}`}
                >
                  <Text className={`text-[13px] ${tab === k ? 'text-white font-medium' : 'text-theme-neutrals-400 font-medium'}`}>
                    {t(k === 'gif' ? 'creatorPacks.tab.gif' : 'creatorPacks.tabStickers')}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <TouchableOpacity
              onPress={onPressClose}
              accessibilityRole="button"
              accessibilityLabel={t('common.close')}
              className="ml-2 w-10 h-10 rounded-xl bg-theme-neutrals-800 items-center justify-center active:opacity-80"
            >
              <Ionicons name="close" size={18} color="#E5E7EB" />
            </TouchableOpacity>
          </View>
          {tab === 'sticker' && !kids ? (
            <StickerPanel onSelect={onPick} beforeLeave={onClose} />
          ) : (
            <>
              {!kids && (
                <PackStrip
                  kind="gif"
                  packs={gifPacks.packs}
                  active={gifPacks.active}
                  onChange={(id) => { setSavedOpen(false); gifPacks.setActive(id); }}
                  saved={wallet ? { active: savedOpen, onPress: () => { gifPacks.setActive(null); setSavedOpen(true); } } : undefined}
                  leading="GIPHY"
                  beforeLeave={onClose}
                />
              )}
              {!kids && savedOpen && wallet ? (
                <SavedGifsPanel wallet={wallet} onSelect={onPick} />
              ) : !kids && gifPacks.items ? (
                <ScrollView className="flex-1" showsVerticalScrollIndicator={false}>
                  <PackGrid kind="gif" items={gifPacks.items} onSelect={onPick} />
                </ScrollView>
              ) : (
                <>
                  <TextInput
                    placeholder={t('dm.searchGifs')}
                    placeholderTextColor="#9CA3AF"
                    value={query}
                    onChangeText={onChangeText}
                    style={searchMaterial.surface}
                    onFocus={searchMaterial.onFocus}
                    onBlur={searchMaterial.onBlur}
                    autoCorrect={false}
                    className="h-11 px-3 mb-2 rounded-lg border border-theme-neutrals-700 bg-theme-neutrals-800 text-theme-neutrals-100"
                  />
                  {loading ? (
                    <View style={{ flexDirection: "row", flexWrap: "wrap" }}>
                      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
                        <View key={i} className="w-1/3 p-1"><SkeletonBlock className="w-full aspect-square rounded-lg" /></View>
                      ))}
                    </View>
                  ) : error ? (
                    <Text className="text-white/80 px-2 py-4">{error}</Text>
                  ) : (
                    <FlatList
                      data={items}
                      keyExtractor={(it) => it.id}
                      numColumns={3}
                      renderItem={renderItem}
                      keyboardShouldPersistTaps="handled"
                      showsVerticalScrollIndicator={false}
                    />
                  )}
                  {/* GIPHY's attribution mark — a brand string, kept in English on web too. */}
                  <Text className="text-[11px] text-theme-neutrals-500 text-center pt-2">{t("dm.poweredBy", { name: "GIPHY" })}</Text>
                </>
              )}
            </>
          )}
          <KeyboardSpace />
        </Animated.View>
      </KeyboardAvoidingView>
    </SheetModal>
  );
};

export default GifPicker;
