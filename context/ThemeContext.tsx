import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { AppState, Appearance, Platform, type ColorValue } from 'react-native';
import * as SystemUI from 'expo-system-ui';
import { colorScheme, vars } from 'nativewind';
import { getAppPrefs, setAppPref, useAppPrefs } from '../hooks/useAppPrefs';
import {
  COLOURFUL,
  COLOURFUL_PAGE,
  effectiveTheme,
  getThemeColors,
  setActiveTheme,
  LIGHT_PAGE_FILL,
  IMMERSIVE_LIGHT,
  SCROLLER_LIGHT,
  isLightChoice,
  pickedInk,
  type AppThemeName,
  type ThemeColors,
} from '../theme/colors';
import { getThemeSkin, type ThemeSkin } from '../theme/skins';
import { canvasPageBackground } from '../theme/pageBackground';
import { isMonoAccent, onAccent, scrollerColor } from '../theme/scrollerColors';
import { sceneGreys, themeAccent, tintSkin, type Rgb } from '../theme/themeColor';
import { setNavigationBarDarkIcons } from '../modules/system-bars';
import ThemeCurtain, { isSwitchingTheme, switchBehindCurtain } from '../components/ThemeCurtain';
import { HALLOWEEN_THEME, isHalloweenDay, msUntilLocalMidnight } from '../libs/halloweenOverride';
// Plain JS shared with the JSX runtime, which loads before any of this.
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { setThemePass } = require('../libs/jsx/shape') as {
  setThemePass: (square: boolean, page: string | null, classes?: boolean, surface?: string, wells?: [string, string]) => void;
};
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { setControlMaterial } = require('../libs/jsx/controls');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { setLightTone, setToneAccent, DarkRoom } = require('../libs/jsx/tone') as {
  setLightTone: (on: boolean) => void;
  setToneAccent: (hex: string | null) => void;
  DarkRoom: React.Context<boolean>;
};

type AppThemeContextValue = {
  /** The theme the app runs. System Light runs as `system`; see `themeChoice`. */
  theme: AppThemeName;
  /** The saved pick, `system-light` included. Compare this to tell System Light apart. */
  themeChoice: AppThemeName;
  /** System Light: ink on white. */
  isLight: boolean;
  /** Web's `minimal` theme: flat black canvas, square corners, edge-to-edge media. */
  isMinimal: boolean;
  /** The palette screens are written against (System's, under System Light). */
  colors: ThemeColors;
  /** The colours as they reach the screen, for what paints outside React. */
  pageColors: ThemeColors;
  /** A canvas theme's chrome (theme/skins.ts), or null for system and minimal. */
  skin: ThemeSkin | null;
  setTheme: (theme: AppThemeName) => void;
  /** Theme Color per customisable theme (theme/themeColor.ts), and the Brand palette. */
  themeHues: Record<string, number>;
  brandColors: string[];
  /** Set a theme's colour; null goes back to the theme's own. */
  setThemeHue: (theme: string, value: number | null) => void;
  setBrandColors: (colors: string[]) => void;
  /** The colour the theme's glass is tinted with, following Theme Color. */
  accent: Rgb;
};

/** Context value plus System's view of it, which a dark room hands out. */
type AppThemeProviderValue = AppThemeContextValue & { darkRoom: AppThemeContextValue };

const AppThemeContext = createContext<AppThemeProviderValue | null>(null);

/** System's glass for neutral buttons (libs/jsx/controls.js). */
const SYSTEM_CONTROL_SURFACE = {
  backgroundColor: 'rgba(255,255,255,0.12)',
  borderWidth: 1,
  borderColor: 'rgba(255,255,255,0.30)',
  borderTopColor: 'rgba(255,255,255,0.45)',
  borderRadius: 12,
};

/** What a picked key adds to its theme's key: a raised fill and a brighter rim. */
// Written white on black. In light mode the colour pass turns it into ink with white words.
const SOLID_PICKED = { pickedSolid: { backgroundColor: '#FFFFFF', borderColor: '#FFFFFF', borderTopColor: '#FFFFFF' }, pickedInk: '#000000' };
const pickedKey = (fill: ColorValue | undefined, ink: string) => ({ backgroundColor: fill, borderColor: ink, borderTopColor: ink });

