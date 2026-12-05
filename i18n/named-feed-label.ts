import labels from './named-feed-labels.json';

type Feed = keyof typeof labels.en;
const translations: Record<string, Record<Feed, string>> = labels;

export function namedFeedLabel(feed: Feed, language: string) {
  const code = language.toLowerCase().replace(/_/g, '-');
  return (translations[code] ?? translations[code.split('-')[0]] ?? translations.en)[feed];
}
