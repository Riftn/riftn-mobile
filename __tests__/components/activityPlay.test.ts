import type { ShelfEntry, StoryItem } from '../../services/stories.service';
import { activityItem, groupFor, type ActivityPlay } from '../../components/Stories/activity-play';
import { playable, startIndex } from '../../components/Stories/story-utils';

jest.mock('../../libs/misc', () => ({ getAvatarUrl: () => null }));
jest.mock('../../services/stories.service', () => ({}));

const author = { address: 'maker', username: null, displayName: null, avatarImageUrl: null };
const thing = (key: string) => activityItem(author, key, `2026-12-28T0${9 - Number(key.split(':')[1] || 0)}:00:00Z`, null, { kind: key.split(':')[0], hideIds: [key] } as unknown as ActivityPlay);
const story = (id: string, viewed: boolean) => ({ id, viewed }) as StoryItem;
const replays = ['replay:1', 'replay:2', 'replay:3'].map(thing);
const ids = (entry: ShelfEntry) => entry.items.map(item => item.id.replace(thing('').id, ''));

it('opens a mint tile on that mint, then their other mints, then the rest', () => {
  const mints = ['mint:1', 'mint:2', 'mint:3', 'mint:4'].map(thing);
  const entry = groupFor(author, [story('a', false)], [...replays, ...mints], undefined, 'mint:4');
  expect(ids(entry)).toEqual(['mint:4', 'mint:1', 'mint:2', 'mint:3', 'a', 'replay:1', 'replay:2', 'replay:3']);
  expect(startIndex(entry)).toBe(0);
});

it('opens a story tile on the first unwatched story, or the first one once all are watched', () => {
  const open = (...viewed: boolean[]) => {
    const entry = groupFor(author, viewed.map((seen, i) => story('s' + i, seen)), [thing('stream:1'), ...replays], undefined, 'moment');
    return ids(entry)[startIndex(entry)];
  };
  expect(open(true, false)).toBe('s1');
  expect(open(true, true)).toBe('s0');
});

it('plays stories newest first, then replays newest first', () => {
  const at = (id: string, hour: number) => ({ id, viewed: false, status: 'ready', mediaUrl: 'x', createdAt: `2026-12-28T1${hour}:00:00Z` }) as StoryItem;
  const entry = groupFor(author, playable([at('old', 1), at('new', 5), at('mid', 3)]), [...replays].reverse(), undefined, 'moment');
  expect(ids(entry)).toEqual(['new', 'mid', 'old', 'replay:1', 'replay:2', 'replay:3']);
});
