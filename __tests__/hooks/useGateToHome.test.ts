import { renderHook } from '@testing-library/react-native';

const order: string[] = [];
const mockNavigation = { canGoBack: () => true, popToTop: () => { order.push('home'); }, replace: jest.fn(), reset: jest.fn() };
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNavigation,
  useRoute: () => ({ name: 'Dpay', params: { initialTab: 'buy' } }),
  useFocusEffect: (effect: () => void) => jest.requireActual('react').useEffect(effect, [effect]),
}));
let mockAuth = { isBootLoading: false };
jest.mock('../../context/AuthContext', () => ({
  useAuthState: () => mockAuth,
  useAuthActions: () => ({ requireAuth: () => { order.push('sign in'); } }),
}));
import { useGateToHome } from '../../hooks/useGateToHome';

beforeEach(() => { order.length = 0; mockAuth = { isBootLoading: false }; });

describe('a signed-in page opened signed out', () => {
  // Going home pops everything above it, so a sign-in page opened first went too.
  it('goes home first, then opens sign in over it', () => {
    renderHook(() => useGateToHome(false));
    expect(order).toEqual(['home', 'sign in']);
  });
  it('waits while the session is still being read', () => {
    mockAuth = { isBootLoading: true };
    renderHook(() => useGateToHome(false));
    expect(order).toEqual([]);
  });
  it('leaves a signed-in person where they are', () => {
    renderHook(() => useGateToHome(true));
    expect(order).toEqual([]);
  });
});
