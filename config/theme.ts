import { Dimensions } from 'react-native';

/**
 * Riftn TV design tokens
 * ======================
 * The palette is the house monochrome system — black / white / zinc, no
 * coloured accents, hue reserved strictly for semantic state (live, error).
 * It is copied from the phone app's `theme/colors.ts` rather than re-derived,
 * so the two clients cannot drift.
 *
 * The SIZING is not copied, and must not be. A phone is held at 30 cm and a TV
 * is watched from three metres, so every dimension here is a 10-foot dimension:
 * body copy starts around 17sp, touch targets become focus targets, and nothing
 * relies on a gesture.
 */

// ── The reference viewport, and why nothing here is a raw pixel ─────────────
//
// A 1080p Android TV does NOT report a 1920-wide layout. Almost all of them ship
// at xhdpi (density 2.0), so React Native sees a **960 x 540 dp** window — and a
// 720p box, a 4K stick and a tablet-derived Fire TV build all report something
// different again. A layout written against 1920 is either twice the size it
// should be or floating in dead space, and on the developer's own device it
// looks fine, which is how it ships.
//
// So every dimension below is authored against a 960 dp reference and scaled by
// the real window width at module load. A TV never rotates and never resizes,
// so reading `Dimensions` once is safe and keeps all of this in static
// `StyleSheet` values rather than forcing a hook into every component.
const REFERENCE_WIDTH = 960;
const windowWidth = Dimensions.get('window').width || REFERENCE_WIDTH;

/** Scale factor from the 960 dp reference to this panel. */
export const SCALE = windowWidth / REFERENCE_WIDTH;

/** Author in reference units; render in device units. */
export const s = (n: number): number => Math.round(n * SCALE);

export const colors = {
  background: '#010305',
  foreground: '#FFFFFF',

  /** Liquid-glass card fill — white at 5%, per the web system. */
  card: 'rgba(255,255,255,0.05)',
  cardSolid: '#1C1C1C',
  cardForeground: '#FFFFFF',

  /** Modal/scrim fill — zinc-950 at 90%. */
  scrim: 'rgba(9,9,11,0.90)',

  border: 'rgba(255,255,255,0.10)',
  /** Focus is the only "accent" this UI has: a solid white edge. */
  borderFocused: '#FFFFFF',

  control: 'rgba(255,255,255,0.10)',
  controlFocused: '#F4F4F5',
  controlFocusedForeground: '#09090B',

  muted: '#2F2F2F',
  mutedForeground: '#A1A1AA',
  dimForeground: '#71717A',

  /** Semantic only. */
  live: '#EF4444',
  success: '#22C55E',
  destructive: '#EF4444',

  neutrals: {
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
} as const;

/**
 * 5% of each edge. Broadcast-era panels crop that much and plenty of TVs still
 * ship with overscan on by default, so anything inside this margin is not
 * guaranteed to be on screen. Every readable surface pads by it; only
 * backgrounds and video may cross it.
 */
export const OVERSCAN = { x: s(48), y: s(27) } as const;

/**
 * Horizontal padding for anything inside the browse stage.
 *
 * NOT `OVERSCAN.x`, and the difference matters. The stage already begins at
 * `NAV_RAIL_WIDTH` (96 dp) — well past the 48 dp safe line — so padding it by
 * another 48 would start the first tile 144 dp in and give up 15% of the panel
 * to empty space. Overscan is a floor measured from the screen edge, not a
 * margin every nested container re-applies.
 *
 * Full-bleed surfaces that sit outside the stage — the player's chrome — still
 * use `OVERSCAN.x`, because for them the screen edge IS their edge.
 */
export const STAGE_INSET = s(20);

/**
 * Width of the collapsed navigation rail, and therefore the left gutter every
 * stage-level surface is laid out against.
 *
 * It lives here rather than in `SideNav` because `useGrid` needs it to size a
 * cell, and importing it from the component pulled the entire auth stack —
 * including the Supabase client — into the module graph of every screen that
 * lays out a grid. A layout constant should not boot a network client.
 *
 * 96 is not arbitrary: the rail's items pad 34 + 14, which puts the icons' left
 * edge exactly on the 48 dp overscan-safe line, and 96 leaves the pill a
 * sensible right margin past them.
 */
export const NAV_RAIL_WIDTH = s(96);

export const spacing = {
  xs: s(4),
  sm: s(8),
  md: s(14),
  lg: s(20),
  xl: s(28),
  xxl: s(40),
} as const;

/**
 * Space inside a button, matched on all four sides to the eye. A line of text
 * carries about 5 of its own space above and below the letters, so the sides
 * are 5 wider than the top. Buttons take these instead of their own numbers.
 */
export const buttonPad = { paddingVertical: s(12), paddingHorizontal: s(17) } as const;
/** The same match for rows of small choices. */
export const chipPad = { paddingVertical: s(8), paddingHorizontal: s(13) } as const;

export const radius = {
  sm: s(6),
  md: s(10),
  lg: s(14),
  xl: s(20),
  /** Buttons and chips. House rule: no fully round buttons. */
  button: s(10),
  /** Text fields and bars. */
  field: s(12),
  /** Only for things that are round by nature: dots, round transport buttons. */
  pill: 999,
} as const;

/**
 * Font sizes are deliberately coarse. A 10-foot UI with eight type sizes reads
 * as noise; six sizes and weight contrast reads as hierarchy. The floor is
 * `meta` at 14sp on the reference panel, which is comfortably above the ~12sp
 * where TV text stops being legible from a sofa.
 */
export const type = {
  hero: { fontSize: s(42), lineHeight: s(50), fontFamily: 'Manrope_700Bold' },
  title: { fontSize: s(28), lineHeight: s(36), fontFamily: 'Manrope_600SemiBold' },
  rail: { fontSize: s(21), lineHeight: s(27), fontFamily: 'Manrope_600SemiBold' },
  card: { fontSize: s(16), lineHeight: s(21), fontFamily: 'Manrope_500Medium' },
  body: { fontSize: s(17), lineHeight: s(25), fontFamily: 'Manrope_400Regular' },
  meta: { fontSize: s(14), lineHeight: s(19), fontFamily: 'Manrope_400Regular' },
} as const;

// The same four columns anchor both scrolling shelves and full grids.
export const RAIL_GAP = s(20);
export function columnWidth(width: number, columns: number) {
  const usable = width - NAV_RAIL_WIDTH - STAGE_INSET - OVERSCAN.x;
  return Math.floor((usable - RAIL_GAP * (columns - 1)) / columns);
}

const wide = columnWidth(windowWidth, 4);
const tall = columnWidth(windowWidth, 5);
const square = columnWidth(windowWidth, 5);
export const cardSize = {
  wide: { width: wide, height: Math.round(wide * 9 / 16) },
  tall: { width: tall, height: Math.round(tall * 16 / 9) },
  square: { width: square, height: square },
} as const;

export const FOCUS_SCALE = 1.04;
