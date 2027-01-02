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

it('plays stories oldest first and keeps recorded activity newest first', () => {
  const at = (id: string, hour: number) => ({ id, viewed: false, status: 'ready', mediaUrl: 'x', createdAt: `2026-12-28T1${hour}:00:00Z` }) as StoryItem;
  const entry = groupFor(author, playable([at('old', 1), at('new', 5), at('mid', 3)]), [...replays].reverse(), undefined, 'moment');
  expect(ids(entry)).toEqual(['old', 'mid', 'new', 'replay:1', 'replay:2', 'replay:3']);
});

it('starts at the oldest unseen instant and replays from the oldest story', () => {
  const at = (id: string, createdAt: string, viewed: boolean) =>
    ({ id, createdAt, viewed, status: 'ready', posterUrl: 'x' }) as StoryItem;
  const input = [
    at('new', '2026-12-28T10:00:00Z', false),
    at('old', '2026-12-28T11:00:00+03:00', true),
    at('mid', '2026-12-28T09:00:00Z', false),
  ];
  const entry = groupFor(author, playable(input), ['post:2', 'post:1'].map(thing), undefined, 'moment');
  expect(ids(entry)).toEqual(['old', 'mid', 'new', 'post:1', 'post:2']);
  expect(ids(entry)[startIndex(entry)]).toBe('mid');
  const replay = groupFor(author, playable(input.map(item => ({ ...item, viewed: true }))), []);
  expect(ids(replay)[startIndex(replay)]).toBe('old');
  expect(input.map(item => item.id)).toEqual(['new', 'old', 'mid']);
});
