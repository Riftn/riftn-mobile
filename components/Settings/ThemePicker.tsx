/**
 * Theme picker — a row of samples, one per theme, as web's Appearance tab
 * draws it (dehubweb src/components/app/settings/ThemePreviewCard.tsx).
 *
 * Each sample is the theme's real backdrop (a still of the live canvas,
 * assets/theme-previews/) with a miniature feed drawn over it in that theme's
 * own surfaces: nav pill, two post bentos, bottom bar. Colours are per theme,
 * never read from the active theme, so every sample shows its own theme and
 * not the current one. Keep the palette in step with web's THEME_SWATCHES.
 */
import { isBuildingTheme, isSetupTheme } from '../../theme/buildingTheme';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
  type ViewStyle,
} from 'react-native';
import { Image } from 'expo-image';
import { Asset } from 'expo-asset';
import winterPreview from '../../assets/winter/preview.json';
import { winterSwatch } from '../../theme/winterSky';
import { useTranslation } from 'react-i18next';
import { scrollerColor } from '../../theme/scrollerColors';
import { FadeEdgeRow } from '../ui/FadeEdgeRow';
import { useAppTheme } from '../../context/ThemeContext';
import { APP_THEMES, isLightChoice, LIGHT_PAIRS, type AppThemeName } from '../../theme/colors';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { KeepDarkScope } = require('../../libs/jsx/tone') as { KeepDarkScope: React.FC<{ children: React.ReactNode }> };

type Swatch = {
  page: string;
  image?: number;
  bento: string;
  border: string;
  line: string;
  faint: string;
  accent: string;
  square?: boolean;
  /** Minimal: bentos dissolve into the canvas, hairlines separate. */
  flat?: boolean;
  /** Immersive: media runs edge to edge with the post under it, no box. */
  edge?: boolean;
};

const GLASS = {
  bento: 'rgba(9,9,11,0.82)',
  border: 'rgba(255,255,255,0.12)',
  line: 'rgba(255,255,255,0.78)',
  faint: 'rgba(255,255,255,0.28)',
  accent: '#ffffff',
};

