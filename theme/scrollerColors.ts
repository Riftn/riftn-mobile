// Stable hue IDs share the existing per-theme preference on both clients.
// Black and white comes first and is what anyone who never picked a colour
// gets: white on Scroller, ink on Scroller Light. It is stored as -1, the same
// White value the other themes' pickers write.
export const SCROLLER_COLORS = [
  { hue: -1, hex: '#FFFFFF', label: 'settings.scrollerMono', name: 'Black and white', hsl: '0 0% 100%' },
  { hue: 79, hex: '#C1FF39', label: 'fanBadge.colour.green', name: 'Green', hsl: '78.788 100.000% 61.176%' },
  { hue: 157, hex: '#38FFB2', label: 'streamPet.color.mint', name: 'Mint', hsl: '156.784 100.000% 60.980%' },
  { hue: 187, hex: '#32E6FF', label: 'streamPet.color.sky', name: 'Sky', hsl: '187.317 100.000% 59.804%' },
  { hue: 214, hex: '#69AAFF', label: 'fanBadge.colour.blue', name: 'Blue', hsl: '214.000 100.000% 70.588%' },
  { hue: 265, hex: '#BF91FF', label: 'streamPet.color.violet', name: 'Violet', hsl: '265.091 100.000% 78.431%' },
  { hue: 320, hex: '#FF73D1', label: 'streamPet.color.pink', name: 'Pink', hsl: '319.714 100.000% 72.549%' },
  { hue: 3, hex: '#FF766F', label: 'streamPet.color.coral', name: 'Coral', hsl: '2.917 100.000% 71.765%' },
  { hue: 31, hex: '#FF9D36', label: 'fanBadge.colour.orange', name: 'Orange', hsl: '30.746 100.000% 60.588%' },
  { hue: 51, hex: '#FFE44D', label: 'fanBadge.colour.yellow', name: 'Yellow', hsl: '50.899 100.000% 65.098%' },
] as const;

export function scrollerColor(hue?: number) {
  return SCROLLER_COLORS.find(color => color.hue === hue) ?? SCROLLER_COLORS[0];
}

/** Black and white: written white, the light colour pass turns it to ink. */
export function isMonoAccent(hex: string): boolean {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  if (!Number.isFinite(n)) return false;
  const c = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return Math.max(...c) - Math.min(...c) <= 14;
}

/** Relative luminance of a #RRGGBB colour (WCAG). */
export function luminance(hex: string): number {
  const n = parseInt(hex.replace('#', '').slice(0, 6), 16);
  if (!Number.isFinite(n)) return 0;
  const lin = (v: number) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
}

/** An accent mixed 62% with white, as web's chat-tabs.css does. #RRGGBB, so onAccent can read it. */
export function softAccent(rgb: readonly [number, number, number]): string {
  return `#${rgb.map((c) => Math.round(c * 0.62 + 255 * 0.38).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
}

/** Text and icons on an accent fill: black or white, whichever reads better on it. */
export function onAccent(hex: string): '#000000' | '#FFFFFF' {
  const l = luminance(hex);
  return (l + 0.05) / 0.05 >= 1.05 / (l + 0.05) ? '#000000' : '#FFFFFF';
}
