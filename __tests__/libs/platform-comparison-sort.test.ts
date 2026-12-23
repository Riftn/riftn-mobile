import { FEATURES, PLATFORMS, entryFor, markFor } from '../../libs/platform-comparison';
import { comparisonSorts, sortFeatures, supportCount } from '../../libs/platform-comparison-sort';

it('keeps every matching feature and the original order intact', () => {
  const rows = FEATURES.slice(0, 50);
  const before = [...rows];
  for (const sort of comparisonSorts) {
    const sorted = sortFeatures(rows, sort, row => row.name, 'en');
    expect(new Set(sorted)).toEqual(new Set(rows));
    expect(sorted).toHaveLength(rows.length);
    expect(rows).toEqual(before);
  }
});

it('uses translated names and natural number ordering', () => {
  const rows = FEATURES.slice(0, 2);
  const name = (row: typeof rows[number]) => row === rows[0] ? 'Clip 10' : 'Clip 2';
  expect(sortFeatures(rows, 'az', name, 'en')).toEqual([...rows].reverse());
  expect(sortFeatures(rows, 'za', name, 'en')).toEqual(rows);
});

it('ranks by confirmed support across all platforms using chart marks', () => {
  const rows = FEATURES.slice(0, 50);
  const counts = rows.map(row => [row.dehub, ...PLATFORMS.map(peer => entryFor(row, peer.id))]
    .filter(entry => markFor(entry) === 'yes').length);
  const name = (row: typeof rows[number]) => row.name;
  expect(sortFeatures(rows, 'most', name).map(supportCount)).toEqual([...counts].sort((a, b) => b - a));
  expect(sortFeatures(rows, 'fewest', name).map(supportCount)).toEqual([...counts].sort((a, b) => a - b));
});