const SWATCHES: Record<AppThemeName, Swatch> = {
  system: { page: '#000000', bento: '#18181b', border: 'rgba(255,255,255,0.06)', line: 'rgba(255,255,255,0.8)', faint: 'rgba(255,255,255,0.22)', accent: '#ffffff' },
  'minimal-light': { page: '#ffffff', bento: 'transparent', border: 'rgba(11,11,13,0.09)', line: '#0b0b0d', faint: 'rgba(11,11,13,0.18)', accent: '#0b0b0d', flat: true, square: true },
  'system-light': { page: '#ffffff', bento: 'transparent', border: 'rgba(11,11,13,0.09)', line: '#0b0b0d', faint: 'rgba(11,11,13,0.18)', accent: '#0b0b0d', flat: true },
  colourful: { page: '#05030c', image: require('../../assets/theme-previews/colourful.webp'), bento: 'rgba(23,18,38,0.82)', border: 'rgba(255,79,163,0.4)', line: 'rgba(255,255,255,0.9)', faint: 'rgba(168,116,255,0.35)', accent: '#ff4fa3' },
  immersive: { page: '#000000', bento: 'rgba(16,16,18,0.9)', border: 'rgba(255,255,255,0.12)', line: 'rgba(255,255,255,0.8)', faint: 'rgba(255,255,255,0.22)', accent: '#ffffff', flat: true, edge: true },
  minimal: { page: '#000000', bento: 'transparent', border: 'rgba(255,255,255,0.1)', line: 'rgba(255,255,255,0.8)', faint: 'rgba(255,255,255,0.22)', accent: '#ffffff', square: true, flat: true },
  glass: { page: '#10434b', bento: 'rgba(8,49,56,0.58)', border: 'rgba(225,255,255,0.55)', line: '#f2ffff', faint: 'rgba(210,255,255,0.3)', accent: '#d7ffff' },
  cosmic: { page: '#040407', image: require('../../assets/theme-previews/cosmic.webp'), ...GLASS },
  hazy: { page: '#0a0714', image: require('../../assets/theme-previews/hazy.webp'), ...GLASS },
  swarms: { page: '#03080d', image: require('../../assets/theme-previews/swarms.webp'), ...GLASS },
  lavalamp: { page: '#120704', image: require('../../assets/theme-previews/lavalamp.webp'), ...GLASS },
  winter: winterSwatch,
  war: { page: '#060a09', image: require('../../assets/theme-previews/war.webp'), bento: 'rgba(14,20,18,0.82)', border: 'rgba(79,227,224,0.4)', line: 'rgba(214,208,190,0.9)', faint: 'rgba(79,227,224,0.3)', accent: '#4fe3e0', square: true },
  scroller: { edge: true, page: '#000000', bento: '#1c1c1e', border: '#333333', line: '#ffffff', faint: '#888888', accent: '#c1ff39' },
  'immersive-light': { page: '#ffffff', bento: '#f4f4f6', border: '#e2e2e6', line: '#171717', faint: '#717171', accent: '#171717', flat: true, edge: true },
  'scroller-light': { edge: true, page: '#ffffff', bento: '#f1f1f3', border: '#e2e2e6', line: '#0b0b0d', faint: '#a1a1aa', accent: '#c1ff39' },
  osaka: { page: '#0a0812', image: require('../../assets/theme-previews/osaka.webp'), bento: 'rgba(17,14,28,0.8)', border: 'rgba(255,111,181,0.28)', line: 'rgba(236,233,245,0.9)', faint: 'rgba(176,170,196,0.35)', accent: '#ff6fb5' },
  island: { page: '#1a2a4a', image: require('../../assets/theme-previews/island.webp'), bento: 'rgba(220,245,255,0.16)', border: 'rgba(255,255,255,0.4)', line: 'rgba(255,255,255,0.9)', faint: 'rgba(255,255,255,0.4)', accent: '#ff7a8a' },
  hacker: { page: '#000000', image: require('../../assets/theme-previews/hacker.webp'), bento: 'rgba(0,8,3,0.88)', border: 'rgba(57,255,136,0.45)', line: 'rgba(57,255,136,0.95)', faint: 'rgba(57,255,136,0.28)', accent: '#39ff88', square: true },
  horror: { page: '#070506', image: require('../../assets/theme-previews/horror-dungeon.webp'), bento: 'rgba(12,9,10,0.86)', border: 'rgba(214,40,52,0.3)', line: 'rgba(234,234,234,0.9)', faint: 'rgba(255,255,255,0.22)', accent: '#ff2b2b' },
  jungle: { page: '#16110c', image: require('../../assets/theme-previews/jungle.webp'), bento: 'rgba(38,28,19,0.86)', border: 'rgba(226,176,96,0.28)', line: 'rgba(246,240,227,0.9)', faint: 'rgba(198,182,158,0.35)', accent: '#e2b060' },
};

/** The selection ring in the active theme's own language, as web's picker rules draw it. */
export const RING: Partial<Record<AppThemeName, string>> = {
  war: '#4fe3e0',
  scroller: '#C1FF39',
  osaka: 'rgba(255,111,181,0.8)',
  jungle: 'rgba(140,190,90,0.8)',
  hacker: '#39ff88',
};

const CARD_W = 112;
const CARD_H = 164;
/** The Legacy looks under the three families: the same sample, a step smaller. */
const LOOK_W = 88;
const LOOK_H = 128;
const GAP = 12;
/** SettingsScrollView's bento padding; the row bleeds through it to the bento edge. */
const BENTO_PAD = 16;
/** How much of a card dissolves at a side that has more. */
const CARD_FADE = 40;

