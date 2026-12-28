import React from 'react';
import { render } from '@testing-library/react-native';
import StatusWord from '../../components/ui/StatusWord';

let mockLight = false;
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text',
  StyleSheet: { create: (styles: unknown) => styles, flatten: (styles: unknown) => styles },
}));
jest.mock('../../components/ui/Icon', () => ({ __esModule: true, default: 'Icon' }));
jest.mock('../../context/ThemeContext', () => ({ useOptionalIsLight: () => mockLight }));

const ink = (node: any) => Object.assign({}, ...[node.props.style].flat()).color;

beforeEach(() => { mockLight = false; });

it('only colours a state that needs care', () => {
  const screen = render(<><StatusWord>Paid</StatusWord><StatusWord tone="wait">Awaiting payment</StatusWord><StatusWord tone="bad">Rejected</StatusWord></>);
  expect(ink(screen.getByText('Paid'))).toBe('#A1A1AA');
  expect(ink(screen.getByText('Awaiting payment'))).toBe('#FCD34D');
  expect(ink(screen.getByText('Rejected'))).toBe('#FCA5A5');
});

it('uses darker words on light themes, where the pale ones cannot be read', () => {
  mockLight = true;
  const screen = render(<StatusWord tone="bad" icon="CircleAlert">Rejected</StatusWord>);
  expect(ink(screen.getByText('Rejected'))).toBe('#B91C1C');
  expect(screen.UNSAFE_getByType('Icon' as any).props.color).toBe('#B91C1C');
});
