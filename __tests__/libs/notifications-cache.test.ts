jest.mock('../../services/user.service', () => ({ getNotifications: jest.fn() }));
jest.mock('../../libs/custom-notifications', () => ({ fetchCustomNotifications: jest.fn(), countCustomUnread: jest.fn() }));
jest.mock('../../libs/api.client', () => ({ apiClient: { get: jest.fn() } }));

import { getNotifications } from '../../services/user.service';
import { countCustomUnread, fetchCustomNotifications } from '../../libs/custom-notifications';
import { apiClient } from '../../libs/api.client';
import {
  __resetNotificationsCache,
  applyMarkedAllRead,
  invalidateNotificationSnapshot,
  markAllReadSettled,
  mergeFirstPage,
  noteMarkedAllRead,
  prefetchNotifications,
  unreadTotal,
  readNotificationSnapshot,
  writeNotificationSnapshot,
} from '../../libs/notifications-cache';

const row = (id: string, createdAt: string) => ({ _id: id, createdAt } as any);

beforeEach(() => {
  __resetNotificationsCache();
  jest.clearAllMocks();
});

it('merges custom rows newest first and leaves the API page alone without them', () => {
  const api = [row('a', '2026-01-03'), row('b', '2026-01-01')];
  expect(mergeFirstPage(api, [])).toBe(api);
  expect(mergeFirstPage(api, [row('c', '2026-01-02')]).map((n) => n._id)).toEqual(['a', 'c', 'b']);
});

it('keeps the list per account, case-insensitively', () => {
  writeNotificationSnapshot('0xABC', [row('a', '2026-01-01')], []);
  expect(readNotificationSnapshot('0xabc')?.notifications[0]._id).toBe('a');
  expect(readNotificationSnapshot('0xdef')).toBeNull();
  expect(readNotificationSnapshot(null)).toBeNull();
});

it('keeps unsaved rows separate when accounts switch before the disk timer', () => {
  writeNotificationSnapshot('0xABC', [row('a', '2026-01-01')], []);
  writeNotificationSnapshot('0xDEF', [row('b', '2026-01-02')], []);
  expect(readNotificationSnapshot('0xabc')?.notifications[0]._id).toBe('a');
  invalidateNotificationSnapshot('0xABC');
  expect(readNotificationSnapshot('0xabc')).toBeNull();
  expect(readNotificationSnapshot('0xdef')?.notifications[0]._id).toBe('b');
});

it('uses the server total plus custom rows even when there are more than 100 unread', async () => {
  (apiClient.get as jest.Mock).mockResolvedValueOnce({ total: 145 });
  (countCustomUnread as jest.Mock).mockResolvedValueOnce(4);
  await expect(unreadTotal('0xabc')).resolves.toBe(149);
  expect(getNotifications).not.toHaveBeenCalled();
});

it('ignores a late count from the same wallet without discarding other accounts', async () => {
  let finish!: (value: { total: number }) => void;
  (apiClient.get as jest.Mock)
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }))
    .mockResolvedValueOnce({ total: 7 })
    .mockResolvedValueOnce({ total: 2 });
  (countCustomUnread as jest.Mock).mockResolvedValue(0);
  const first = unreadTotal('0xabc');
  await Promise.resolve();
  const other = unreadTotal('0xdef');
  await expect(unreadTotal('0xABC')).resolves.toBe(2);
  await expect(other).resolves.toBe(7);
  finish({ total: 100 });
  await expect(first).resolves.toBeNull();
});

it('rejects a missing total instead of clearing a badge', async () => {
  (apiClient.get as jest.Mock).mockResolvedValueOnce({});
  (countCustomUnread as jest.Mock).mockResolvedValueOnce(0);
  await expect(unreadTotal('0xabc')).rejects.toThrow('Missing unread total');
});

it('shares one warm-up fetch between callers and stores what it got', async () => {
  (getNotifications as jest.Mock).mockResolvedValue({ result: [row('a', '2026-01-01')], nextCursor: 'page-two' });
  (fetchCustomNotifications as jest.Mock).mockResolvedValue([row('custom_x', '2026-01-02')]);
  const first = prefetchNotifications('0xabc');
  const second = prefetchNotifications('0xabc');
  expect(second).toBe(first);
  await expect(first).resolves.toMatchObject({ nextCursor: 'page-two' });
  expect(getNotifications).toHaveBeenCalledWith(expect.objectContaining({ cursor: 'start' }));
  expect(getNotifications).toHaveBeenCalledTimes(1);
  expect(readNotificationSnapshot('0xabc')?.notifications.map((n) => n._id)).toEqual(['custom_x', 'a']);
  // Fresh snapshot: a second warm-up right after is skipped.
  await prefetchNotifications('0xabc');
  expect(getNotifications).toHaveBeenCalledTimes(1);
});

