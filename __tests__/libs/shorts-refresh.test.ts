import { applyShortOrder, shuffledShortIds, shortsContinuation } from '../../libs/shorts-refresh';
import { flattenFeedPages } from '../../libs/feed-pages';

it('changes the lead on repeated refreshes without losing or repeating shorts', () => {
  const ids = ['a', 'b', 'a', 'c'];
  const first = shuffledShortIds(ids, 'a');
  const second = shuffledShortIds(ids, first[0]);
  expect(first[0]).not.toBe('a');
  expect(second[0]).not.toBe(first[0]);
  expect([...second].sort()).toEqual(['a', 'b', 'c']);
  expect(ids).toEqual(['a', 'b', 'a', 'c']);
  expect(shuffledShortIds([])).toEqual([]);
  expect(shuffledShortIds(['a'], 'a')).toEqual(['a']);
});

it('keeps the refreshed prefix, uses fresh records and appends overlap only once', () => {
  const order = ['b', 'gone', 'a'];
  const items = flattenFeedPages<{ id: string }>([
    { result: [{ id: 'a' }, { id: 'b' }] },
    { result: [{ id: 'a' }, { id: 'c' }, { id: 'd' }] },
  ], () => false);
  const shown = applyShortOrder(items, order, item => item.id);
  expect(shown.map(item => item.id)).toEqual(['b', 'a', 'c', 'd']);
  expect(shown[1]).toBe(items[0]);
});

it('continues the same shuffle through pagination and resets on a new first page', () => {
  expect(shortsContinuation([{}, {}], 'requested')).toEqual({ initialPage: 2, shuffleSeed: 'requested' });
  expect(shortsContinuation([{ shuffleSeed: 'server' }, {}, { shuffleSeed: 'later' }], 'requested'))
    .toEqual({ initialPage: 4, shuffleSeed: 'server' }); // 20 rows, 20, then 40: four plain pages
  expect(shortsContinuation([{}], 'refresh')).toEqual({ initialPage: 1, shuffleSeed: 'refresh' });
});
