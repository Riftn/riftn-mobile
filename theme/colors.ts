/**
 * Every theme the app can run, including saved light-mode choices. `system` and
 * `minimal` are drawn by the app itself; the rest are web's canvas themes,
 * whose live backgrounds run behind the app (components/theme/ThemeBackdrop)
 * and whose surfaces come from theme/skins.ts.
 */
export const APP_THEMES = [
  'system',
  'system-light',
  'minimal',
  'minimal-light',
  'glass',
  'cosmic',
  'hazy',
  'swarms',
  'lavalamp',
  'winter',
  'war',
  'osaka',
  'jungle',
  'island',
  'hacker',
  'horror',
  'colourful',
  'scroller',
  'scroller-light',
  'immersive',
  'immersive-light',
] as const;

export type AppThemeName = (typeof APP_THEMES)[number];

export type ThemeColors = {
  background: string;
  foreground: string;
  card: string;
  cardForeground: string;
  border: string;
  accent: string;
  accentSecondary: string;
  accentForeground: string;
  muted: string;
  mutedForeground: string;
  destructive: string;
  destructiveForeground: string;
  success: string;
  neutrals: Record<50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900, string>;
};

/** The existing mobile look. Web calls this theme `system`. */
export const systemColors: ThemeColors = {
  background: '#010305',
  foreground: '#FFFFFF',
  card: '#1C1C1C',
  cardForeground: '#FFFFFF',
  border: '#333333',
  accent: '#F4F4F5',
  accentSecondary: '#A1A1AA',
  accentForeground: '#09090B',
  muted: '#2F2F2F',
  mutedForeground: '#AAAAAA',
  destructive: '#F4F4F5',
  destructiveForeground: '#FFFFFF',
  success: '#F4F4F5',
  neutrals: {
    50: '#FAFAFA',
    100: '#F9FBFF',
    200: '#DDE0E3',
    300: '#C2C4C7',
    400: '#A6A9AC',
    500: '#8B8D90',
    600: '#6F7174',
    700: '#383A3D',
    800: '#1D1F21',
    900: '#010305',
  },
};

/**
 * Web's `minimal` theme: the same monochrome app on a pure black canvas, with
 * the feed's bento cards dissolved into the page and a faint white hairline
 * doing the separating. Sheets and toasts keep the system card surface so they
 * still read as layers. Shape (square corners, edge-to-edge media) is not
 * colour — see `MINIMAL_RADIUS_VARS` and the `isMinimal` consumers.
 */
export const minimalColors: ThemeColors = {
  ...systemColors,
  background: '#000000',
  neutrals: { ...systemColors.neutrals, 900: '#000000' },
};

/**
 * System Light: System's layout in daylight. White page, ink text, posts edge
 * to edge with ink hairlines (web styles/system-light.css). The app runs it as
 * `system` (ThemeContext `theme`), with `themeChoice` and `isLight` telling the
 * two apart, so every System layout branch still applies.
 */
export const SYSTEM_LIGHT = 'system-light' as const;
export const systemLightColors: ThemeColors = {
  background: '#FFFFFF',
  foreground: '#0B0B0D',
  card: '#F4F4F6',
  cardForeground: '#0B0B0D',
  border: 'rgba(11,11,13,0.09)',
  accent: '#0B0B0D',
  accentSecondary: '#71717A',
  accentForeground: '#FFFFFF',
  muted: '#F4F4F5',
  mutedForeground: 'rgba(11,11,13,0.62)',
  destructive: '#0B0B0D',
  destructiveForeground: '#FFFFFF',
  success: '#0B0B0D',
  neutrals: {
    50: '#0B0B0D',
    100: '#18181B',
    200: '#27272A',
    300: '#3F3F46',
    400: '#71717A',
    500: '#8B8D90',
    600: '#A1A1AA',
    700: '#E4E4E7',
    800: '#F4F4F5',
    900: '#FFFFFF',
  },
};

/**
 * Colourful: System (dark) with a colour per menu group, a glossy coloured
 * icon pack, a lit dock and voice rooms in their own colours (web
 * styles/colourful.css). Runs as `system`, like System Light.
 */
export const COLOURFUL = 'colourful' as const;
/** Menu group colours under Colourful (web colourful.css). */
export const COLOURFUL_GROUPS = {
  main: '#f5b942',
  create: '#a874ff',
  discover: '#ff9a3c',
  money: '#36d07c',
  riftn: '#4aa8ff',
} as const;
/** Colourful's signature gradient: Create key, Join buttons. */
export const COLOURFUL_GRADIENT = ['#8b5cff', '#ff4fa3'] as const;

/**
 * Colourful's page: midnight indigo, violet-lit panels and lavender greys
 * instead of System's black and zinc (web colourful.css "page paint").
 */
export const COLOURFUL_PAGE = '#110D33';
export const colourfulColors: ThemeColors = {
  ...systemColors,
  background: COLOURFUL_PAGE,
  card: '#1E1848',
  border: 'rgba(167,139,250,0.28)',
  muted: '#271F5C',
  mutedForeground: '#C4BDF0',
  accentSecondary: '#C4BDF0',
  neutrals: { ...systemColors.neutrals, 700: '#3E3282', 800: '#1E1848', 900: COLOURFUL_PAGE },
};

