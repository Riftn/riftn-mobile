import React from 'react';
import { act, render } from '@testing-library/react-native';

const mockCustom = jest.fn();
const mockStore = new Map<string, boolean>();
let mockReduced = true;
jest.mock('sonner-native', () => ({ toast: { custom: (...a: unknown[]) => mockCustom(...a), dismiss: jest.fn() } }));
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ Platform: { OS: 'ios' }, StyleSheet: { flatten: (style: unknown) => style } }));
jest.mock('react-native-reanimated', () => ({ useReducedMotion: () => mockReduced }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
const mockCard: { props?: { onActionPress: () => void } } = {};
jest.mock('../../components/ui/GlassToast', () => ({ __esModule: true, default: (props: any) => { mockCard.props = props; return null; } }));
jest.mock('../../components/NewYear/useNewYear', () => ({ useNewYear: () => true }));
jest.mock('../../hooks/useScreenActivity', () => ({
  useActiveScreenEffect: (effect: () => void, deps: unknown[]) => require('react').useEffect(effect, deps),
}));
jest.mock('../../libs/bootReveal', () => ({ bootRevealed: true }));
jest.mock('../../libs/deviceTier', () => ({ isLowEndDevice: () => false }));
jest.mock('../../libs/skia', () => ({ HAS_SKIA: true }));
jest.mock('../../libs/storage', () => ({
  storage: { getBoolean: (k: string) => mockStore.get(k), set: (k: string, v: boolean) => { mockStore.set(k, v); } },
}));

import NewYearMotionToast from '../../components/NewYear/NewYearMotionToast';
import { newYearMotionOn } from '../../libs/newYearMotion';

beforeEach(() => {
  jest.useFakeTimers();
  mockCustom.mockClear();
  mockStore.clear();
  mockReduced = true;
});
afterEach(() => jest.useRealTimers());
const open = () => {
  const view = render(<NewYearMotionToast />);
  act(() => { jest.advanceTimersByTime(5_000); });
  view.unmount();
};

it('asks once, and one tap lets the fireworks move', () => {
  open();
  open();
  expect(mockCustom).toHaveBeenCalledTimes(1);
  render(mockCustom.mock.calls[0][0]);
  expect(newYearMotionOn()).toBe(false);
  act(() => mockCard.props!.onActionPress());
  expect(newYearMotionOn()).toBe(true);
});

it('says nothing on a phone that already shows them moving', () => {
  mockReduced = false;
  open();
  expect(mockCustom).not.toHaveBeenCalled();
});
