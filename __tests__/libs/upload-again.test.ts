let mockOffline = false;
jest.mock('../../libs/network-online', () => ({ isOfflineNow: () => mockOffline }));

import { CONNECTION_LOST, sendAgainWhenLost } from '../../libs/upload-again';

const lost = () => Object.assign(new Error('Network error during upload'), { code: CONNECTION_LOST });

beforeEach(() => { jest.useFakeTimers(); mockOffline = false; });
afterEach(() => jest.useRealTimers());

it('sends again after a dropped connection', async () => {
  const send = jest.fn().mockRejectedValueOnce(lost()).mockResolvedValue('posted');
  const done = sendAgainWhenLost(send, () => false);
  await jest.advanceTimersByTimeAsync(3_000);
  await expect(done).resolves.toBe('posted');
  expect(send).toHaveBeenCalledTimes(2);
});

it('gives up after three more tries', async () => {
  const send = jest.fn().mockImplementation(async () => { throw lost(); });
  const done = expect(sendAgainWhenLost(send, () => false)).rejects.toThrow('Network error');
  await jest.advanceTimersByTimeAsync(31_000);
  await done;
  expect(send).toHaveBeenCalledTimes(4);
});

it('waits for the signal to come back', async () => {
  mockOffline = true;
  const send = jest.fn().mockRejectedValueOnce(lost()).mockResolvedValue('posted');
  const done = sendAgainWhenLost(send, () => false);
  await jest.advanceTimersByTimeAsync(30_000);
  expect(send).toHaveBeenCalledTimes(1);
  mockOffline = false;
  await jest.advanceTimersByTimeAsync(500);
  await expect(done).resolves.toBe('posted');
});

it('never repeats a refusal from the server', async () => {
  const send = jest.fn().mockRejectedValue(Object.assign(new Error('Too big'), { status: 413 }));
  await expect(sendAgainWhenLost(send, () => false)).rejects.toThrow('Too big');
  expect(send).toHaveBeenCalledTimes(1);
});

it('stops when the upload is cancelled', async () => {
  let cancelled = false;
  const send = jest.fn().mockImplementation(async () => { throw lost(); });
  const done = expect(sendAgainWhenLost(send, () => cancelled)).rejects.toThrow('Upload cancelled');
  await jest.advanceTimersByTimeAsync(1_000);
  cancelled = true;
  await jest.advanceTimersByTimeAsync(500);
  await done;
  expect(send).toHaveBeenCalledTimes(1);
});