/**
 * Scroller Light: Scroller in daylight (web styles/scroller.css). It runs as
 * `scroller`, so every Scroller layout branch applies, with `isLight` on: the
 * dark-written screens turn ink on white through the same colour pass as
 * System Light (libs/jsx/tone.js), and its skin swaps the black page for one
 * that pass turns white. Video slides stay dark, as in every light theme.
 */
export const MINIMAL_LIGHT = 'minimal-light' as const;
export const IMMERSIVE_LIGHT = 'immersive-light' as const;
export const SCROLLER_LIGHT = 'scroller-light' as const;

/** Saved picks that paint ink on white. */
const BRIGHT_ACCENTS = new Set<string>(['hazy', 'swarms', 'lavalamp', 'island']);

/** Words on a chip filled with the accent of a scenery theme: the brighter ones carry white, as on web. */
export function pickedInk(theme: string): string {
  return BRIGHT_ACCENTS.has(theme) ? '#FFFFFF' : '#0B0B0C';
}

export function isLightChoice(choice: string): boolean {
  return choice === IMMERSIVE_LIGHT || choice === SYSTEM_LIGHT || choice === MINIMAL_LIGHT || choice === SCROLLER_LIGHT;
}

/**
 * The dark and light halves of the themes that have both. The light mode
 * toggle only switches inside a pair; every other theme has no light mode,
 * so the toggle is hidden there instead of jumping to another theme.
 */
export const LIGHT_PAIRS: Partial<Record<AppThemeName, AppThemeName>> = {
  system: SYSTEM_LIGHT,
  minimal: MINIMAL_LIGHT,
  scroller: SCROLLER_LIGHT,
  immersive: IMMERSIVE_LIGHT,
};

/** The theme the app runs a saved choice as: System Light and Colourful run as System. */
export function effectiveTheme(choice: AppThemeName): AppThemeName {
  if (choice === IMMERSIVE_LIGHT) return 'immersive';
  if (choice === MINIMAL_LIGHT) return 'minimal';
  if (choice === SCROLLER_LIGHT) return 'scroller';
  return choice === SYSTEM_LIGHT || choice === COLOURFUL ? 'system' : choice;
}

/** The hairline web draws between minimal feed items (index.css). */
export const MINIMAL_HAIRLINE = 'rgba(255,255,255,0.08)';
/** Baseline and active-tab outline of web's minimal "file tab" nav. */
export const MINIMAL_TAB_LINE = 'rgba(255,255,255,0.69)';

/**
 * A canvas theme's palette. `background` is its solid page colour — what the
 * status bar, every pushed screen and every sheet paint, since only the home
 * feed is see-through to the live backdrop. Values follow dehubweb's theme
 * tokens (styles/war-frame.css, osaka-frame.css, jungle-frame.css).
 */
function canvasColors(page: string, overrides: Partial<ThemeColors> = {}): ThemeColors {
  return {
    ...systemColors,
    background: page,
    card: '#121216',
    border: '#2A2A30',
    ...overrides,
    neutrals: { ...systemColors.neutrals, 900: page },
  };
}

export const cosmicColors = canvasColors('#040407');
export const hazyColors = canvasColors('#0A0714', { card: '#16112A', border: '#2C2345' });
export const swarmsColors = canvasColors('#03080D', { card: '#0C1822', border: '#1C3242' });
export const lavalampColors = canvasColors('#120704', { card: '#221009', border: '#3A1E12' });
export const winterColors = canvasColors('#071423', {
  card: '#0C2035', border: '#34536D',
  foreground: '#EFF9FF', cardForeground: '#EFF9FF', mutedForeground: '#B0C5D7',
  accent: '#BAE6FD', accentForeground: '#071423',
});
export const warColors = canvasColors('#060A09', {
  foreground: '#FFFFFF',
  card: '#0E1412',
  border: '#1F5F5E',
  accent: '#4FE3E0',
  accentForeground: '#060A09',
  mutedForeground: '#C5BA9C',
});
export const osakaColors = canvasColors('#0A0812', {
  foreground: '#ECE9F5',
  cardForeground: '#ECE9F5',
  card: '#110E1C',
  border: '#2A2438',
  accent: '#FF6FB5',
  accentForeground: '#0A0812',
  mutedForeground: '#B0AAC4',
});
export const jungleColors = canvasColors('#16110C', {
  foreground: '#F6F0E3',
  cardForeground: '#F6F0E3',
  card: '#261C13',
  border: '#3A2B1C',
  accent: '#E2B060',
  accentForeground: '#16110C',
  mutedForeground: '#C6B69E',
});