/** The same see-through colour, two and a half times as strong. */
const raised = (fill: ColorValue | undefined) => typeof fill === 'string'
  ? fill.replace(/,\s*([\d.]+)\)$/, (_, alpha: string) => `, ${Math.min(0.6, Number(alpha) * 2.5).toFixed(2)})`)
  : fill;

/**
 * Minimal squares off everything, same as web's
 * `html[data-theme="minimal"] * { border-radius: 0 }`. Every `rounded-*` class
 * reads its radius from these variables (tailwind.config.js, defaults in
 * global.css), so setting them at the root reaches every screen, sheet and
 * modal without touching the ~1000 call sites. The canvas goes pure black
 * with it, as web's does.
 */
/**
 * The system values of the same variables (global.css :root). The root sets
 * variables in BOTH themes on purpose: NativeWind treats a component that
 * starts setting variables after its first render as a structural change and
 * remounts it — at the root that is the whole app, auth and navigator
 * included, which left it stuck behind the black boot cover. Setting them from
 * the first frame means a theme switch only changes values.
 */
/**
 * The colour variables every `text-white`, `bg-black`, `bg-zinc-*` and
 * `border-white/10` class reads (tailwind.config.js, defaults in global.css).
 * Dark in every theme but System Light, which turns them around at the root
 * so ~1700 class names read as ink on white without touching them. Media and
 * camera surfaces put the dark values back (`.dark-surface`, global.css).
 */
const DARK_COLOR_VARS = {
  '--color-black': '0 0 0',
  '--color-white': '255 255 255',
  '--color-zinc-50': '250 250 250',
  '--color-zinc-100': '244 244 245',
  '--color-zinc-200': '228 228 231',
  '--color-zinc-300': '212 212 216',
  '--color-zinc-400': '161 161 170',
  '--color-zinc-500': '128 128 137',
  '--color-zinc-600': '82 82 91',
  '--color-zinc-700': '63 63 70',
  '--color-zinc-800': '39 39 42',
  '--color-zinc-900': '24 24 27',
  '--color-theme-neutrals-50': '250 250 250',
  '--color-theme-neutrals-100': '249 251 255',
  '--color-theme-neutrals-200': '221 224 227',
  '--color-theme-neutrals-300': '194 196 199',
  '--color-theme-neutrals-400': '166 169 172',
  '--color-theme-neutrals-500': '139 141 144',
  '--color-theme-neutrals-600': '111 113 116',
  '--color-theme-neutrals-700': '56 58 61',
  '--color-theme-neutrals-800': '29 31 33',
  '--color-theme-accent': '244 244 245',
  '--color-theme-accent-foreground': '9 9 11',
  '--color-theme-accent-secondary': '161 161 170',
};

/** System Light's values for the same keys: ink #0B0B0D on white. */
// Greys 300-600 are text greys in the dark-written screens; in light they sit
// at 7:1+ on white (AAA), darkest first so the dark theme's order holds.
const SYSTEM_LIGHT_VALUES = {
  '--radius-sm': 4,
  '--radius': 3.5,
  '--radius-md': 6,
  '--radius-lg': 8,
  '--radius-xl': 10.5,
  '--radius-2xl': 14,
  '--radius-3xl': 21,
  '--radius-full': 9999,
  '--color-theme-background': '255 255 255',
  '--color-theme-neutrals-900': '255 255 255',
  '--color-zinc-950': '255 255 255',
  '--color-black': '255 255 255',
  '--color-white': '11 11 13',
  '--color-zinc-50': '11 11 13',
  '--color-zinc-100': '24 24 27',
  '--color-zinc-200': '39 39 42',
  '--color-zinc-300': '52 52 58',
  '--color-zinc-400': '60 60 66',
  '--color-zinc-500': '68 68 74',
  '--color-zinc-600': '76 76 82',
  '--color-zinc-700': '228 228 231',
  '--color-zinc-800': '239 239 241',
  '--color-zinc-900': '244 244 246',
  '--color-theme-neutrals-50': '11 11 13',
  '--color-theme-neutrals-100': '24 24 27',
  '--color-theme-neutrals-200': '39 39 42',
  '--color-theme-neutrals-300': '52 52 58',
  '--color-theme-neutrals-400': '60 60 66',
  '--color-theme-neutrals-500': '68 68 74',
  '--color-theme-neutrals-600': '76 76 82',
  '--color-theme-neutrals-700': '228 228 231',
  '--color-theme-neutrals-800': '244 244 245',
  '--color-theme-accent': '11 11 13',
  '--color-theme-accent-foreground': '255 255 255',
  '--color-theme-accent-secondary': '63 63 70',
};
export const SYSTEM_LIGHT_ROOT_VARS = vars(SYSTEM_LIGHT_VALUES);

