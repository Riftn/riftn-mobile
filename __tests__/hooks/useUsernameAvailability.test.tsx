import React from 'react';
import { act, create } from 'react-test-renderer';
import { useUsernameAvailability } from '../../hooks/useUsernameAvailability';

const mockCheck = jest.fn();
jest.mock('dehub-jsx/jsx-runtime', () => require('react/jsx-runtime'));
jest.mock('../../services/auth.service', () => ({ AuthService: { checkUsernameAvailability: (name: string) => mockCheck(name) } }));

let state!: ReturnType<typeof useUsernameAvailability>;
function Screen({ name }: { name: string }) { state = useUsernameAvailability(name); return null; }
const wait = (ms: number) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });
let root: ReturnType<typeof create>;

beforeEach(() => { jest.useFakeTimers(); mockCheck.mockReset(); });
afterEach(async () => { await act(async () => root.unmount()); jest.useRealTimers(); });
const show = (name: string) => act(async () => { root = create(<Screen name={name} />); });

it('asks again by itself after a failed lookup, until there is an answer', async () => {
  mockCheck.mockResolvedValueOnce({ available: false, failed: true }).mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ available: true });
  await show('nightowl');
  await wait(450);
  expect(state).toMatchObject({ failed: true, available: null, checking: false });
  await wait(4_000);
  expect(state.failed).toBe(true);
  await wait(8_000);
  expect(state).toMatchObject({ failed: false, available: true });
  await wait(60_000);
  expect(mockCheck).toHaveBeenCalledTimes(3);
});

it('asks at once when tapped, and says why a name is taken', async () => {
  mockCheck.mockResolvedValueOnce({ available: false, failed: true }).mockResolvedValue({ available: false, message: 'Taken' });
  await show('nightowl');
  await wait(450);
  await act(async () => state.retry());
  await wait(450);
  expect(state).toMatchObject({ failed: false, available: false, message: 'Taken' });
});

it('drops the old name when another is typed', async () => {
  mockCheck.mockResolvedValue({ available: false, failed: true });
  await show('nightowl');
  await wait(450);
  await act(async () => root.update(<Screen name="" />));
  await wait(60_000);
  expect(mockCheck).toHaveBeenCalledTimes(1);
  expect(state.failed).toBe(false);
});
