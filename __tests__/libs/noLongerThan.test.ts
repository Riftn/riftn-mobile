import { noLongerThan } from '../../libs/noLongerThan';

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it('hands back what the step answered, or how it failed', async () => {
  await expect(noLongerThan(1_000, Promise.resolve('done'))).resolves.toBe('done');
  await expect(noLongerThan(1_000, Promise.reject(new Error('no')))).rejects.toThrow('no');
  expect(jest.getTimerCount()).toBe(0);
});

it('moves on from a step that never answers', async () => {
  const done = jest.fn();
  void noLongerThan(1_000, new Promise(() => {})).then(done);
  await jest.advanceTimersByTimeAsync(999);
  expect(done).not.toHaveBeenCalled();
  await jest.advanceTimersByTimeAsync(1);
  expect(done).toHaveBeenCalledWith(undefined);
});
