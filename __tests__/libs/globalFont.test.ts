// The real styling runtime needs a device; what is under test is whose `jsx` is called.
jest.mock('react-native-css-interop/jsx-runtime', () => {
  const real = jest.requireActual('react/jsx-runtime');
  return { Fragment: real.Fragment, jsx: real.jsx, jsxs: real.jsxs };
});

jest.mock('react-native', () => ({
  Text: 'Text',
  TextInput: 'TextInput',
  Platform: { OS: 'android' },
  StyleSheet: { create: (styles: unknown) => styles, flatten: (style: unknown) => style },
}));

import { Text } from 'react-native';

type Style = { fontFamily?: string } | undefined;
const family = (element: { props: { style?: Style | Style[] } }) => (
  [element.props.style].flat(3).reduce<string | undefined>((found, style) => (style as Style)?.fontFamily ?? found, undefined)
);

describe('app typeface', () => {
  // A release build loads the app's JSX runtime from a dependency before
  // index.ts puts the font on it.
  it('reaches text even when the JSX runtime was loaded first', () => {
    const { jsx, jsxs } = require('dehub-jsx/jsx-runtime');
    require('../../libs/globalFont');
    expect(family(jsx(Text, { children: 'plain' }))).toBe('Manrope_400Regular');
    expect(family(jsx(Text, { className: 'font-bold', children: 'bold' }))).toBe('Manrope_700Bold');
    expect(family(jsxs(Text, { style: { fontWeight: '600' }, children: ['a', 'b'] }))).toBe('Manrope_600SemiBold');
    expect(family(jsx(Text, { style: { fontFamily: 'monospace' }, children: 'own' }))).toBe('monospace');
  });
});
