import { Platform, type ViewStyle } from 'react-native';
import type { AppThemeName } from './colors';

/**
 * How web's canvas themes dress the app's chrome. `system` and `minimal` have
 * no skin — they keep their own code paths — so every consumer reads
 * `getThemeSkin(theme)` and falls through to its existing styles on null.
 *
 * Values are the computed styles of the same surfaces on dehub.io at phone
 * width: the feed bento (`[data-feed-item]`), the feed nav pill, the bottom
 * nav pill and its centre button. React Native has no inset box-shadow, so
 * web's lit top edge and inner outline become a top border colour and a
 * border.
 */
export interface ThemeSkin {
  material?: 'glass' | 'solid';
  /** How much of the theme colour tintSkin mixes in, and the card veil's opacity.
   *  Horror keeps its cards black iron with only a breath of crimson. */
  tint?: { pill: number; card: number; cardAlpha: number; pillAlpha?: number };
  /** Frost over the feed tab pill. Defaults to the strip colour, thin. */
  pillTint?: string;
  /** Opaque backing beneath floating controls that cross scrolling text. */
  navigationBase?: string;
  /** Web runs a live canvas behind this theme; every screen shows it. */
  backdrop: true;
  /** Page colour. Page fills become a see-through veil of it (libs/jsx/shape.js). */
  page: string;
  /** Every corner square, as War draws it. */
  square: boolean;
  /** Feed post bento. */
  card: ViewStyle;
  /** Feed tab strip, and the tile that slides under the active tab. */
  strip: ViewStyle;
  stripActive: ViewStyle;
  tabIcon: string;
  tabIconActive: string;
  /** Bottom nav pill: its fill, its outline, and the centre (+) button. */
  barFill: ViewStyle;
  barBorder: ViewStyle;
  centre: ViewStyle;
  centreIcon: string;
  barIcon: string;
  barIconActive: string;
  /** Wood grain over surfaces (Jungle). */
  grain: boolean;
  /** Glow on the active tab and the centre button (War, Osaka), or null. */
  glow: string | null;
  /** HUD corner brackets on the tab strip and bottom nav (War), or null. */
  brackets: string | null;
  /** Post titles, captions and counts set in monospace, as War sets them. */
  mono: boolean;
}

/** War's readout type (web: ui-monospace, 0.1em tracking). */
export const MONO_TEXT = { fontFamily: 'monospace', letterSpacing: 1.2 } as const;

export const GLASS_PLAYBACK_CONTROL: ViewStyle = {
  backgroundColor: 'rgba(210,255,255,0.12)',
  borderWidth: 1,
  borderColor: 'rgba(225,255,255,0.45)',
  borderTopColor: 'rgba(255,255,255,0.85)',
  borderBottomColor: 'rgba(180,255,255,0.35)',
  borderRadius: 10,
};

/** Cosmic, Hazy Nights, Swarms, Lava Lamp and Winter share one smoked glass. */
const glass: Omit<ThemeSkin, 'page'> = {
  backdrop: true,
  square: false,
  card: {
    backgroundColor: 'rgba(9,9,11,0.82)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.10)',
    borderTopColor: 'rgba(255,255,255,0.18)',
    borderRadius: 16,
  },
  strip: {
    backgroundColor: 'rgba(9,9,11,0.97)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12,
  },
  stripActive: {
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    borderRadius: 12,
  },
  tabIcon: '#A1A1AA',
  tabIconActive: '#FFFFFF',
  barFill: { backgroundColor: 'rgb(9,9,11)' },
  barBorder: { borderWidth: 1, borderColor: 'rgba(255,255,255,0.10)', borderRadius: 16 },
  centre: {
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    borderRadius: 12,
  },
  centreIcon: '#FFFFFF',
  barIcon: 'rgba(255,255,255,0.72)',
  barIconActive: '#FFFFFF',
  grain: false,
  glow: null,
  brackets: null,
  mono: false,
};

const HUD = 'rgb(79,227,224)';
const RAIN = 'rgb(57,255,136)';
const SAKURA = 'rgb(255,111,181)';

