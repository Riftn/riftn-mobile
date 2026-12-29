import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

const mockApi = { getNotificationKeeps: jest.fn(), saveNotificationKeep: jest.fn(), finishNotificationKeep: jest.fn() };
const mockRead = jest.fn();
const mockById = jest.fn();
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-i18next', () => {
  const t = (_key: string, fallback: string) => fallback;
  return { useTranslation: () => ({ t }) };
});
jest.mock('../../services/notification-keeps.service', () => ({
  getNotificationKeeps: () => mockApi.getNotificationKeeps(),
  saveNotificationKeep: (change: unknown) => mockApi.saveNotificationKeep(change),
  finishNotificationKeep: (id: string) => mockApi.finishNotificationKeep(id),
}));
jest.mock('../../services/user.service', () => ({ markNotificationAsRead: (id: string) => mockRead(id) }));
jest.mock('../../libs/custom-notifications', () => ({
  isCustomNotificationId: (id: string) => id.startsWith('custom_'),
  fetchCustomNotificationsById: (wallet: string, ids: string[]) => mockById(wallet, ids),
}));
jest.mock('../../libs/toast', () => ({ toastError: jest.fn() }));

import { useNotificationKeeps } from '../../hooks/useNotificationKeeps';

const row = (id: string) => ({ _id: id, read: true, type: 'system' }) as never;
const keep = (id: string, extra = {}) => ({
  id, ids: [id], kept: false, remindAt: null, remindedAt: null, alert: false, createdAt: '2026-01-01', ...extra,
});

let client: QueryClient;
const mount = async (ready = true) => {
  client = new QueryClient({ defaultOptions: { queries: { retryDelay: 0, gcTime: Infinity } } });
  const wrapper = ({ children }: { children: React.ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const view = renderHook(() => useNotificationKeeps('0xA'), { wrapper });
  await waitFor(() => expect(view.result.current.settled).toBe(true));
  expect(view.result.current.ready).toBe(ready);
  return view;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockById.mockResolvedValue([]);
  mockRead.mockResolvedValue({});
  mockApi.saveNotificationKeep.mockResolvedValue({ item: null });
  mockApi.finishNotificationKeep.mockResolvedValue({ done: true });
});
afterEach(() => client.clear());

it('joins rows from both stores and drops entries whose rows are gone', async () => {
  mockApi.getNotificationKeeps.mockResolvedValue({
    items: [keep('a', { kept: true }), keep('custom_b', { kept: true }), keep('gone', { kept: true })], rows: [row('a')],
  });
  mockById.mockResolvedValue([row('custom_b')]);
  const { result, unmount } = await mount();
  expect(mockById).toHaveBeenCalledWith('0xA', ['custom_b']);
  expect(result.current.keeps?.map((entry) => entry.id)).toEqual(['a', 'custom_b']);
  unmount();
});

it('a reminder on a kept row leaves it kept, and cancelling one on its own removes the entry', async () => {
  mockApi.getNotificationKeeps.mockResolvedValue({ items: [keep('a', { kept: true })], rows: [row('a')] });
  const { result, unmount } = await mount();
  mockApi.saveNotificationKeep.mockReturnValue(new Promise(() => {}));
  const at = new Date(Date.now() + 3_600_000);

  act(() => { void result.current.save({ row: row('a'), keep: result.current.keeps![0], label: 'Hello' }, { remindAt: at }); });
  await waitFor(() => expect(result.current.keeps![0]).toMatchObject({ kept: true, remindAt: at.toISOString() }));
  expect(mockApi.saveNotificationKeep).toHaveBeenCalledWith(expect.objectContaining({ id: 'a', remindAt: at.toISOString(), label: 'Hello' }));

  act(() => { void result.current.save({ row: row('b') }, { remindAt: at }); });
  await waitFor(() => expect(result.current.keeps?.map((entry) => entry.id)).toEqual(['b', 'a']));
  act(() => { void result.current.save({ row: row('b'), keep: result.current.keeps![0] }, { remindAt: null }); });
  await waitFor(() => expect(result.current.keeps?.map((entry) => entry.id)).toEqual(['a']));
  unmount();
});

it('puts the row back when the write fails', async () => {
  mockApi.getNotificationKeeps.mockResolvedValue({ items: [keep('a', { kept: true })], rows: [row('a')] });
  const { result, unmount } = await mount();
  mockApi.finishNotificationKeep.mockRejectedValue(new Error('offline'));
  let ok: boolean | undefined;
  await act(async () => { ok = await result.current.finish('a'); });
  expect(ok).toBe(false);
  expect(result.current.keeps?.map((entry) => entry.id)).toEqual(['a']);
  unmount();
});

it('counts a reminder as seen once, and only when it had gone off', async () => {
  mockApi.getNotificationKeeps.mockResolvedValue({
    items: [keep('a', { remindedAt: '2026-01-02', alert: true }), keep('b', { kept: true })], rows: [row('a'), row('b')],
  });
  const { result, unmount } = await mount();
  mockApi.getNotificationKeeps.mockReturnValue(new Promise(() => {}));
  await act(async () => { result.current.seen('b'); result.current.seen('a'); result.current.seen('a'); });
  await waitFor(() => expect(result.current.keeps?.[0]).toMatchObject({ id: 'a', alert: false, remindedAt: '2026-01-02' }));
  expect(mockRead).toHaveBeenCalledTimes(1);
  unmount();
});

it('is not ready against a server without it, so nothing is offered', async () => {
  mockApi.getNotificationKeeps.mockRejectedValue(new Error('404'));
  const { unmount } = await mount(false);
  unmount();
});
