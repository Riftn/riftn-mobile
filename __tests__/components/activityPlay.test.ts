import type { ShelfEntry, StoryItem } from '../../services/stories.service';
import { activityItem, groupFor, type ActivityPlay } from '../../components/Stories/activity-play';
import { startIndex } from '../../components/Stories/story-utils';

jest.mock('../../libs/misc', () => ({ getAvatarUrl: () => null }));
jest.mock('../../services/stories.service', () => ({}));

const author = { address: 'maker', username: null, displayName: null, avatarImageUrl: null };
const thing = (key: string) => activityItem(author, key, null, null, { kind: key.split(':')[0], hideIds: [key] } as unknown as ActivityPlay);
const story = (id: string, viewed: boolean) => ({ id, viewed }) as StoryItem;
const replays = ['replay:1', 'replay:2', 'replay:3'].map(thing);
const ids = (entry: ShelfEntry) => entry.items.map(item => item.id.replace(thing('').id, ''));

it('opens a mint tile on that mint, then the rest', () => {
  const mints = ['mint:1', 'mint:2', 'mint:3', 'mint:4'].map(thing);
  const entry = groupFor(author, [story('a', false)], [...replays, ...mints], undefined, 'mint:4');
  expect(ids(entry)).toEqual(['mint:4', 'a', 'replay:1', 'replay:2', 'replay:3', 'mint:1', 'mint:2']);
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
