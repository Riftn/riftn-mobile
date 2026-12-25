import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

const ROOT = join(__dirname, '../..');

/** Lists that ask late on purpose. */
const LATE: Record<string, string> = {
  'components/Home/SuggestedAccountsSection.tsx': 'runs sideways',
  'components/Home/ImageFeedDrawer.tsx': 'keeps only two screens drawn below the reader',
  'screens/NotificationScreen.tsx': 'a page is one screen, three ahead would load several on every opening',
  'screens/ShortsViewerScreen.tsx': 'one short a screen, asks by position as well',
  'screens/ChatScreen.tsx': 'older messages, read upwards',
  'screens/LiveChatScreen.tsx': 'older messages, read upwards',
};

const files = (dir: string): string[] => readdirSync(join(ROOT, dir)).flatMap((name) => {
  const path = `${dir}/${name}`;
  return statSync(join(ROOT, path)).isDirectory() ? files(path) : path.endsWith('.tsx') ? [path] : [];
});

describe('lists load ahead of the thumb', () => {
  it('asks for the next page with PAGE_LEAD screens to go', () => {
    const late = [...files('components'), ...files('screens')]
      .filter((path) => /[eE]ndReachedThreshold=\{(?!PAGE_LEAD|FEED_PAGE_LEAD|endReachedThreshold)/.test(readFileSync(join(ROOT, path), 'utf8')));
    expect(late.sort()).toEqual(Object.keys(LATE).sort());
  });
});
