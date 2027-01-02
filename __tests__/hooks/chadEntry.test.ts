import { act, renderHook } from '@testing-library/react-native';
import { launchChad } from '../../services/games.service';
import { useChadEntry } from '../../hooks/useChadEntry';

jest.mock('../../services/games.service', () => ({ launchChad: jest.fn() }));
const launch = jest.mocked(launchChad);

it('skips other games and denies signed-out players without a lookup', () => {
  expect(renderHook(() => useChadEntry(false, 'a')).result.current.allowed).toBe(true);
  expect(renderHook(() => useChadEntry(true, null)).result.current.allowed).toBe(false);
  expect(launch).not.toHaveBeenCalled();
});

it('drops access on a wallet switch and rejects a missing or malformed ticket', async () => {
  launch.mockResolvedValueOnce({ ticket: 'a'.repeat(64) })
    .mockResolvedValueOnce({ ticket: null }).mockResolvedValueOnce({ ticket: 'bad' });
  const hook = renderHook((owner: string) => useChadEntry(true, owner), { initialProps: 'a' });
  await act(async () => {});
  expect(hook.result.current.allowed).toBe(true);
  hook.rerender('b');
  expect(hook.result.current.allowed).toBe(false);
  await act(async () => {});
  expect(hook.result.current.ticket).toBeNull();
  await act(async () => { hook.result.current.retry(); });
  expect(hook.result.current.error).toBe(true);
  expect(hook.result.current.allowed).toBe(false);
});