const MockPost: React.FC<{ s: Swatch; media?: boolean }> = ({ s, media }) => {
  if (s.edge) {
    // The sample's 7pt padding is cancelled so the media meets both edges.
    return (
      <View style={{ marginHorizontal: -7 }}>
        {media ? <View style={{ height: 44, backgroundColor: s.faint }} /> : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 7, paddingTop: 5 }}>
          <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: s.faint, marginRight: 5 }} />
          <View style={{ flex: 1 }}>
            <View style={{ height: 3, width: '60%', borderRadius: 2, backgroundColor: s.line }} />
            <View style={{ height: 3, width: '38%', marginTop: 3, borderRadius: 2, backgroundColor: s.faint }} />
          </View>
        </View>
      </View>
    );
  }
  const r = s.square ? 0 : 6;
  const frame: ViewStyle = s.flat
    ? { borderBottomWidth: 1, borderColor: s.border, paddingVertical: 6, paddingHorizontal: 2 }
    : { backgroundColor: s.bento, borderWidth: 1, borderColor: s.border, borderRadius: r, padding: 6 };
  return (
    <View style={frame}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ width: 10, height: 10, borderRadius: s.square ? 0 : 5, backgroundColor: s.faint, marginRight: 5 }} />
        <View style={{ flex: 1 }}>
          <View style={{ height: 3, width: '60%', borderRadius: 2, backgroundColor: s.line }} />
          <View style={{ height: 3, width: '38%', marginTop: 3, borderRadius: 2, backgroundColor: s.faint }} />
        </View>
      </View>
      {media ? (
        <View style={{ height: 30, marginTop: 6, borderRadius: s.square ? 0 : 4, backgroundColor: s.faint }} />
      ) : null}
    </View>
  );
};

