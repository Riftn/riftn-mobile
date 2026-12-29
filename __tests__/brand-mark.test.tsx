import React from 'react';
import { create, act } from 'react-test-renderer';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native-css-interop', () => ({ createInteropElement: jest.requireActual('react').createElement }));
jest.mock('react-native', () => ({ Text: 'Text', View: 'View', Modal: 'Modal', ImageBackground: 'ImageBackground', StyleSheet: { flatten: (s: unknown) => s } }));
jest.mock('react-native-svg', () => ({ SvgXml: 'SvgXml' }));

const { setLightTone, KeepDark } = require('../libs/jsx/tone');
const { BrandMark } = require('../components/ui/BrandMark');

afterEach(() => setLightTone(false));

const drawn = (props: object) => {
  let tree: any;
  act(() => { tree = create(React.createElement(BrandMark, props as any)); });
  return tree.toJSON().props.xml as string;
};

it('draws every shape of the mark in the colour it was given', () => {
  const xml = drawn({ xml: '<svg fill="currentColor"><path stroke="currentColor"/></svg>', size: 18, color: '#9ca3af' });
  expect(xml).not.toContain('currentColor');
  expect(xml.match(/#9ca3af/g)).toHaveLength(2);
});

it('turns to dark ink on a light theme, so a social mark reads on white', () => {
  setLightTone(true);
  const xml = drawn({ xml: '<svg fill="currentColor"/>', size: 18, color: '#9ca3af' });
  expect(Number(/,([\d.]+)%,1\)"/.exec(xml)?.[1])).toBeLessThan(40);
});

it('stays as given on a dark panel in a light theme', () => {
  setLightTone(true);
  let tree: any;
  act(() => { tree = create(<KeepDark.Provider value><BrandMark xml='<svg fill="currentColor"/>' size={18} color="#9ca3af" /></KeepDark.Provider>); });
  expect(tree.toJSON().props.xml).toContain('#9ca3af');
});
