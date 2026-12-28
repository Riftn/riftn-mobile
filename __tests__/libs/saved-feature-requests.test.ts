import { act, renderHook } from '@testing-library/react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSavedFeatureRequests } from '../../libs/saved-feature-requests';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(), setItem: jest.fn(),
}));

it('keeps pending saves and removals through a failed read and writes snapshots in order', async () => {
  const get = jest.mocked(AsyncStorage.getItem);
  const set = jest.mocked(AsyncStorage.setItem);
  let fail!: (error: Error) => void;
  let finish!: () => void;
  get.mockReturnValueOnce(new Promise((_, reject) => { fail = reject; }))
    .mockResolvedValueOnce('["old","removed","a"]');
  set.mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve; }))
    .mockResolvedValue(undefined);
  const { result } = renderHook(useSavedFeatureRequests);
  const { toggle, retryLoad } = result.current;
  act(() => {
    toggle('a');
    toggle('removed');
    toggle('b');
    toggle('removed');
  });
  expect(set).not.toHaveBeenCalled();
  await act(async () => { fail(new Error('read failed')); });
  expect(result.current.loadState).toBe('error');
  expect(set).not.toHaveBeenCalled();
  await act(async () => { retryLoad(); });
  expect(result.current.savedIds).toEqual(['b', 'a', 'old']);
  expect(set).toHaveBeenCalledWith('riftn.build.saved', '["b","a","old"]');
  await act(async () => { toggle('old'); toggle('c'); });
  expect(set).toHaveBeenCalledTimes(1);
  await act(async () => { finish(); });
  expect(result.current.savedIds).toEqual(['c', 'b', 'a']);
  expect(set).toHaveBeenLastCalledWith('riftn.build.saved', '["c","b","a"]');
});
