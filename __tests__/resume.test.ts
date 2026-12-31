import AsyncStorage from '@react-native-async-storage/async-storage';
import type { PlayerParams } from '../navigation/types';

const params: PlayerParams = { kind: 'video', title: 'Test', sources: ['fixture'] };
const saved = (id: string, position: number) => ({ id, params, position, duration: 900 });
const stored = JSON.stringify([saved('old', 140), saved('done', 150)]);

function fresh() {
  let shelf!: typeof import('../lib/resume');
  jest.isolateModules(() => {
    jest.doMock('@react-native-async-storage/async-storage', () => AsyncStorage);
    shelf = require('../lib/resume');
  });
  return shelf;
}

afterEach(() => {
  jest.restoreAllMocks();
  jest.clearAllMocks();
});

it('waits for the same read and merges plays and removals during startup', async () => {
  let finish!: (value: string) => void;
  jest.spyOn(AsyncStorage, 'getItem').mockReturnValue(new Promise(resolve => { finish = resolve; }));
  const write = jest.spyOn(AsyncStorage, 'setItem').mockResolvedValue(undefined);
  const shelf = fresh();
  const first = shelf.loadResumeShelf();
  let ready = false;
  const second = shelf.loadResumeShelf().then(() => { ready = true; });
  shelf.saveResumePoint(saved('old', 0));
  shelf.saveResumePoint(saved('new', 65));
  shelf.clearResumePoint('done');
  await Promise.resolve();
  expect(ready).toBe(false);
  expect(write).not.toHaveBeenCalled();
  finish(stored);
  await Promise.all([first, second]);
  expect(shelf.resumeEntries().map(e => e.id)).toEqual(['new', 'old']);
  expect(JSON.parse(write.mock.calls[0][1])).toEqual(shelf.resumeEntries());
});

it('does not replace unread history and retries after a failed read', async () => {
  jest.spyOn(AsyncStorage, 'getItem').mockRejectedValueOnce(new Error('offline')).mockResolvedValue(stored);
  const write = jest.spyOn(AsyncStorage, 'setItem').mockResolvedValue(undefined);
  const shelf = fresh();
  await shelf.loadResumeShelf();
  shelf.saveResumePoint(saved('new', 72));
  await shelf.loadResumeShelf();
  expect(shelf.resumePosition('old')).toBe(140);
  expect(shelf.resumePosition('new')).toBe(72);
  expect(write).toHaveBeenCalledTimes(1);
});

it('does not let invalid playback numbers erase an existing position', async () => {
  jest.spyOn(AsyncStorage, 'getItem').mockResolvedValue(stored);
  const shelf = fresh();
  await shelf.loadResumeShelf();
  shelf.saveResumePoint(saved('old', NaN));
  expect(shelf.resumePosition('old')).toBe(140);
});

it('serializes writes and continues after a rejected write', async () => {
  jest.spyOn(AsyncStorage, 'getItem').mockResolvedValue(null);
  let reject!: (reason: Error) => void;
  const write = jest.spyOn(AsyncStorage, 'setItem')
    .mockImplementationOnce(() => new Promise<void>((_, fail) => { reject = fail; }))
    .mockResolvedValue(undefined);
  const shelf = fresh();
  await shelf.loadResumeShelf();
  shelf.saveResumePoint(saved('one', 42));
  await Promise.resolve();
  shelf.saveResumePoint(saved('one', 89));
  expect(write).toHaveBeenCalledTimes(1);
  reject(new Error('interrupted'));
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(write).toHaveBeenCalledTimes(2);
  expect(JSON.parse(write.mock.calls[1][1])[0].position).toBe(89);
});
