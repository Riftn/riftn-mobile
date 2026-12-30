import { type ViewStyle } from 'react-native';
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
  /** `scene`: the shared glass over a theme's scenery. `solid`: Scroller's flat tiles. */
  material: 'scene' | 'solid';
  /** How much of the theme colour tintSkin mixes in, and the glass's opacity.
   *  Horror keeps its cards black iron with only a breath of crimson. */
  tint?: { pill: number; card: number; cardAlpha: number };
  /** The cards' own colour, for bars and menus while there is no picture of the scene. Scenes only. */
  pillTint?: string;
  /** Over the scene in sheets and menus: smoked glass in the dark of the theme's colour (web --float-glass). */
  veil?: string;
  /** What `veil` is mixed from, where it is not just the accent's own dark. */
  veilInk?: readonly [number, number, number];
  /** How far a bright scene is turned down behind the glass (web --scene-dim). */
  dim?: number;
  /** Quiet words and idle icons on the glass, in the theme's own pale shade. Scenes only. */
  quiet?: string;
  /** Opaque backing beneath floating controls that cross scrolling text. */
  navigationBase?: string;
  /** Web runs a live canvas behind this theme; every screen shows it. */
  backdrop: true;
  /** Page colour. Page fills become a see-through veil of it (libs/jsx/shape.js). */
  page: string;
  /** Glass paints its own page, so the page takes a breath of the theme colour over this. */
  pageInk?: readonly [number, number, number];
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

/**
 * One glass for every theme with scenery: the clear glass of the first Winter
 * Drops. The posts, page boxes, menu, feed bar and bottom bar show the scene
 * through them, softened just enough for words, inside a bright rim. No fill
 * and no milky blur: more of either turns it into frosted glass. The colours
 * in `card` are what a pane wears until the picture of the scene is there
 * (components/theme/CardFrost). A theme brings its page colour, the dark its
 * panes are mixed from and its icon inks. War and Hacker keep their square
 * corners and readout type.
 */
const RADII = { card: 16, bar: 12, button: 12 };
type SceneOwn = Pick<ThemeSkin, 'page' | 'tabIcon'> & Partial<ThemeSkin> & {
  /** r,g,b the glass is mixed from. */
  base: string;
  /** Icon under the finger and in the bars when picked; white unless the theme has its own. */
  active?: string;
};
function scene({ base, active = '#FFFFFF', square = false, ...own }: SceneOwn): ThemeSkin {
  const corner = (radius: number) => ({ borderRadius: square ? 0 : radius, borderWidth: 1 });
  return {
    material: 'scene',
    backdrop: true,
    square,
    tint: { pill: .15, card: .28, cardAlpha: .45 },
    card: { ...corner(RADII.card), backgroundColor: `rgba(${base},0.45)` },
    strip: { ...corner(RADII.bar), backgroundColor: `rgba(${base},0.97)` },
    stripActive: corner(RADII.bar),
    barFill: { backgroundColor: `rgb(${base})` },
    barBorder: corner(RADII.card),
    centre: { ...corner(RADII.button), backgroundColor: `rgba(${base},0.45)` },
    tabIconActive: active,
    centreIcon: own.mono ? active : '#FFFFFF',
    barIcon: own.tabIcon,
    barIconActive: active,
    mono: false,
    ...own,
  };
}

const SCENES: Partial<Record<AppThemeName, ThemeSkin>> = {
  winter: scene({ page: '#071423', base: '9,26,44', veilInk: [9, 26, 44], tabIcon: '#B0C5D7', active: '#EFF9FF', navigationBase: '#16344D' }),
  glass: scene({ page: '#082a30', pageInk: [3, 11, 17], dim: .75, base: '4,24,28', tabIcon: '#B8D5D8' }),
  cosmic: scene({ page: '#040407', base: '9,9,11', tabIcon: '#B9B9C2' }),
  hazy: scene({ page: '#0A0714', dim: .85, base: '9,9,11', tabIcon: '#BDB4D0' }),
  swarms: scene({ page: '#03080D', base: '9,9,11', tabIcon: '#AEC3CF' }),
  lavalamp: scene({ page: '#120704', dim: .53, base: '9,9,11', tabIcon: '#D2BDB3' }),
  island: scene({ page: '#1A2A4A', dim: .56, base: '9,9,11', tabIcon: '#B4CBD2' }),
  horror: scene({ page: '#070506', base: '12,9,10', tabIcon: '#C9B5B7', tint: { pill: .08, card: .07, cardAlpha: .45 } }),
  osaka: scene({ page: '#0A0812', dim: .75, base: '17,14,28', tabIcon: 'rgb(196,190,214)', active: 'rgb(255,111,181)' }),
  jungle: scene({ page: '#16110C', dim: .6, base: '38,28,19', tabIcon: 'rgb(214,202,180)', active: 'rgb(246,240,227)' }),
  war: scene({ page: '#060A09', base: '14,20,18', tabIcon: 'rgb(200,206,204)', active: 'rgb(79,227,224)', square: true, mono: true }),
  hacker: scene({ page: '#000000', base: '0,8,3', tabIcon: 'rgb(150,214,176)', active: 'rgb(57,255,136)', square: true, mono: true }),
};

const SKINS: Partial<Record<AppThemeName, ThemeSkin>> = {
  ...SCENES,
  scroller: {
    material: 'solid',
    backdrop: true,
    square: false,
    page: '#000000',
    card: { backgroundColor: '#161618', borderRadius: 10, borderWidth: 0, borderColor: '#29292D' },
    strip: { backgroundColor: '#242427', borderRadius: 8, borderWidth: 0, borderColor: '#343438' },
    stripActive: { backgroundColor: '#242427', borderRadius: 8, borderWidth: 1, borderColor: '#C1FF39' },
    tabIcon: '#FFFFFF', tabIconActive: '#C1FF39',
    barFill: { backgroundColor: '#000000' },
    barBorder: { borderRadius: 0 },
    barIcon: '#FFFFFF', barIconActive: '#FFFFFF',
    centre: { backgroundColor: '#C1FF39', borderRadius: 12, borderColor: '#29292D' },
    centreIcon: '#000000',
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

/** Paper fibre, tiled over drawn covers. */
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