/**
 * On a phone System Light starts from the dark values: the colour pass
 * (libs/jsx/tone.js) turns class colours light as React Native draws them, so
 * light values came out turned around twice (white page drawn #0B0B0B, ink
 * text white). In a browser the classes are real CSS the pass never sees, and
 * the light values are drawn as they are.
 */
const TURNED_LATER = Platform.OS !== 'web';

const SYSTEM_VALUES = {
  ...DARK_COLOR_VARS,
  '--radius-sm': 4,
  '--radius': 3.5,
  '--radius-md': 6,
  '--radius-lg': 8,
  '--radius-xl': 10.5,
  '--radius-2xl': 14,
  '--radius-3xl': 21,
  '--radius-full': 9999,
  '--color-theme-background': '1 3 5',
  '--color-theme-neutrals-900': '1 3 5',
  '--color-zinc-950': '9 9 11',
};
export const SYSTEM_ROOT_VARS = vars(SYSTEM_VALUES);

/**
 * Colourful: System's layout on a midnight indigo page. Blacks and zinc
 * panels become indigo, text greys lavender (web colourful.css).
 */
export const COLOURFUL_ROOT_VARS = vars({
  ...DARK_COLOR_VARS,
  '--radius-sm': 4,
  '--radius': 3.5,
  '--radius-md': 6,
  '--radius-lg': 8,
  '--radius-xl': 10.5,
  '--radius-2xl': 14,
  '--radius-3xl': 21,
  '--radius-full': 9999,
  '--color-black': '17 13 51',
  '--color-zinc-400': '196 189 240',
  '--color-zinc-500': '154 146 209',
  '--color-zinc-600': '120 110 190',
  '--color-zinc-700': '62 50 130',
  '--color-zinc-800': '44 35 100',
  '--color-zinc-900': '30 24 74',
  '--color-zinc-950': '21 16 61',
  '--color-theme-neutrals-700': '62 50 130',
  '--color-theme-neutrals-800': '30 24 74',
  '--color-theme-background': '17 13 51',
  '--color-theme-neutrals-900': '17 13 51',
  '--color-theme-accent-secondary': '196 189 240',
});

const SQUARE_VARS = {
  '--radius-sm': 0,
  '--radius': 0,
  '--radius-md': 0,
  '--radius-lg': 0,
  '--radius-xl': 0,
  '--radius-2xl': 0,
  '--radius-3xl': 0,
  '--radius-full': 0,
};

export const MINIMAL_ROOT_VARS = vars({
  ...DARK_COLOR_VARS,
  ...SQUARE_VARS,
  '--color-theme-background': '0 0 0',
  '--color-theme-neutrals-900': '0 0 0',
  '--color-zinc-950': '0 0 0',
});

/**
 * Minimal in light mode: System Light's values (same phone rule as there, see
 * TURNED_LATER) with square corners. On Minimal's own pure black every
 * class-painted page stayed black, because the colour pass keeps pure black.
 */
export const MINIMAL_LIGHT_ROOT_VARS = vars({
  ...(TURNED_LATER ? SYSTEM_VALUES : SYSTEM_LIGHT_VALUES),
  ...SQUARE_VARS,
});

