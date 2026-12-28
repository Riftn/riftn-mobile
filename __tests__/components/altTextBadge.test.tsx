import React from 'react';
import { act, create } from 'react-test-renderer';
import AltTextBadge from '../../components/Home/AltTextBadge';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  Pressable: 'Pressable', Text: 'Text', StyleSheet: { create: (styles: unknown) => styles },
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

it('opens and puts away the description, and draws nothing without one', () => {
  let ui!: ReturnType<typeof create>;
  act(() => { ui = create(<AltTextBadge text=" Snow " />); });
  act(() => ui.root.findByProps({ accessibilityRole: 'button' }).props.onPress());
  expect(ui.root.findByProps({ children: 'Snow' }).props.style.color).toBe('#fff');
  act(() => ui.root.findByProps({ accessibilityRole: 'text' }).props.onPress());
  expect(ui.root.findAllByProps({ children: 'Snow' })).toHaveLength(0);
  act(() => ui.update(<AltTextBadge text=" " />));
  expect(ui.toJSON()).toBeNull();
  act(() => ui.unmount());
});