it('cannot restore a cleared snapshot from a warm-up already in flight', async () => {
  let finish!: (value: unknown) => void;
  (getNotifications as jest.Mock).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  (fetchCustomNotifications as jest.Mock).mockResolvedValue([]);
  writeNotificationSnapshot('0xabc', [row('old', '2026-01-01')], []);
  const warming = prefetchNotifications('0xabc', { force: true });
  await Promise.resolve();
  invalidateNotificationSnapshot('0xABC');
  finish({ result: [row('old', '2026-01-01')] });
  expect(await warming).toBeNull();
  expect(readNotificationSnapshot('0xabc')).toBeNull();
});

describe('mark all as read', () => {
  const unread = (id: string, createdAt: string) => ({ _id: id, createdAt, read: false } as any);

  it('keeps every row up to the newest on screen read, even when a stale answer lands', () => {
    noteMarkedAllRead('0xabc', [unread('a', '2026-01-02'), unread('b', '2026-01-01')], null);
    const stale = [unread('new', '2026-01-03'), unread('a', '2026-01-02'), unread('b', '2026-01-01')];
    expect(applyMarkedAllRead('0xabc', stale).map((n) => n.read)).toEqual([false, true, true]);
    // Other accounts are untouched.
    expect(applyMarkedAllRead('0xdef', stale)).toBe(stale);
  });

  it('makes the warm-up wait for the writes before asking', async () => {
    let finish!: () => void;
    const writes = new Promise<void>((resolve) => { finish = resolve; });
    noteMarkedAllRead('0xabc', [unread('a', '2026-01-02')], writes);
    (getNotifications as jest.Mock).mockResolvedValue({ result: [unread('a', '2026-01-02')] });
    (fetchCustomNotifications as jest.Mock).mockResolvedValue([]);
    const warm = prefetchNotifications('0xabc', { force: true });
    await Promise.resolve();
    expect(getNotifications).not.toHaveBeenCalled();
    finish();
    const page = await warm;
    expect(getNotifications).toHaveBeenCalledTimes(1);
    expect(page?.api[0].read).toBe(true);
    expect(markAllReadSettled('0xabc')).toBeNull();
  });

  it('marks the saved list read so a reopen does not paint old counts', () => {
    writeNotificationSnapshot('0xabc', [unread('a', '2026-01-02')], [unread('a', '2026-01-02')]);
    noteMarkedAllRead('0xabc', [unread('a', '2026-01-02')], null);
    expect(readNotificationSnapshot('0xabc')?.countsSource[0].read).toBe(true);
  });
});

it('keeps confirmed ids read past the next poll without hiding a new row stamped at the same time', () => {
  jest.useFakeTimers();
  try {
    const old = { ...row('a', '2026-01-02'), read: false };
    const next = { ...old, _id: 'new' };
    noteMarkedAllRead('A', [old], null);
    const updated = { ...old, aggregatedCount: 2 };
    expect(applyMarkedAllRead('a', [old, next, updated]).map(n => n.read)).toEqual([true, false, false]);
    jest.advanceTimersByTime(301_000);
    noteMarkedAllRead('B', [next], null);
    expect(applyMarkedAllRead('a', [old, next]).map(n => n.read)).toEqual([true, false]);
    expect(applyMarkedAllRead('B', [old, next]).map(n => n.read)).toEqual([false, true]);
  } finally {
    jest.useRealTimers();
  }
});

it('does not save a failed write as read', async () => {
  const item = { ...row('a', '2026-01-01'), read: false };
  writeNotificationSnapshot('a', [item], [item]);
  noteMarkedAllRead('a', [item], Promise.reject(new Error('offline')));
  await markAllReadSettled('a');
  expect(applyMarkedAllRead('a', [item])[0].read).toBe(false);
  expect(readNotificationSnapshot('a')?.countsSource[0].read).toBe(false);
});

it('keeps only successful rows read when one of the two sources fails', async () => {
  const api = { ...row('a', '2026-01-01'), read: false };
  const custom = { ...api, _id: 'custom_1' };
  noteMarkedAllRead('A', [api], Promise.resolve());
  noteMarkedAllRead('A', [custom], Promise.reject(new Error('offline')));
  await markAllReadSettled('a');
  expect(applyMarkedAllRead('a', [api, custom]).map(n => n.read)).toEqual([true, false]);
});