const SKINS: Partial<Record<AppThemeName, ThemeSkin>> = {
  // Glass keeps its lit rim but takes System's corners: cards 16, bars 12,
  // buttons 10, matching web's --glass-r-* tokens.
  glass: {
    ...glass,
    material: 'glass',
    page: '#082a30',
    card: { ...glass.card, borderRadius: 16, borderColor: 'rgba(225,255,255,0.22)', borderTopColor: 'rgba(255,255,255,0.48)', borderBottomColor: 'rgba(225,255,255,0.12)' },
    strip: { ...glass.strip, borderRadius: 12, borderColor: 'rgba(225,255,255,0.22)', borderTopColor: 'rgba(255,255,255,0.48)' },
    stripActive: { ...glass.stripActive, borderRadius: 12, borderColor: 'rgba(225,255,255,0.5)', backgroundColor: 'rgba(210,255,255,0.18)' },
    barBorder: { ...glass.barBorder, borderRadius: 16, borderColor: 'rgba(225,255,255,0.22)', borderTopColor: 'rgba(255,255,255,0.48)' },
    centre: { ...glass.centre, borderRadius: 12, borderColor: 'rgba(225,255,255,0.5)' },
    tabIcon: '#B8D5D8',
    barIcon: '#B8D5D8',
  },
  scroller: {
    ...glass,
    material: 'solid',
    page: '#000000',
    card: { backgroundColor: '#161618', borderRadius: 10, borderWidth: 0, borderColor: '#29292D' },
    strip: { backgroundColor: '#242427', borderRadius: 8, borderWidth: 0, borderColor: '#343438' },
    stripActive: { backgroundColor: '#242427', borderRadius: 8, borderWidth: 1, borderColor: '#C1FF39' },
    tabIcon: '#FFFFFF', tabIconActive: '#C1FF39',
    barFill: { backgroundColor: '#000000' },
    barBorder: { borderRadius: 0 },
    barIcon: '#FFFFFF', barIconActive: '#FFFFFF',
    centre: { backgroundColor: '#C1FF39', borderRadius: 12, borderColor: '#29292D' },
    centreIcon: '#000000', glow: null,
  },
  cosmic: { ...glass, page: '#040407' },
  hazy: { ...glass, page: '#0A0714' },
  swarms: { ...glass, page: '#03080D' },
  lavalamp: { ...glass, page: '#120704' },
  winter: {
    ...glass,
    page: '#071423',
    navigationBase: '#16344D',
    // The header, posts, settings and inbox all use the same Winter frost.
    tint: { pill: .15, card: .28, cardAlpha: .45, pillAlpha: .45 },
    card: {
      ...glass.card, backgroundColor: 'rgba(9,26,44,0.45)',
      borderColor: 'rgba(185,227,255,0.19)', borderTopColor: 'rgba(222,246,255,0.36)',
    },
    strip: { ...glass.strip, borderColor: 'rgba(185,227,255,0.22)' },
    stripActive: { ...glass.stripActive, backgroundColor: 'rgba(155,211,251,0.18)' },
    barBorder: { ...glass.barBorder, borderColor: 'rgba(185,227,255,0.25)' },
    tabIcon: '#B0C5D7', tabIconActive: '#EFF9FF', barIcon: '#B0C5D7', barIconActive: '#EFF9FF',
  },
  island: { ...glass, page: '#1A2A4A' },
  horror: {
    ...glass,
    page: '#070506',
    tint: { pill: 0.08, card: 0.07, cardAlpha: 0.86 },
    card: { ...glass.card, backgroundColor: 'rgba(12,9,10,0.86)', borderColor: 'rgba(214,40,52,0.30)', borderTopColor: 'rgba(255,140,120,0.22)' },
    barBorder: { ...glass.barBorder, borderColor: 'rgba(214,40,52,0.30)' },
  },

  // Terminal: black panels ringed in rain green, square corners, monospace.
  hacker: {
    backdrop: true,
    page: '#000000',
    square: true,
    card: {
      backgroundColor: 'rgba(0,8,3,0.86)',
      borderWidth: 1,
      borderColor: 'rgba(57,255,136,0.30)',
      borderTopColor: 'rgba(57,255,136,0.45)',
      borderRadius: 0,
    },
    strip: {
      backgroundColor: 'rgba(0,8,3,0.97)',
      borderWidth: 1,
      borderColor: 'rgba(57,255,136,0.30)',
      borderRadius: 0,
    },
    stripActive: {
      backgroundColor: 'rgba(57,255,136,0.12)',
      borderWidth: 1,
      borderColor: 'rgba(57,255,136,0.6)',
      borderRadius: 0,
    },
    tabIcon: 'rgb(120,200,150)',
    tabIconActive: RAIN,
    barFill: { backgroundColor: 'rgb(0,8,3)' },
    barBorder: { borderWidth: 1, borderColor: 'rgba(57,255,136,0.4)', borderRadius: 0 },
    centre: {
      backgroundColor: 'rgba(57,255,136,0.14)',
      borderWidth: 1,
      borderColor: 'rgba(57,255,136,0.8)',
      borderRadius: 0,
    },
    centreIcon: RAIN,
    barIcon: 'rgba(180,255,210,0.75)',
    barIconActive: RAIN,
    grain: false,
    glow: RAIN,
    brackets: null,
    mono: true,
  },

  // Tactical HUD: one cyan accent, sand readouts, square everything.
  war: {
    backdrop: true,
    page: '#060A09',
    square: true,
    card: {
      backgroundColor: 'rgba(14,20,18,0.8)',
      borderWidth: 1,
      borderColor: 'rgba(79,227,224,0.32)',
      borderTopColor: 'rgba(79,227,224,0.46)',
      borderRadius: 0,
    },
    strip: {
      backgroundColor: 'rgba(14,20,18,0.97)',
      borderWidth: 1,
      borderColor: 'rgba(79,227,224,0.32)',
      borderRadius: 0,
    },
    stripActive: {
      backgroundColor: 'rgba(79,227,224,0.12)',
      borderWidth: 1,
      borderColor: 'rgba(79,227,224,0.55)',
      borderRadius: 0,
    },
    tabIcon: 'rgb(190,196,194)',
    tabIconActive: HUD,
    barFill: { backgroundColor: 'rgb(14,20,18)' },
    barBorder: { borderWidth: 1, borderColor: 'rgba(79,227,224,0.4)', borderRadius: 0 },
    centre: {
      backgroundColor: 'rgba(79,227,224,0.14)',
      borderWidth: 1,
      borderColor: 'rgba(79,227,224,0.8)',
      borderRadius: 0,
    },
    centreIcon: HUD,
    barIcon: 'rgba(214,208,190,0.8)',
    barIconActive: HUD,
    grain: false,
    glow: HUD,
    brackets: 'rgba(79,227,224,0.8)',
    mono: true,
  },

  // Rainy neon city. The canvas carries every sign colour; the chrome locks to
  // one — sakura pink — over slate panels with a pink lit edge.
  osaka: {
    backdrop: true,
    page: '#0A0812',
    square: false,
    card: {
      backgroundColor: 'rgba(17,14,28,0.84)',
      borderWidth: 1,
      borderColor: 'rgba(236,233,245,0.09)',
      borderTopColor: 'rgba(255,111,181,0.30)',
      borderBottomColor: 'rgba(255,111,181,0.14)',
      borderRadius: 16,
    },
    strip: {
      backgroundColor: 'rgba(17,14,28,0.97)',
      borderWidth: 1,
      borderColor: 'rgba(236,233,245,0.10)',
      borderTopColor: 'rgba(255,111,181,0.30)',
      borderRadius: 16,
    },
    stripActive: {
      backgroundColor: 'rgba(255,111,181,0.10)',
      borderWidth: 1,
      borderColor: 'rgba(255,111,181,0.70)',
      borderRadius: 12,
    },
    tabIcon: 'rgb(176,170,196)',
    tabIconActive: SAKURA,
    barFill: { backgroundColor: 'rgb(17,14,28)' },
    barBorder: {
      borderWidth: 1,
      borderColor: 'rgba(236,233,245,0.10)',
      borderTopColor: 'rgba(255,111,181,0.30)',
      borderRadius: 16,
    },
    centre: {
      backgroundColor: 'rgba(255,111,181,0.10)',
      borderWidth: 1,
      borderColor: 'rgba(255,111,181,0.75)',
      borderRadius: 14,
    },
    centreIcon: 'rgb(255,190,222)',
    barIcon: 'rgba(236,233,245,0.72)',
    barIconActive: SAKURA,
    grain: false,
    glow: SAKURA,
    brackets: null,
    mono: false,
  },

  // Carved timber: bark planks with a lit top edge, the active tab sunk in.
  jungle: {
    backdrop: true,
    page: '#16110C',
    square: false,
    card: {
      backgroundColor: 'rgba(38,28,19,0.86)',
      borderWidth: 1,
      borderColor: 'rgba(0,0,0,0.55)',
      borderTopColor: 'rgba(255,246,226,0.16)',
      borderRadius: 11,
    },
    strip: {
      backgroundColor: 'rgba(38,28,19,0.97)',
      borderWidth: 1,
      borderColor: 'rgba(0,0,0,0.6)',
      borderTopColor: 'rgba(255,246,226,0.20)',
      borderRadius: 14,
    },
    stripActive: {
      backgroundColor: 'rgba(22,17,12,0.75)',
      borderWidth: 1,
      borderColor: 'rgba(0,0,0,0.7)',
      borderBottomColor: 'rgba(255,246,226,0.12)',
      borderRadius: 10,
    },
    tabIcon: 'rgb(198,182,158)',
    tabIconActive: 'rgb(246,240,227)',
    barFill: { backgroundColor: 'rgb(38,28,19)' },
    barBorder: {
      borderWidth: 1,
      borderColor: 'rgba(0,0,0,0.5)',
      borderTopColor: 'rgba(255,246,226,0.18)',
      borderRadius: 16,
    },
    centre: {
      backgroundColor: 'rgba(22,17,12,0.7)',
      borderWidth: 1,
      borderColor: 'rgba(0,0,0,0.6)',
      borderBottomColor: 'rgba(255,246,226,0.12)',
      borderRadius: 10,
    },
    centreIcon: 'rgb(246,240,227)',
    barIcon: 'rgba(222,210,188,0.75)',
    barIconActive: 'rgb(246,240,227)',
    grain: Platform.OS !== 'android',
    glow: null,
    brackets: null,
    mono: false,
  },
};

