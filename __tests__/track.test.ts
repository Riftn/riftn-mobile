import { bars, trackHeading, isLine, lyricPair } from '../lib/track';

it('keeps the waveform stable per track at both TV sizes', () => {
  for (const count of [32, 68]) {
    const pattern = bars('431', count);
    expect(pattern).toHaveLength(count);
    expect(pattern.every(value => value > 0 && value <= 1)).toBe(true);
    expect(bars('431', count)).toEqual(pattern);
    expect(bars('432', count)).not.toEqual(pattern);
  }
});

it('drops malformed lines and finds lyrics again after seeking backwards', () => {
  const first = { start: 0, end: 2, text: 'One' };
  const last = { start: 4, end: 8, text: 'Two' };
  const lines = [first, null, {}, { ...first, text: ' ' }, { ...last, end: 3 }, last].filter(isLine);
  expect(lines).toEqual([first, last]);
  expect(lyricPair(lines, 4).current).toBe(last);
  expect(lyricPair(lines, 8).current).toBeUndefined();
  expect(lyricPair(lines, 2)).toEqual({ current: undefined, next: last });
  expect(lyricPair(lines, 0)).toEqual({ current: first, next: last });
});

it('preserves mix numbers and moves only the matching artist credit', () => {
  expect(trackHeading('Trance classics #038 by nickrookie', 'NickRookie')).toEqual({
    name: 'Trance classics #038', byline: 'by nickrookie',
  });
  expect(trackHeading('Side by Side #037 by Guest', 'Host')).toEqual({
    name: 'Side by Side #037 by Guest', byline: 'Host',
  });
  expect(trackHeading('Stand by Me', '')).toEqual({ name: 'Stand by Me', byline: '' });
});
