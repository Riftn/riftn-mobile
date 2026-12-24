// Shared by the Winter wallpaper and the Appearance sample on both clients.
export const winterSwatch = {
  page: '#071423', bento: 'rgba(12,32,53,0.78)', border: 'rgba(185,227,255,0.32)',
  line: '#eff9ff', faint: 'rgba(184,220,245,0.35)', accent: '#bae6fd',
};

export function snowCount(width: number, height: number) {
  return Math.min(230, Math.max(32, Math.round(width * height / 5400)));
}

// Repeatable specks of ice. A resize or a theme preview never reshuffles the sky.
export function snowDots(width: number, height: number, count: number, seed: number, radius: number) {
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return seed / 2147483647;
  };
  let path = '';
  for (let i = 0; i < count; i++) {
    const x = (random() * width).toFixed(1);
    const y = (random() * height).toFixed(1);
    const r = radius * (.5 + random() * .5);
    const d = (2 * r).toFixed(1);
    path += `M${x} ${y}a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 ${d} 0a${r.toFixed(1)} ${r.toFixed(1)} 0 1 0 -${d} 0`;
  }
  return path;
}