/** "#0A0812" -> "10 8 18", the form the colour variables take. */
function hexTriplet(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

/**
 * A canvas theme's variables: its page colour on the background tokens, and
 * War's square corners. Same keys as SYSTEM_ROOT_VARS, for the reason above.
 */
const SKIN_ROOT_VARS = new Map<string, ReturnType<typeof vars>>();
function skinRootVars(theme: AppThemeName, skin: ThemeSkin) {
  const key = `${theme}:${skin.page}:${skin.tabIconActive}:${String(skin.card.backgroundColor)}`;
  let v = SKIN_ROOT_VARS.get(key);
  if (!v) {
    const page = hexTriplet(skin.page);
    const r = skin.square;
    const greys = sceneGreys(skin);
    v = vars({
      ...DARK_COLOR_VARS,
      '--radius-sm': r ? 0 : 4,
      '--radius': r ? 0 : 3.5,
      '--radius-md': r ? 0 : 6,
      '--radius-lg': r ? 0 : 8,
      '--radius-xl': r ? 0 : 10.5,
      '--radius-2xl': r ? 0 : 14,
      '--radius-3xl': r ? 0 : 21,
      '--radius-full': r ? 0 : 9999,
      ...(theme === 'scroller' ? {
        '--color-theme-neutrals-800': '36 36 39',
        '--color-theme-neutrals-700': '52 52 56',
        '--color-theme-neutrals-400': '186 186 194',
        '--color-theme-card': '22 22 24',
        '--color-theme-border': '52 52 56',
        '--color-theme-accent': hexTriplet(skin.tabIconActive),
        '--color-theme-accent-secondary': hexTriplet(skin.tabIconActive),
        '--color-theme-accent-foreground': '0 0 0',
      } : {
        // Wells and boxes in the scene's own shade, like the inline ones
        // (setThemePass below).
        '--color-theme-neutrals-800': hexTriplet(greys.well),
        '--color-theme-neutrals-700': hexTriplet(greys.raised),
      }),
      '--color-theme-background': page,
      '--color-theme-neutrals-900': page,
      '--color-zinc-950': page,
    });
    if (SKIN_ROOT_VARS.size > 40) SKIN_ROOT_VARS.clear();
    SKIN_ROOT_VARS.set(key, v);
  }
  return v;
}

export const AppThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const prefs = useAppPrefs();
  // Halloween: Horror paints for everyone until local midnight, without
  // touching the saved pick. Re-checked at midnight and on every foreground.
  const [halloweenDay, setHalloweenDay] = useState(() => isHalloweenDay());
  useEffect(() => {
    if (!halloweenDay) return;
    const recheck = () => { if (!isHalloweenDay()) setHalloweenDay(false); };
    const timer = setTimeout(recheck, msUntilLocalMidnight());
    const subscription = AppState?.addEventListener?.('change', state => {
      if (state === 'active') recheck();
    });
    return () => {
      clearTimeout(timer);
      subscription?.remove();
    };
  }, [halloweenDay]);
  const pickedTheme: AppThemeName = halloweenDay && !prefs.halloweenOptOut ? HALLOWEEN_THEME : prefs.theme;
  const themeChoice: AppThemeName = pickedTheme;
  const theme = effectiveTheme(themeChoice);
  const isLight = isLightChoice(themeChoice);
  // Screens are written against the dark palette and System Light turns its
  // greys around as they render (libs/jsx/tone.js), so they get System's
  // colours here. `pageColors` is for what paints outside React: the status
  // bar, the window behind the app, the navigator's theme.
  const { themeHues, brandColors } = prefs;
  // Scroller, Immersive and Minimal use the System base in light mode. Pure black is the
  // one value the colour pass keeps, so its pages would stay black.
  const baseColors = getThemeColors(themeChoice === COLOURFUL ? COLOURFUL : isLight && (theme === 'scroller' || theme === 'immersive' || theme === 'minimal') ? 'system' : theme);
  const picked = theme === 'scroller' ? scrollerColor(themeHues.scroller).hex : null;
  const accent = useMemo(() => themeAccent(theme, themeHues, brandColors), [theme, themeHues, brandColors]);
  const accentKey = accent.join(',');
  const baseSkin = getThemeSkin(themeChoice === SCROLLER_LIGHT ? themeChoice : theme);
  // Theme tint: the pills and cards take the theme's colour (web #2088). One
  // object per theme + colour, so the surfaces setControlMaterial owns keep
  // their identity between renders.
  const skin = useMemo(() => {
    if (!baseSkin) return null;
    const tinted = tintSkin(baseSkin, accent);
    // Scroller Light: the selected tab is a pale tile (written dark, turned
    // pale by the colour pass) under accent-ink text, not Scroller's dark
    // tile, which stayed dark on the white page with the bright accent on it.
    if (isLight && theme === 'scroller') {
      return { ...tinted, stripActive: { ...tinted.stripActive, backgroundColor: '#2A2A2E' } };
    }
    return tinted;
  },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [baseSkin, accentKey, isLight, theme]);

  const greys = useMemo(() => skin && !isLight && theme !== 'scroller' ? sceneGreys(skin) : null, [skin, isLight, theme]);
  // Labels on the accent take black or white from its brightness. Written
  // for the dark palette: in Scroller Light the colour pass and its accent
  // fill rule (libs/jsx/tone.js) carry it over.
  const colors = useMemo(() => picked
    ? { ...baseColors, accent: picked, accentSecondary: picked, accentForeground: onAccent(picked) }
    : greys ? { ...baseColors, muted: greys.raised, neutrals: { ...baseColors.neutrals, 700: greys.raised, 800: greys.well } }
    : baseColors, [baseColors, picked, greys]);
  const lightPage = getThemeColors(themeChoice);
  const pageColors = useMemo(() => {
    if (!picked) return greys ? colors : lightPage;
    // Scroller Light: the status bar and window are white, with the picked accent.
    if (!isLight) return colors;
    // Black and white is ink on the white page.
    const fill = isMonoAccent(picked) ? '#0B0B0D' : picked;
    return { ...lightPage, accent: fill, accentSecondary: fill, accentForeground: onAccent(fill) };
  }, [picked, greys, isLight, lightPage, colors]);

  const accentFill = `rgb(${accentKey})`;
  const controlMaterial = useMemo(() => skin ? {
    surface: theme === 'scroller' ? skin.strip : skin.centre,
    // Words on glass are white on every scene; the accent marks only what is picked.
    foreground: theme === 'scroller' ? skin.tabIcon : '#FFFFFF',
    picked: pickedKey(theme === 'scroller' ? skin.stripActive.backgroundColor : raised(skin.centre.backgroundColor), theme === 'scroller' ? skin.tabIcon : 'rgba(255,255,255,0.45)'),
    ...(theme === 'scroller' ? null : { pickedSolid: pickedKey(accentFill, accentFill), pickedInk: pickedInk(theme) }),
    ownedSurfaces: [skin.card, skin.strip, skin.stripActive, skin.barFill, skin.barBorder],
  } : isLight ? {
    // Written dark like everything else and turned around by the tone pass:
    // a faint ink wash with a hairline rim, where System's glass would come
    // out as a heavy mid-grey slab on white.
    surface: {
      backgroundColor: 'rgba(255,255,255,0.06)',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.14)',
      borderTopColor: 'rgba(255,255,255,0.14)',
      borderRadius: 12,
    },
    foreground: '#FFFFFF',
    picked: pickedKey('rgba(255,255,255,0.14)', '#FFFFFF'),
    ...SOLID_PICKED,
    ownedSurfaces: [],
    keepsMain: true,
    // Buttons in a dark room (the live viewer) keep System's glass.
    dark: SYSTEM_CONTROL_SURFACE,
  } : {
    surface: theme === 'minimal' ? {
      backgroundColor: '#000',
      borderWidth: 1,
      borderColor: 'rgba(255,255,255,0.22)',
      borderTopColor: 'rgba(255,255,255,0.22)',
      borderRadius: 0,
    } : SYSTEM_CONTROL_SURFACE,
    keepsMain: themeChoice === 'system',
    foreground: '#FFFFFF',
    picked: pickedKey(theme === 'minimal' ? '#262626' : 'rgba(255,255,255,0.28)', '#FFFFFF'),
    ...SOLID_PICKED,
    ownedSurfaces: [],
  }, [skin, theme, themeChoice, isLight, accentFill]);
  setControlMaterial(controlMaterial);

  setActiveTheme(theme, themeChoice, picked
    ? { accent: colors.accent, accentSecondary: colors.accentSecondary, accentForeground: colors.accentForeground }
    : null);
  setLightTone(isLight);
  // Scroller Light: the bright accent used as text or an icon on the white
  // page is drawn darkened to 7:1 (libs/jsx/tone.js).
  setToneAccent(isLight && picked && !isMonoAccent(picked) ? picked : null);
  // Inline StyleSheet radii and near-black page fills (see libs/jsx/shape.js).
  // Set during render so the children rendered below this already see it.
  if (theme === 'minimal') setThemePass(true, isLight ? LIGHT_PAGE_FILL : '#000');
  // Android page wrappers stay clear, so nested headers and lists cannot
  // stack dark rectangles over the scene. Cards keep their own materials;
  // modal surfaces retain their solid fill (libs/jsx/surface.js).
  // Scroller Light pages fill like System Light's: the light variables and
  // the colour pass paint them, not Scroller's black page.
  else if (skin && !isLight) setThemePass(skin.square, skin.material === 'scene' ? 'transparent' : canvasPageBackground(skin.page, Platform.OS), true, skin.page, greys ? [greys.well, greys.raised] : undefined);
  // Colourful: near-black page fills and page classes become midnight indigo.
  else if (themeChoice === COLOURFUL) setThemePass(false, COLOURFUL_PAGE, true);
  else setThemePass(false, null);

  useEffect(() => {
    colorScheme.set(isLight ? 'light' : 'dark');
    // The window behind the app follows the phone's own light/dark setting
    // (light grey in light mode). When the phone flips while the app is open,
    // Android resets it, and it shows as pale bars at the top and bottom and
    // a white wash under every sheet. Paint it with the theme again each time.
    const paint = () => { SystemUI.setBackgroundColorAsync(pageColors.background).catch(() => {}); };
    paint();
    const timers: ReturnType<typeof setTimeout>[] = [];
    const repaint = () => {
      paint();
      timers.push(setTimeout(paint, 250), setTimeout(paint, 1000));
    };
    const appearance = Appearance.addChangeListener?.(repaint);
    const appState = AppState?.addEventListener?.('change', state => {
      if (state === 'active') repaint();
    });
    return () => {
      timers.forEach(clearTimeout);
      appearance?.remove();
      appState?.remove();
    };
  }, [pageColors.background, theme, isLight]);

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const apply = () => { void setNavigationBarDarkIcons(isLight); };
    apply();
    const subscription = AppState?.addEventListener?.('change', state => {
      if (state === 'active') apply();
    });
    const appearance = Appearance.addChangeListener?.(() => apply());
    return () => {
      subscription?.remove();
      appearance?.remove();
    };
  }, [isLight]);

  const setTheme = useCallback((nextTheme: AppThemeName) => {
    // A pick during Halloween means they want their own look back today.
    if (isHalloweenDay() && !getAppPrefs().halloweenOptOut) setAppPref('halloweenOptOut', true);
    if (nextTheme === getAppPrefs().theme && !isSwitchingTheme()) return;
    switchBehindCurtain(() => setAppPref('theme', nextTheme));
  }, []);

  const setThemeHue = useCallback((name: string, next: number | null) => {
    const current = { ...getAppPrefs().themeHues };
    if (next === null) delete current[name];
    else current[name] = next < 0 ? Math.round(next) : ((Math.round(next) % 360) + 360) % 360;
    setAppPref('themeHues', current);
  }, []);

  const setBrandColors = useCallback((next: string[]) => {
    setAppPref('brandColors', next.filter((c) => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 3));
  }, []);

  const value = useMemo<AppThemeProviderValue>(() => {
    const own: AppThemeContextValue = {
      theme, themeChoice, isLight, isMinimal: theme === 'minimal', colors, pageColors, skin, setTheme,
      themeHues, brandColors, setThemeHue, setBrandColors, accent,
    };
    // What a dark room (the live viewer) reads: System Light seen as System.
    const darkColors = themeChoice === IMMERSIVE_LIGHT ? getThemeColors('immersive') : colors;
    const darkRoom = isLight ? { ...own, themeChoice: theme, isLight: false, colors: darkColors, pageColors: darkColors }
      : themeChoice === COLOURFUL ? { ...own, themeChoice: 'system' as AppThemeName, colors: getThemeColors('system'), pageColors: getThemeColors('system') }
      : own;
    return { ...own, darkRoom };
  }, [colors, pageColors, setTheme, skin, theme, themeChoice, isLight, themeHues, brandColors, setThemeHue, setBrandColors, accent]);

  return (
    <AppThemeContext.Provider value={value}>
      {children}
      <ThemeCurtain />
    </AppThemeContext.Provider>
  );
};

