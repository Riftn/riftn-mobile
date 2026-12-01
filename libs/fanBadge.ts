/**
 * Fan badge (Requests c82c50aa), twin of web's src/lib/fan-badge.ts: a football fan badge only RIFT stakers can
 * pick. A figure in a jersey of their club's colours, inside a ring of those
 * colours, with a country flag on the chest.
 *
 * No club names or crests: those belong to the clubs. A badge is only two
 * colours, a jersey pattern and a country, as keys. The same lists live in
 * the web (src/lib/fan-badge.ts) and the server (src/user/fan-badge/fan-badge.ts),
 * which only accepts these keys.
 *
 * Flags are drawn, not emoji (Windows shows flag emoji as two letters), and
 * kept simple: at badge size only the stripes and the main mark read.
 */

export const FAN_COLOURS = {
  red: '#e0262f',
  maroon: '#7a1531',
  orange: '#f47a1f',
  yellow: '#f8cf1b',
  gold: '#c99a2e',
  green: '#1f9d4c',
  darkgreen: '#0e5a36',
  sky: '#6db3ec',
  blue: '#1f4fd6',
  navy: '#1b2856',
  purple: '#6b2bd1',
  pink: '#ec4f9a',
  black: '#141416',
  white: '#f4f4f4',
} as const;

export type FanColour = keyof typeof FAN_COLOURS;
export const FAN_COLOUR_KEYS = Object.keys(FAN_COLOURS) as FanColour[];

export const FAN_PATTERNS = ['stripes', 'halves', 'hoops', 'sash', 'plain'] as const;
export type FanPattern = (typeof FAN_PATTERNS)[number];

export interface FanBadge {
  primary: FanColour;
  secondary: FanColour;
  pattern: FanPattern;
  country: FanCountry;
}

/** What the picker opens on before anything is saved. */
export const DEFAULT_FAN_BADGE: FanBadge = { primary: 'red', secondary: 'navy', pattern: 'stripes', country: 'tr' };

/* ── Flags: drawn on a 30 x 20 box ─────────────────────────────────────── */

export type FlagMark =
  | { k: 'bands'; dir: 'h' | 'v'; colors: string[]; weights?: number[] }
  | { k: 'cross'; color: string; w: number; nordic?: boolean }
  | { k: 'saltire'; color: string; w: number }
  | { k: 'disc'; cx: number; cy: number; r: number; color: string; lower?: string }
  | { k: 'diamond'; color: string }
  | { k: 'crescent'; cx: number; cy: number; r: number; color: string; star?: boolean }
  | { k: 'star'; cx: number; cy: number; r: number; color: string }
  | { k: 'canton'; w: number; h: number; color: string }
  | { k: 'bar'; x: number; y: number; w: number; h: number; color: string };

export interface FlagDef {
  /** ISO region for the country's name (Intl.DisplayNames); England and Scotland have none. */
  region?: string;
  name: string;
  marks: FlagMark[];
}

const W = '#ffffff';
const K = '#111111';

const bands = (dir: 'h' | 'v', colors: string[], weights?: number[]): FlagMark => ({ k: 'bands', dir, colors, weights });

