import { CATEGORIES, PLATFORMS, entryFor, markFor, type ComparisonFeature } from './platform-comparison';

export const comparisonSorts = ['category', 'az', 'za', 'most', 'fewest'] as const;
export type ComparisonSort = typeof comparisonSorts[number];

export function supportCount(feature: ComparisonFeature) {
  return PLATFORMS.reduce((count, peer) => count + Number(markFor(entryFor(feature, peer.id)) === 'yes'),
    Number(markFor(feature.dehub) === 'yes'));
}

export function sortFeatures(rows: ComparisonFeature[], sort: ComparisonSort, label: (row: ComparisonFeature) => string, locale?: string) {
  if (sort === 'category') {
    return [...rows].sort((a, b) => CATEGORIES.indexOf(a.category) - CATEGORIES.indexOf(b.category));
  }
  const compare = new Intl.Collator(locale, { numeric: true, sensitivity: 'base' }).compare;
  const byCount = sort === 'most' || sort === 'fewest';
  return rows.map(row => ({ row, name: label(row), count: byCount ? supportCount(row) : 0 }))
    .sort((a, b) => (sort === 'most' ? b.count - a.count : a.count - b.count)
      || (sort === 'za' ? -1 : 1) * compare(a.name, b.name)
      || a.row.id.localeCompare(b.row.id))
    .map(item => item.row);
}