// The three 2D-canvas themes (web IslandBackground / HackerBackground /
// HorrorBackground): a lagoon that follows the clock, green rain, a torchlit dungeon.
export const islandColors = canvasColors('#1A2A4A', {
  card: '#1E2F52',
  border: '#3A4F80',
  accent: '#FF7A8A',
  accentForeground: '#1A2A4A',
});
export const hackerColors = canvasColors('#000000', {
  card: '#020A05',
  border: '#0E4A26',
  accent: '#39FF88',
  accentForeground: '#000000',
  mutedForeground: '#7FD9A6',
});
export const horrorColors = canvasColors('#070506', {
  card: '#0F0B0C',
  border: '#3A1A1E',
  accent: '#FF2B2B',
  accentForeground: '#FFFFFF',
});

// Immersive owns its neutral ramp even when the system chrome changes.
export const immersiveColors: ThemeColors = {
  background: '#000000', foreground: '#FFFFFF',
  card: '#181818', cardForeground: '#FFFFFF', border: '#303030',
  accent: '#FFFFFF', accentSecondary: '#AAAAAA', accentForeground: '#0F0F0F',
  muted: '#292929', mutedForeground: '#AAAAAA',
  destructive: '#F4F4F5', destructiveForeground: '#FFFFFF', success: '#F4F4F5',
  neutrals: {
    50: '#FAFAFA', 100: '#F9F9F9', 200: '#DEDEDE', 300: '#C4C4C4', 400: '#AAAAAA',
    500: '#8C8C8C', 600: '#717171', 700: '#383838', 800: '#181818', 900: '#000000',
  },
};

const palettes: Record<AppThemeName, ThemeColors> = {
  system: systemColors,
  'system-light': systemLightColors,
  colourful: colourfulColors,
  immersive: immersiveColors,
  'immersive-light': { ...systemLightColors },
  minimal: minimalColors,
  'minimal-light': { ...systemLightColors, card: '#FFFFFF' },
  glass: canvasColors('#082a30', { card: '#103940', border: 'rgba(225,255,255,0.4)', accent: '#d7ffff' }),
  cosmic: cosmicColors,
  hazy: hazyColors,
  swarms: swarmsColors,
  lavalamp: lavalampColors,
  winter: winterColors,
  war: warColors,
  scroller: canvasColors('#000000', {
    foreground: '#FFFFFF', card: '#161618', cardForeground: '#FAFAFA', border: '#343438', mutedForeground: '#BABAC2',
    accent: '#C1FF39', accentSecondary: '#C1FF39', accentForeground: '#000000',
  }),
  'scroller-light': {
    ...systemLightColors,
    card: '#F4F4F6', border: '#E0E0E5',
    accent: '#C1FF39', accentSecondary: '#C1FF39', accentForeground: '#000000',
  },
  osaka: osakaColors,
  jungle: jungleColors,
  island: islandColors,
  hacker: hackerColors,
  horror: horrorColors,
};

let activeTheme: AppThemeName = 'system';
let activeChoice: AppThemeName = 'system';
/** The accent picked for Scroller (white until someone picks a colour). */
let activeAccent: Partial<ThemeColors> | null = null;

export function isAppThemeName(value: unknown): value is AppThemeName {
  return typeof value === 'string' && (APP_THEMES as readonly string[]).includes(value);
}

export function getThemeColors(name: AppThemeName): ThemeColors {
  return palettes[name];
}

/** `name` is the theme the app runs; `choice` the saved pick (System Light runs
 *  as System); `accent` replaces the palette's accent with the one picked. */
export function setActiveTheme(
  name: AppThemeName,
  choice: AppThemeName = name,
  accent: Pick<ThemeColors, 'accent' | 'accentSecondary' | 'accentForeground'> | null = null,
): void {
  activeTheme = name;
  activeChoice = choice;
  activeAccent = accent;
}

/** Whether the saved pick is System Light, for leaf components outside React context. */
export function isLightTone(): boolean {
  return isLightChoice(activeChoice);
}

/** Whether the saved pick is Colourful, for leaf components outside React context. */
export function isColourful(): boolean {
  return activeChoice === COLOURFUL;
}

/** The theme ThemeContext last rendered, for leaf components outside React context. */
export function getActiveTheme(): AppThemeName {
  return activeTheme;
}

/**
 * Backwards-compatible live palette for existing `theme.colors` imports.
 * Render-time reads follow the active theme while runtime NativeWind classes
 * are driven by the matching CSS variables in global.css.
 */
export const colors = new Proxy(systemColors, {
  get: (_target, property) => (activeAccent && property in activeAccent) ? Reflect.get(activeAccent, property) : Reflect.get(activeChoice === COLOURFUL ? colourfulColors : activeChoice === MINIMAL_LIGHT || activeChoice === IMMERSIVE_LIGHT ? systemColors : palettes[activeTheme], property),
}) as ThemeColors;

/**
 * System Light's white, for fills that reach a View through a library
 * (navigator options) or are meant to stay white. Written as hsla() because
 * that is the colour pass's own output (libs/jsx/tone.js), which it never
 * turns around; a plain '#FFFFFF' there comes out as ink.
 */
export const LIGHT_PAGE_FILL = 'hsla(0,0%,100%,1)';

/** System Light's ink (#18181B), in hsla() for the same reason: the colour
 *  pass leaves it alone instead of turning it white. */
export const LIGHT_INK = 'hsla(240,6%,10%,1)';
