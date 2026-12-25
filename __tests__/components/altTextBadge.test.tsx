import React from 'react';
import { act, create } from 'react-test-renderer';
import AltTextBadge from '../../components/Home/AltTextBadge';
import { CardFrost } from '../../components/theme/CardFrost';

let mockTheme = 'winter';
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  Pressable: 'Pressable', Text: 'Text', StyleSheet: { create: (styles: unknown) => styles },
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ theme: mockTheme }) }));
jest.mock('../../components/theme/CardFrost', () => ({ CardFrost: () => null }));

it('frosts the Winter ALT button and open description only', () => {
  let ui!: ReturnType<typeof create>;
  act(() => { ui = create(<AltTextBadge text=" Snow " />); });
  const frost = () => ui.root.findAllByType(CardFrost);
  expect(frost()).toHaveLength(1);
  act(() => ui.root.findByProps({ accessibilityRole: 'button' }).props.onPress());
  expect(frost().map(layer => layer.props.radius)).toEqual([6, 10]);
  expect(ui.root.findByProps({ children: 'Snow' }).props.style.color).toBe('#fff');
  act(() => ui.root.findByProps({ accessibilityRole: 'text' }).props.onPress());
  expect(frost()).toHaveLength(1);
  mockTheme = 'system';
  act(() => ui.update(<AltTextBadge text="Snow" />));
  expect(frost()).toHaveLength(0);
  act(() => ui.update(<AltTextBadge text=" " />));
  expect(ui.toJSON()).toBeNull();
  act(() => ui.unmount());
});
