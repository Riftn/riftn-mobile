/**
 * What the Builder page offers to start from. Each example has a picture and a
 * prompt that lands in the box, ready to change. The site shows the same
 * list (src/lib/builder/examples.ts there).
 */
export const BUILDER_CATEGORIES = ['games', 'tools', 'shops', 'quizzes', 'money'] as const;
export type BuilderCategory = (typeof BUILDER_CATEGORIES)[number];

export interface BuilderExample {
  id: string;
  category: BuilderCategory;
  /** An SVG picture, 160 by 112. */
  art: string;
}

const svg = (body: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 112">${body}</svg>`;
const rect = (x: number, y: number, width: number, height: number, fill: string, rx = 0) =>
  `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}"${rx ? ` rx="${rx}"` : ''}/>`;
const digits = (x: number, y: number, size: number, fill: string, text: string, anchor = 'middle') =>
  `<text x="${x}" y="${y}" font-family="Manrope_700Bold" font-size="${size}" fill="${fill}" text-anchor="${anchor}">${text}</text>`;

const CARD_FACES = ['#f2b134', '#3b2f63', '#3b2f63', '#ed553b', '#3b2f63', '#ed553b', '#3b2f63', '#f2b134'];

export const BUILDER_EXAMPLES: BuilderExample[] = [
  {
    id: 'jump',
    category: 'games',
    art: svg(
      rect(0, 0, 160, 112, '#8fd0ff') + rect(0, 74, 160, 38, '#6ab04c') + rect(0, 74, 160, 4, '#7ec45f')
      + rect(20, 18, 30, 8, '#fff', 4) + rect(96, 28, 38, 8, '#fff', 4)
      + rect(40, 44, 18, 18, '#ff5a5f', 5) + rect(108, 44, 14, 30, '#2e7d32', 3) + rect(134, 58, 10, 16, '#2e7d32', 3),
    ),
  },
  {
    id: 'focus',
    category: 'tools',
    art: svg(rect(0, 0, 160, 112, '#f3eee4') + digits(80, 64, 34, '#1f1f1f', '24:59') + rect(30, 82, 100, 6, '#dcd3c0', 3) + rect(30, 82, 62, 6, '#e2572b', 3)),
  },
  {
    id: 'shop',
    category: 'shops',
    art: svg(
      rect(0, 0, 160, 112, '#ffffff') + rect(14, 14, 46, 7, '#23232b', 3.5)
      + ['#e07a5f', '#3d405b', '#81b29a'].map((c, i) => rect(14 + i * 45, 32, 40, 44, c, 6) + rect(14 + i * 45, 83, 26, 5, '#c9c9d1', 2.5) + rect(14 + i * 45, 92, 16, 5, '#23232b', 2.5)).join(''),
    ),
  },
  {
    id: 'films',
    category: 'quizzes',
    art: svg(
      rect(0, 0, 160, 112, '#2d1b4e') + rect(18, 18, 92, 8, '#ffffff', 4) + rect(18, 38, 124, 24, '#3fb27f', 6)
      + '<path d="M118 50l5 5 9-10" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>'
      + rect(28, 47, 52, 6, '#ffffff', 3) + rect(18, 70, 124, 24, '#463168', 6) + rect(28, 79, 66, 6, '#b9a8d8', 3),
    ),
  },
  {
    id: 'bill',
    category: 'money',
    art: svg(
      rect(0, 0, 160, 112, '#12241d')
      + [['84.00', 34], ['10.08', 58], ['23.52', 86]].map(([n, y], i) => rect(18, Number(y) - 8, [44, 30, 52][i], 6, i === 2 ? '#7fe0ad' : '#5d7f70', 3) + digits(142, Number(y), i === 2 ? 18 : 14, i === 2 ? '#7fe0ad' : '#ffffff', String(n), 'end')).join('')
      + rect(18, 67, 124, 1, '#33513f'),
    ),
  },
  {
    id: 'memory',
    category: 'games',
    art: svg(
      rect(0, 0, 160, 112, '#1d1636')
      + CARD_FACES.map((c, i) => rect(18 + (i % 4) * 32, 14 + Math.floor(i / 4) * 44, 28, 38, c, 6)).join('')
      + '<circle cx="32" cy="33" r="7" fill="#fff"/><circle cx="128" cy="77" r="7" fill="#fff"/><path d="M128 25l8 16h-16z" fill="#fff"/><path d="M64 69l8 16H56z" fill="#fff"/>',
    ),
  },
  {
    id: 'steps',
    category: 'tools',
    art: svg(rect(0, 0, 160, 112, '#0f1b2d') + [26, 50, 40, 66, 54, 76, 60].map((h, i) => rect(16 + i * 19, 96 - h, 13, h, i === 5 ? '#ffd166' : '#4fa3e0', 4)).join('')),
  },
  {
    id: 'bakery',
    category: 'shops',
    art: svg(
      rect(0, 0, 160, 112, '#ffe3d3') + '<circle cx="80" cy="50" r="30" fill="#d98a52"/><circle cx="80" cy="46" r="27" fill="#f56f97"/><circle cx="80" cy="47" r="9" fill="#ffe3d3"/>'
      + [[66, 33, '#fff'], [93, 34, '#ffd166'], [60, 51, '#7bdff2'], [100, 52, '#fff'], [72, 64, '#ffd166'], [88, 65, '#7bdff2']].map(([x, y, c]) => rect(Number(x), Number(y), 7, 3, String(c), 1.5)).join('')
      + rect(48, 90, 64, 13, '#23232b', 6.5) + rect(66, 94.5, 28, 4, '#ffffff', 2),
    ),
  },
  {
    id: 'flags',
    category: 'quizzes',
    art: svg(
      rect(0, 0, 160, 112, '#e8f1ff') + rect(44, 14, 24, 46, '#1f5fd0') + rect(68, 14, 24, 46, '#ffffff') + rect(92, 14, 24, 46, '#e23b4a')
      + [[18, 70, '#ffffff'], [84, 70, '#2f6fed'], [18, 90, '#ffffff'], [84, 90, '#ffffff']].map(([x, y, c]) => rect(Number(x), Number(y), 58, 15, String(c), 5) + rect(Number(x) + 10, Number(y) + 5.5, 28, 4, c === '#ffffff' ? '#9fb2d1' : '#ffffff', 2)).join(''),
    ),
  },
  {
    id: 'savings',
    category: 'money',
    art: svg(
      rect(0, 0, 160, 112, '#fff4cf') + '<circle cx="80" cy="56" r="34" fill="none" stroke="#f0dc9b" stroke-width="11"/><circle cx="80" cy="56" r="34" fill="none" stroke="#e0a100" stroke-width="11" stroke-linecap="round" stroke-dasharray="145 214" transform="rotate(-90 80 56)"/>'
      + digits(80, 63, 19, '#4a3a00', '68%'),
    ),
  },
];

