jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native-reanimated', () => ({ __esModule: true, default: {}, Easing: {} }));
jest.mock('../../components/UserProfile/ProfileSurface', () => ({ PROFILE_CLOSE_MS: 120 }));
import { backCurve } from '../../components/UserProfile/UnderProfile';

it('is fully back when the profile is gone, with a short head start for its words', () => {
  expect(backCurve(0)).toBe(0);
  expect(backCurve(0.2)).toBe(0);
  expect(backCurve(0.6)).toBeCloseTo(0.75);
  expect(backCurve(1)).toBe(1);
});
