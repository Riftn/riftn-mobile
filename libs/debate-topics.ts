/**
 * Ready-made topics for the Debates page. Tapping one fills the start form,
 * so nobody has to face an empty page. The same list is on the web
 * (riftn-web src/lib/debate-topics.ts); words live in the locale files under
 * `debates.ideas.<id>`.
 */
export interface DebateTopic {
  id: string;
  title: string;
  a: string;
  b: string;
}

export const DEBATE_TOPICS: DebateTopic[] = [
  { id: 'ai', title: 'Is AI a bigger opportunity or threat?', a: 'Opportunity', b: 'Threat' },
  { id: 'phones', title: 'Should phones be banned in schools?', a: 'Ban them', b: 'Allow them' },
  { id: 'work', title: 'Remote work or the office?', a: 'Remote', b: 'Office' },
  { id: 'crypto', title: 'Is crypto better as money or as an investment?', a: 'Money', b: 'Investment' },
  { id: 'social', title: 'Has social media made us closer or lonelier?', a: 'Closer', b: 'Lonelier' },
  { id: 'city', title: 'City life or country life?', a: 'City', b: 'Country' },
  { id: 'books', title: 'Paper books or e-books?', a: 'Paper', b: 'E-books' },
  { id: 'films', title: 'Films at the cinema or at home?', a: 'Cinema', b: 'Home' },
];

export const TOPICS_SHOWN = 4;

/** The ideas on show for a page number; it wraps round, so "Show others" never runs out. */
export function topicsForPage(page: number): DebateTopic[] {
  const pages = Math.ceil(DEBATE_TOPICS.length / TOPICS_SHOWN);
  const at = (((page % pages) + pages) % pages) * TOPICS_SHOWN;
  return DEBATE_TOPICS.slice(at, at + TOPICS_SHOWN);
}
