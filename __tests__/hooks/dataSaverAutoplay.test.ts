import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook } from '@testing-library/react-native';

let mockReport: (state: unknown) => void;
jest.mock('@react-native-community/netinfo', () => ({
  __esModule: true,
  default: { addEventListener: (fn: (state: unknown) => void) => { mockReport = fn; } },
}));

import { setDataSaverPref, useDataSaver } from '../../hooks/useDataSaver';

const cellular = (cellularGeneration: string) => ({ type: 'cellular', details: { isConnectionExpensive: true, cellularGeneration } });

it('lets feed videos play on mobile data, and holds them for Data Saver or 2g', async () => {
  await AsyncStorage.clear();
  const { result } = renderHook(() => useDataSaver());
  await act(async () => {});
  act(() => mockReport(cellular('5g')));
  expect(result.current).toMatchObject({ holdAutoplay: false, liteMode: true });
  act(() => mockReport(cellular('2g')));
  expect(result.current.holdAutoplay).toBe(true);
  act(() => mockReport({ type: 'wifi', details: { isConnectionExpensive: false } }));
  expect(result.current).toMatchObject({ holdAutoplay: false, liteMode: false });
  act(() => setDataSaverPref('on'));
  expect(result.current.holdAutoplay).toBe(true);
});
