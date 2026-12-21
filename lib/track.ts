// Match StaticWaveform on web. The shape identifies a track, while the
// playback position comes from the player, even after a seek or resume.
export function bars(seed: string, count: number) {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = Math.imul(31, h) + seed.charCodeAt(i) | 0;
  return Array.from({ length: count }, (_, i) => {
    h = h + 0x6d2b79f5 | 0;
    let t = Math.imul(h ^ h >>> 15, 1 | h);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    const noise = ((t ^ t >>> 14) >>> 0) / 4294967296;
    return (0.3 + 0.7 * Math.sin(i * Math.PI / (count - 1))) * (0.4 + 0.6 * noise);
  });
}

export interface Line { start: number; end: number; text: string }
export function isLine(row: unknown): row is Line {
  const line = row as Partial<Line> | null;
  return !!line && typeof line.text === 'string' && !!line.text.trim() &&
    typeof line.start === 'number' && typeof line.end === 'number' && line.end > line.start;
}

export function lyricPair(lines: Line[] | undefined, time: number) {
  return {
    current: lines?.find(line => line.start <= time && time < line.end),
    next: lines?.find(line => line.start > time),
  };
}

// Move a repeated creator credit onto the artist line, keeping the exact
// wording and any mix numbers. A guest credit stays part of the track name.
export function trackHeading(title: string, artist: string) {
  const name = title.trim().replace(/\s+/g, ' ');
  const credit = artist.trim();
  const split = name.toLowerCase().lastIndexOf(' by ');
  if (split > 0 && credit && name.slice(split + 4).toLowerCase() === credit.toLowerCase()) {
    return { name: name.slice(0, split), byline: name.slice(split + 1) };
  }
  return { name, byline: credit };
}
