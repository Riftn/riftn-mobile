import { afterListsQuiet, __resetScrollActivityForTests, LIST_QUIET_MS, setFeedScrolling } from '../../libs/scrollActivity';
import { runWhenSettled } from '../../libs/run-when-settled';
import { createMediaAspectCache } from '../../libs/media-aspect-cache';

beforeEach(() => { jest.useFakeTimers(); __resetScrollActivityForTests(); });
afterEach(() => { __resetScrollActivityForTests(); jest.useRealTimers(); });

it('waits for both owners and a complete quiet interval after a quick second flick', () => {
  const panel = Symbol();
  const first = jest.fn();
  const recycled = jest.fn();
  setFeedScrolling(true);
  setFeedScrolling(true, panel, true);
  runWhenSettled(first);
  const cancel = runWhenSettled(recycled);
  jest.advanceTimersByTime(3000);
  cancel();
  setFeedScrolling(false);
  jest.advanceTimersByTime(3000);
  expect(first).not.toHaveBeenCalled();
  setFeedScrolling(false, panel, true);
  jest.advanceTimersByTime(80);
  setFeedScrolling(true);
  jest.advanceTimersByTime(50);
  setFeedScrolling(false);
  jest.advanceTimersByTime(LIST_QUIET_MS - 1);
  expect(first).not.toHaveBeenCalled();
  jest.advanceTimersByTime(1);
  expect(first).toHaveBeenCalledTimes(1);
  expect(recycled).not.toHaveBeenCalled();
});

it('splits a backlog and pauses the next batch if a new gesture begins', () => {
  const task = jest.fn();
  setFeedScrolling(true);
  for (let i = 0; i < 10; i++) afterListsQuiet(task);
  setFeedScrolling(false);
  jest.advanceTimersByTime(LIST_QUIET_MS);
  expect(task).toHaveBeenCalledTimes(4);
  setFeedScrolling(true);
  jest.advanceTimersByTime(1000);
  expect(task).toHaveBeenCalledTimes(4);
  setFeedScrolling(false);
  jest.advanceTimersByTime(LIST_QUIET_MS + 32);
  expect(task).toHaveBeenCalledTimes(10);
});

it('keeps layout measurements current but writes just once after the last swipe', () => {
  const write = jest.fn();
  const cache = createMediaAspectCache(() => null, write);
  cache.set('a', 1);
  setFeedScrolling(true);
  jest.advanceTimersByTime(800);
  cache.set('a', 2);
  expect(cache.get('a')).toBe(2);
  expect(write).not.toHaveBeenCalled();
  setFeedScrolling(false);
  jest.advanceTimersByTime(LIST_QUIET_MS);
  expect(write).toHaveBeenCalledTimes(1);
  expect(JSON.parse(write.mock.calls[0][0])).toEqual([['a', 2]]);
});