export const FAN_COUNTRIES = {
  tr: { region: 'TR', name: 'Türkiye', marks: [bands('h', ['#e30a17']), { k: 'crescent', cx: 11, cy: 10, r: 5, color: W, star: true }] },
  es: { region: 'ES', name: 'Spain', marks: [bands('h', ['#c60b1e', '#ffc400', '#c60b1e'], [1, 2, 1])] },
  en: { name: 'England', marks: [bands('h', [W]), { k: 'cross', color: '#ce1124', w: 4 }] },
  de: { region: 'DE', name: 'Germany', marks: [bands('h', [K, '#dd0000', '#ffce00'])] },
  it: { region: 'IT', name: 'Italy', marks: [bands('v', ['#009246', W, '#ce2b37'])] },
  fr: { region: 'FR', name: 'France', marks: [bands('v', ['#0055a4', W, '#ef4135'])] },
  pt: { region: 'PT', name: 'Portugal', marks: [bands('v', ['#046a38', '#da291c'], [2, 3]), { k: 'disc', cx: 12, cy: 10, r: 3.6, color: '#ffe000' }] },
  nl: { region: 'NL', name: 'Netherlands', marks: [bands('h', ['#ae1c28', W, '#21468b'])] },
  be: { region: 'BE', name: 'Belgium', marks: [bands('v', [K, '#fdda24', '#ef3340'])] },
  sc: { name: 'Scotland', marks: [bands('h', ['#0065bd']), { k: 'saltire', color: W, w: 3 }] },
  ie: { region: 'IE', name: 'Ireland', marks: [bands('v', ['#169b62', W, '#ff883e'])] },
  at: { region: 'AT', name: 'Austria', marks: [bands('h', ['#ed2939', W, '#ed2939'])] },
  ch: { region: 'CH', name: 'Switzerland', marks: [bands('h', ['#da291c']), { k: 'cross', color: W, w: 3.6 }] },
  pl: { region: 'PL', name: 'Poland', marks: [bands('h', [W, '#dc143c'])] },
  hr: { region: 'HR', name: 'Croatia', marks: [bands('h', ['#ff0000', W, '#171796'])] },
  rs: { region: 'RS', name: 'Serbia', marks: [bands('h', ['#c6363c', '#0c4076', W])] },
  gr: { region: 'GR', name: 'Greece', marks: [bands('h', ['#0d5eaf', W, '#0d5eaf', W, '#0d5eaf', W, '#0d5eaf', W, '#0d5eaf']), { k: 'canton', w: 11, h: 11, color: '#0d5eaf' }] },
  ua: { region: 'UA', name: 'Ukraine', marks: [bands('h', ['#0057b7', '#ffd700'])] },
  se: { region: 'SE', name: 'Sweden', marks: [bands('h', ['#006aa7']), { k: 'cross', color: '#fecc02', w: 3.4, nordic: true }] },
  dk: { region: 'DK', name: 'Denmark', marks: [bands('h', ['#c8102e']), { k: 'cross', color: W, w: 3, nordic: true }] },
  no: { region: 'NO', name: 'Norway', marks: [bands('h', ['#ba0c2f']), { k: 'cross', color: W, w: 4.4, nordic: true }, { k: 'cross', color: '#00205b', w: 2.2, nordic: true }] },
  br: { region: 'BR', name: 'Brazil', marks: [bands('h', ['#009b3a']), { k: 'diamond', color: '#fedf00' }, { k: 'disc', cx: 15, cy: 10, r: 3.8, color: '#002776' }] },
  ar: { region: 'AR', name: 'Argentina', marks: [bands('h', ['#74acdf', W, '#74acdf']), { k: 'disc', cx: 15, cy: 10, r: 2, color: '#f6b40e' }] },
  uy: { region: 'UY', name: 'Uruguay', marks: [bands('h', [W, '#0038a8', W, '#0038a8', W, '#0038a8', W, '#0038a8', W]), { k: 'canton', w: 11, h: 11, color: W }, { k: 'disc', cx: 5.5, cy: 5.5, r: 2.8, color: '#fcd116' }] },
  co: { region: 'CO', name: 'Colombia', marks: [bands('h', ['#fcd116', '#003893', '#ce1126'], [2, 1, 1])] },
  mx: { region: 'MX', name: 'Mexico', marks: [bands('v', ['#006847', W, '#ce1126']), { k: 'disc', cx: 15, cy: 10, r: 2.2, color: '#8c5a2b' }] },
  us: { region: 'US', name: 'United States', marks: [bands('h', ['#b22234', W, '#b22234', W, '#b22234', W, '#b22234']), { k: 'canton', w: 13, h: 11, color: '#3c3b6e' }] },
  jp: { region: 'JP', name: 'Japan', marks: [bands('h', [W]), { k: 'disc', cx: 15, cy: 10, r: 6, color: '#bc002d' }] },
  kr: { region: 'KR', name: 'South Korea', marks: [bands('h', [W]), { k: 'disc', cx: 15, cy: 10, r: 5, color: '#cd2e3a', lower: '#0047a0' }] },
  sa: { region: 'SA', name: 'Saudi Arabia', marks: [bands('h', ['#006c35']), { k: 'bar', x: 8, y: 7, w: 14, h: 2.4, color: W }, { k: 'bar', x: 9, y: 12.4, w: 12, h: 1.2, color: W }] },
  ma: { region: 'MA', name: 'Morocco', marks: [bands('h', ['#c1272d']), { k: 'star', cx: 15, cy: 10.4, r: 5, color: '#006233' }] },
  eg: { region: 'EG', name: 'Egypt', marks: [bands('h', ['#ce1126', W, K]), { k: 'disc', cx: 15, cy: 10, r: 1.8, color: '#c09300' }] },
  ng: { region: 'NG', name: 'Nigeria', marks: [bands('v', ['#008751', W, '#008751'])] },
  az: { region: 'AZ', name: 'Azerbaijan', marks: [bands('h', ['#0092bc', '#e4002b', '#00af66']), { k: 'crescent', cx: 14, cy: 10, r: 2.6, color: W, star: true }] },
} satisfies Record<string, FlagDef>;

export type FanCountry = keyof typeof FAN_COUNTRIES;
export const FAN_COUNTRY_KEYS = Object.keys(FAN_COUNTRIES) as FanCountry[];

/** A country's name in the reader's language, English when the browser can't say. */
export function fanCountryName(key: FanCountry, lang?: string): string {
  const def: FlagDef = FAN_COUNTRIES[key];
  if (def.region) {
    try {
      const names = new Intl.DisplayNames([lang || 'en'], { type: 'region' });
      const name = names.of(def.region);
      if (name && name !== def.region) return name;
    } catch {
      /* older browsers: English below */
    }
  }
  return def.name;
}

export function isFanBadge(raw: unknown): raw is FanBadge {
  if (!raw || typeof raw !== 'object') return false;
  const b = raw as Record<string, unknown>;
  return (
    typeof b.primary === 'string' && b.primary in FAN_COLOURS &&
    typeof b.secondary === 'string' && b.secondary in FAN_COLOURS &&
    (FAN_PATTERNS as readonly unknown[]).includes(b.pattern) &&
    typeof b.country === 'string' && b.country in FAN_COUNTRIES
  );
}

/**
 * Hex to hsla. The System Light tone pass flips inline hex greys (white
 * jerseys would turn black), so every colour is handed to the drawing as hsla.
 */
export function hx(hex: string, alpha = 1): string {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let hue = 0;
  let sat = 0;
  if (max !== min) {
    const d = max - min;
    sat = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    hue = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    hue *= 60;
  }
  return `hsla(${Math.round(hue)}, ${Math.round(sat * 100)}%, ${Math.round(l * 100)}%, ${alpha})`;
}

/** The colour the ring glows in: the main colour, unless it's black. */
export function fanGlow(badge: FanBadge, alpha = 1): string {
  return hx(FAN_COLOURS[badge.primary === 'black' ? badge.secondary : badge.primary], alpha);
}