// Scroller Light keeps Scroller's chrome, written dark like every screen: the
// light colour pass (libs/jsx/tone.js) turns its greys around as they render.
// Pure black is the one value that pass keeps (it reads as a media well), so
// the page and the bottom bar move a few steps off it (the pass keeps
// anything at or under #020202) to come out white.
SKINS['scroller-light'] = {
  ...SKINS.scroller!,
  page: '#030303',
  barFill: { backgroundColor: '#030303' },
  barBorder: { borderRadius: 0, borderTopWidth: 1, borderColor: 'rgba(255,255,255,0.09)' },
};

/** The active theme's skin, or null for `system` and `minimal`. */
export function getThemeSkin(theme: AppThemeName): ThemeSkin | null {
  return SKINS[theme] ?? null;
}

/** Jungle's wood fibre, tiled over its planks. */
export const GRAIN = require('../assets/theme-backdrop/grain.png');

/**
 * iOS draws real liquid glass (a native UIVisualEffectView blur), so chrome
 * that is solid on Android can be a thin tint over a blur there. This turns a
 * skin's solid fill colour into that thin tint. Android keeps the solid fill:
 * it has no safe blur (see components/ui/LiquidGlass.tsx).
 */
export function glassTint(color: string, alpha: number): string {
  const m = color.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  if (m) return `rgba(${m[1]},${m[2]},${m[3]},${alpha})`;
  const hex = color.match(/^#([0-9a-f]{6})$/i);
  if (hex) {
    const n = parseInt(hex[1], 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${alpha})`;
  }
  return color;
}