export const ThemeSample: React.FC<{
  value: AppThemeName;
  label: string;
  active: boolean;
  ring: string;
  onPress: () => void;
  /** Defaults to the Settings row's size; other surfaces may override them. */
  width?: number;
  height?: number;
}> = ({ value, label, active, ring, onPress, width = CARD_W, height = CARD_H }) => {
  const { t } = useTranslation();
  const { themeHues } = useAppTheme();
  const immersive = value === 'immersive' || value === 'immersive-light';
  const previewLabel = t('welcome.preview', { defaultValue: 'Preview' });
  const base = SWATCHES[value];
  const s = value === 'scroller' || value === 'scroller-light' ? { ...base, accent: scrollerColor(themeHues.scroller).hex } : base;
  const [previewUri, setPreviewUri] = useState<string>();
  useEffect(() => {
    if (Platform.OS !== 'android' || !s.image) return;
    let cancelled = false;
    // Resolve the update's hashed asset file rather than an older APK drawable.
    // Theme previews can change in an OTA while the installed binary stays put.
    const asset = Asset.fromModule(s.image);
    void asset.downloadAsync().then(() => {
      if (!cancelled) setPreviewUri(asset.localUri ?? asset.uri);
    }).catch(() => {
      // Keep the bundled preview available if the update asset cannot load.
    });
    return () => { cancelled = true; };
  }, [s.image]);
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={isBuildingTheme(value) ? `${label}: ${previewLabel}` : label}
      style={{ alignItems: 'center', width }}
    >
      {/* The ring sits outside the sample with a gap, as web's ring-offset
          does, so the backdrop fills the sample edge to edge instead of
          stopping short of a transparent border. */}
      <View
        style={{
          width,
          height,
          padding: 2,
          borderRadius: s.square ? 0 : 14,
          borderWidth: 2,
          borderColor: active ? ring : 'transparent',
        }}
      >
      {/* Each sample shows its own theme's colours, so System Light's colour
          flip (libs/jsx/tone.js) stays out of it. */}
      <KeepDarkScope>
      <View
        style={{
          flex: 1,
          borderRadius: s.square ? 0 : 10,
          overflow: 'hidden',
          backgroundColor: s.page,
        }}
      >
        {s.image || value === 'winter' ? (
          <Image
            source={value === 'winter' ? winterPreview : previewUri ? { uri: previewUri } : s.image}
            contentFit="cover"
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
          />
        ) : null}
        <View style={{ flex: 1, padding: 7, gap: 6 }} pointerEvents="none">
          <View
            style={{
              height: 12,
              ...(immersive ? { marginHorizontal: -7 } : {}),
              borderRadius: immersive ? 0 : s.square ? 0 : 6,
              backgroundColor: s.flat && !immersive ? 'transparent' : s.bento,
              borderWidth: 1,
              borderColor: s.border,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-around',
              paddingHorizontal: 6,
            }}
          >
            {[0, 1, 2, 3].map((i) => (
              <View
                key={i}
                style={{ width: 4, height: 4, borderRadius: s.square ? 0 : 2, backgroundColor: i === 0 ? s.accent : s.faint }}
              />
            ))}
          </View>
          {immersive && (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 6 }}>
              {[0, 1, 2, 3].map(i => (
                <View key={i} style={{ flex: 1, height: i ? 2 : 6, borderRadius: 3, backgroundColor: i ? s.faint : s.line }} />
              ))}
            </View>
          )}
          <MockPost s={s} media />
          {height > 140 && <MockPost s={s} />}
          <View style={{ flex: 1 }} />
          <View
            style={{
              height: 14,
              marginHorizontal: immersive ? -7 : 10,
              borderRadius: s.square || immersive ? 0 : 7,
              backgroundColor: s.flat ? 'transparent' : s.bento,
              borderWidth: 1,
              borderColor: s.border,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <View style={{ width: 10, height: 6, borderRadius: s.square ? 0 : 2, backgroundColor: s.accent }} />
          </View>
        </View>
        {isBuildingTheme(value) && (
          <Text style={{ position: 'absolute', top: 4, right: 4, color: '#fff', backgroundColor: '#18181b', borderRadius: 9, overflow: 'hidden', paddingHorizontal: 7, paddingVertical: 2, fontSize: 10, fontWeight: '600' }}>{previewLabel}</Text>
        )}
      </View>
      </KeepDarkScope>
      </View>
      <Text
        numberOfLines={1}
        className={`mt-2 text-sm ${active ? 'text-white font-medium' : 'text-theme-neutrals-400'}`}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
};

const setupThemes = APP_THEMES.filter(isSetupTheme);
const families: AppThemeName[] = ['scroller', 'system', 'immersive'];
const legacyStyles: AppThemeName[] = [
  'system', 'minimal', 'war', 'osaka', 'island', 'jungle', 'glass', 'winter',
  'cosmic', 'hazy', 'swarms', 'lavalamp', 'hacker', 'horror', 'colourful',
];

export function baseChoice(choice: AppThemeName): AppThemeName {
  return APP_THEMES.find(value => LIGHT_PAIRS[value] === choice) ?? choice;
}

export function withTone(value: AppThemeName, light: boolean): AppThemeName {
  return light ? LIGHT_PAIRS[value] ?? value : value;
}

function Choice({ label, active, onPress }: { label: string; active: boolean; onPress: () => void }) {
  return (
    <TouchableOpacity accessibilityRole="button" accessibilityState={{ selected: active }}
      onPress={onPress} style={{
        paddingHorizontal: 14, minHeight: 40, justifyContent: 'center', borderRadius: 10,
        backgroundColor: active ? '#FFFFFF' : 'rgba(255,255,255,0.07)',
      }}>
      <Text style={{ color: active ? '#101014' : '#A1A1AA', fontWeight: '600', fontSize: 13 }}>{label}</Text>
    </TouchableOpacity>
  );
}

export function ThemeMode() {
  const { themeChoice, setTheme } = useAppTheme();
  const { t } = useTranslation();
  const base = baseChoice(themeChoice);
  const light = LIGHT_PAIRS[base];
  if (!light) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginVertical: 8 }}>
      <Choice label={t('common.darkMode', 'Dark mode')} active={themeChoice === base} onPress={() => setTheme(base)} />
      <Choice label={t('common.lightMode', 'Light mode')} active={themeChoice === light} onPress={() => setTheme(light)} />
    </View>
  );
}