/** Theme name where a provider exists, null otherwise (non-throwing). */
export function useOptionalThemeName(): string | null {
  return useContext(AppThemeContext)?.theme ?? null;
}

/** Whether the screen is light, where a provider exists; dark otherwise (non-throwing). */
export function useOptionalIsLight(): boolean {
  const value = useContext(AppThemeContext);
  const room = useContext(DarkRoom);
  if (!value) return false;
  return (room ? value.darkRoom : value).isLight;
}

export function useAppTheme(): AppThemeContextValue {
  const value = useContext(AppThemeContext);
  const room = useContext(DarkRoom);
  if (!value) throw new Error('useAppTheme must be used within AppThemeProvider');
  return room ? value.darkRoom : value;
}

/**
 * A screen that is dark in every theme (Live is a dark room). Only what is
 * inside sees System: the rest of the app keeps the saved theme, so opening
 * and leaving it never redraws the screens underneath. Pair it with a
 * `dark-surface` view, which keeps class and inline colours dark.
 */
export const DarkRoomProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <DarkRoom.Provider value>{children}</DarkRoom.Provider>
);

/**
 * Scroller Light's variables: System Light's (same phone rule as there, see
 * TURNED_LATER) with Scroller's accent on the accent tokens.
 */
const SCROLLER_LIGHT_ROOT_VARS = new Map<string, ReturnType<typeof vars>>();
function scrollerLightRootVars(accentHex: string) {
  let v = SCROLLER_LIGHT_ROOT_VARS.get(accentHex);
  if (!v) {
    // A phone turns the white accent to ink by itself (TURNED_LATER). In a
    // browser black and white is ink here with white on it.
    const fill = !TURNED_LATER && isMonoAccent(accentHex) ? '#0B0B0D' : accentHex;
    const accent = hexTriplet(fill);
    v = vars({
      ...(TURNED_LATER ? SYSTEM_VALUES : SYSTEM_LIGHT_VALUES),
      '--color-theme-accent': accent,
      '--color-theme-accent-secondary': accent,
      '--color-theme-accent-foreground': hexTriplet(TURNED_LATER ? '#000000' : onAccent(fill)),
    });
    if (SCROLLER_LIGHT_ROOT_VARS.size > 20) SCROLLER_LIGHT_ROOT_VARS.clear();
    SCROLLER_LIGHT_ROOT_VARS.set(accentHex, v);
  }
  return v;
}

/** Style for the app's root view: always a set of variables — see SYSTEM_ROOT_VARS. */
export function useThemeRootStyle() {
  const { isMinimal, isLight, skin, theme, themeChoice } = useAppTheme();
  if (isMinimal) return isLight ? MINIMAL_LIGHT_ROOT_VARS : MINIMAL_ROOT_VARS;
  if (themeChoice === COLOURFUL) return COLOURFUL_ROOT_VARS;
  if (isLight && skin) return scrollerLightRootVars(skin.tabIconActive);
  if (isLight) return TURNED_LATER ? SYSTEM_ROOT_VARS : SYSTEM_LIGHT_ROOT_VARS;
  return skin ? skinRootVars(theme, skin) : SYSTEM_ROOT_VARS;
}
