import { renderHook } from '@testing-library/react-native';
import { useMatureCovered } from '../../components/Home/MatureTileCover';
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));

const mockState = { user: null as null | { showMatureContent: boolean }, warn: false, store: true };
jest.mock('../../context/AuthContext', () => ({ useUser: () => mockState.user }));
jest.mock('../../hooks/useAppPrefs', () => ({ useAppPrefs: () => ({ matureWarning: mockState.warn }) }));
jest.mock('../../config/storefront', () => ({ get MATURE_CONTENT_ENABLED() { return mockState.store; } }));
jest.mock('../../components/ui/Icon', () => ({ __esModule: true, default: () => null }));

const covered = (rating?: string) => renderHook(() => useMatureCovered(rating)).result.current;

beforeEach(() => { mockState.user = null; mockState.warn = false; mockState.store = true; });

it('covers a marked tile for anyone who has not allowed mature content', () => {
  expect(covered('mature')).toBe(true);
  mockState.user = { showMatureContent: false };
  expect(covered('mature')).toBe(true);
  expect(covered('safe')).toBe(false);
  expect(covered(undefined)).toBe(false);
});

it('opens it for people who allow it, unless they asked for a warning', () => {
  mockState.user = { showMatureContent: true };
  expect(covered('mature')).toBe(false);
  mockState.warn = true;
  expect(covered('mature')).toBe(true);
});

it('always covers in the store build', () => {
  mockState.user = { showMatureContent: true };
  mockState.store = false;
  expect(covered('mature')).toBe(true);
});
