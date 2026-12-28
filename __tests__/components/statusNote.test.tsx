import React from 'react';
import { render } from '@testing-library/react-native';
import StatusNote from '../../components/ui/StatusNote';

let mockLight = false;
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text',
  StyleSheet: { create: (styles: unknown) => styles, flatten: (styles: unknown) => styles },
}));
jest.mock('../../components/ui/Icon', () => ({ __esModule: true, default: 'Icon' }));
jest.mock('../../context/ThemeContext', () => ({ useOptionalIsLight: () => mockLight }));

const colour = (screen: ReturnType<typeof render>) => screen.UNSAFE_getByType('Icon' as any).props.color;

beforeEach(() => { mockLight = false; });

it('shows the title and the words, and is read out when it matters', () => {
  const screen = render(<StatusNote alert title="Keep this safe">Anyone with these words can open your wallet.</StatusNote>);
  expect(screen.getByText('Keep this safe')).toBeTruthy();
  expect(screen.getByText('Anyone with these words can open your wallet.')).toBeTruthy();
  expect(screen.UNSAFE_getAllByType('View' as any)[0].props.accessibilityRole).toBe('alert');
});

it('uses darker marks on light themes, where the pale ones cannot be read', () => {
  const dark = render(<StatusNote tone="error">That did not go through</StatusNote>);
  expect(colour(dark)).toBe('#F87171');
  mockLight = true;
  const light = render(<StatusNote tone="error">That did not go through</StatusNote>);
  expect(colour(light)).toBe('#B91C1C');
});