const ThemePicker: React.FC<{ appearance?: boolean }> = ({ appearance = false }) => {
  const choices: readonly AppThemeName[] = appearance ? APP_THEMES : setupThemes;
  const { t } = useTranslation();
  const { theme, themeChoice, setTheme, colors } = useAppTheme();
  const { width: screen } = useWindowDimensions();
  // Setup pads 20 a side; the three families share what is left, so none hides past the edge.
  const card = appearance ? CARD_W : Math.min(CARD_W, Math.floor((screen - 40 - GAP * 2) / 3));
  const ring = theme === 'scroller' ? colors.accent : RING[theme] ?? '#ffffff';
  const base = baseChoice(themeChoice);
  const family = base === 'immersive' || base === 'scroller' ? base : 'system';
  const [lastStyle, remember] = useState<AppThemeName>('system');
  const [width, setWidth] = useState(0);
  const [position, setPosition] = useState<{ value: AppThemeName; x: number; size: number }>();
  const familyRow = useRef<ScrollView>(null);
  const styles = useRef<ScrollView>(null);
  useEffect(() => {
    if (family === 'scroller') familyRow.current?.scrollTo({ x: 0, animated: false });
  }, [family]);
  const light = isLightChoice(themeChoice);
  useEffect(() => {
    if (family === 'system' && choices.includes(base)) remember(base);
  }, [base, choices, family]);
  const looks = legacyStyles.filter(value => choices.includes(value));
  const pickedAt = Math.max(0, looks.indexOf(base));
  // Drawn on the picked look from the first frame: scrolling there afterwards showed the start of the row first.
  const start = useMemo(() => {
    const room = screen - (appearance ? BENTO_PAD * 2 + 16 : 40), step = LOOK_W + 8;
    const end = Math.max(0, looks.length * step - 8 - room);
    return { x: Math.min(end, Math.max(0, pickedAt * step - (room - LOOK_W) / 2)), y: 0 };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [family]);
  const placed = useRef(false);
  useEffect(() => {
    if (width && position?.value === base) {
      styles.current?.scrollTo({ x: Math.max(0, position.x - (width - position.size) / 2), animated: placed.current });
      placed.current = true;
    }
  }, [base, width, position]);

  return (
    <View>
      <FadeEdgeRow scrollRef={familyRow} fadeWidth={CARD_FADE}
        style={{ marginHorizontal: -BENTO_PAD }}
        contentContainerStyle={{ gap: GAP, paddingHorizontal: BENTO_PAD, paddingBottom: 8 }}>
        {families.filter(key => choices.includes(key)).map(key => {
          const style = key === 'system' && choices.includes(lastStyle) ? lastStyle : key;
          const value = family === key && choices.includes(themeChoice) ? themeChoice : withTone(style, light);
          return (
            <ThemeSample key={value} value={value}
              label={key === 'system' ? 'Legacy' : t(`settings.${key}`)}
              width={card} active={family === key} ring={ring} onPress={() => setTheme(value)} />
          );
        })}
      </FadeEdgeRow>
      {family === 'system' && (
        <FadeEdgeRow scrollRef={styles} contentOffset={start} fadeWidth={CARD_FADE} onRowWidth={setWidth}
          contentContainerStyle={{ gap: 8, paddingVertical: 6 }}>
          {looks.map(value => (
            <View key={value} onLayout={e => {
              if (value !== base) return;
              const { x, width: size } = e.nativeEvent.layout;
              setPosition({ value, x, size });
            }}>
              <ThemeSample value={withTone(value, light)} width={LOOK_W} height={LOOK_H} ring={ring}
                label={value === 'system' ? t('settings.shareIconClassic', 'Classic') : t(`settings.${value}`)}
                active={value === base} onPress={() => setTheme(withTone(value, light))} />
            </View>
          ))}
        </FadeEdgeRow>
      )}
      <ThemeMode />
    </View>
  );
};

export default React.memo(ThemePicker);
