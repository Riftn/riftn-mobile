import { act, renderHook } from '@testing-library/react-native';
import { useMatureGate } from '../../components/Home/MatureContentGate';
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));

const mockState = { show: true, warn: false };
jest.mock('../../hooks/useMatureContent', () => ({ useMatureContent: () => ({ showMatureContent: mockState.show }) }));
jest.mock('../../hooks/useAppPrefs', () => ({ useAppPrefs: () => ({ matureWarning: mockState.warn }) }));
jest.mock('../../config/storefront', () => ({ MATURE_CONTENT_ENABLED: true }));
jest.mock('../../components/ui/Icon', () => () => null);

beforeEach(() => { mockState.show = true; mockState.warn = false; });

it('covers mature posts for people who allow them only when they ask for a warning', () => {
  expect(renderHook(() => useMatureGate('mature', 'a')).result.current.isGated).toBe(false);
  mockState.warn = true;
  const { result } = renderHook(() => useMatureGate('mature', 'a'));
  expect(result.current.isGated).toBe(true);
  act(() => result.current.reveal());
  expect(result.current.isGated).toBe(false);
  expect(renderHook(() => useMatureGate('safe', 'b')).result.current.isGated).toBe(false);
});

it('stays covered without Show Mature Content', () => {
  mockState.show = false;
  expect(renderHook(() => useMatureGate('mature', 'a')).result.current.isGated).toBe(true);
});
