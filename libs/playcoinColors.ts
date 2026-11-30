/**
 * PlayCoin colours. The server sends each coin's colours as #RRGGBB; screens
 * draw them as hsla so the System Light tone pass never flips them.
 */
export function hexToHsla(hex: string, alpha = 1, lightness?: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return `hsla(0, 0%, 50%, ${alpha})`;
  const n = parseInt(m[1], 16);
  const r = ((n >> 16) & 255) / 255;
  const g = ((n >> 8) & 255) / 255;
  const b = (n & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
  }
  const light = lightness ?? Math.round(l * 100);
  return `hsla(${Math.round(h)}, ${Math.round(s * 100)}%, ${light}%, ${alpha})`;
}

/** The colours one coin's game is lit in. */
export function playCoinPalette(accent: { rim: string; face: string; ink: string } | null | undefined) {
  const rim = accent?.rim ?? '#B7791F';
  const face = accent?.face ?? '#FFD45C';
  const ink = accent?.ink ?? '#7B4A06';
  return {
    glow: hexToHsla(face, 1),
    glowSoft: hexToHsla(face, 0.4),
    glowFaint: hexToHsla(face, 0.15),
    button: hexToHsla(face, 1),
    buttonInk: hexToHsla(ink, 1),
    edge: hexToHsla(rim, 0.55),
    /** Deep backdrop in the coin's own hue. */
    dusk: [hexToHsla(rim, 1, 6), hexToHsla(rim, 1, 12), hexToHsla(rim, 1, 18)] as const,
    panel: [hexToHsla(rim, 0.97, 14), hexToHsla(rim, 0.97, 8)] as const,
    well: hexToHsla(rim, 0.55, 4),
  };
}
