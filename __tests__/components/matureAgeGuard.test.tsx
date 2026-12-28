import { renderHook, waitFor } from '@testing-library/react-native';
import { useMatureAgeGuard } from '../../components/Onboarding/MatureAgeHost';

const mockState: { user: Record<string, unknown> } = { user: {} };
const mockRead = jest.fn();
const mockOff = jest.fn();
const mockPatch = jest.fn();
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('../../App', () => ({ navigationRef: {} }));
jest.mock('../../components/Settings/MatureAgeSheet', () => () => null);
jest.mock('../../config/storefront', () => ({ MATURE_CONTENT_ENABLED: true }));
jest.mock('../../libs/onboarding-choices', () => ({ hasPendingMature: () => false, setPendingMature: jest.fn(), onboardingChoicesReady: Promise.resolve() }));
jest.mock('../../libs/feed-interests', () => ({ readAccountPrefs: (...args: unknown[]) => mockRead(...args) }));
jest.mock('../../hooks/useMatureContent', () => ({ useMatureContent: () => ({ turnOffMatureContent: mockOff }) }));
jest.mock('../../context/AuthContext', () => ({
  useUser: () => mockState.user,
  useAuthState: () => ({ isSignedIn: true, needsUsername: false }),
  useAuthActions: () => ({ patchUser: mockPatch }),
}));

const child = `${new Date().getFullYear() - 15}-01-01`;
beforeEach(() => jest.clearAllMocks());

it.each([{ showMatureContent: true }, { matureAgeAsk: true }])('switches it off for a saved birthday under 18: %o', async (user) => {
  mockState.user = { address: '0xABC', ...user };
  mockRead.mockResolvedValue({ birthDate: child });
  renderHook(() => useMatureAgeGuard());
  await waitFor(() => expect(mockPatch).toHaveBeenCalledWith({ matureAgeAsk: false }));
  expect(mockRead).toHaveBeenCalledWith('0xabc');
  expect(mockOff).toHaveBeenCalledTimes(1);
});

it.each([{ birthDate: '1990-05-21' }, {}])('leaves everyone else alone: %o', async (prefs) => {
  mockState.user = { address: '0xABC', showMatureContent: true, matureAgeAsk: true };
  mockRead.mockResolvedValue(prefs);
  renderHook(() => useMatureAgeGuard());
  await waitFor(() => expect(mockRead).toHaveBeenCalled());
  await Promise.resolve();
  expect(mockOff).not.toHaveBeenCalled();
});

it('does not look when mature content is off', () => {
  mockState.user = { address: '0xABC', showMatureContent: false };
  renderHook(() => useMatureAgeGuard());
  expect(mockRead).not.toHaveBeenCalled();
});
