import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { act, create } from 'react-test-renderer';
import MenuFrost from '../../components/Home/MenuFrost';

jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', Image: 'Image',
  StyleSheet: { flatten: (s: unknown) => Array.isArray(s) ? Object.assign({}, ...s.flat()) : s },
}));
jest.mock('nativewind/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('../../libs/backdropFrost', () => ({ useBackdropFrost: () => null }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'LinearGradient' }));

const { setLightTone } = require('../../libs/jsx/tone');

afterEach(() => setLightTone(false));

it.each([true, false])('keeps the light menu behind ink labels after Scroller (blurred: %s)', blurred => {
  function menu(light: boolean) {
    setLightTone(light);
    return (
      <View>
        <MenuFrost kind={null} light={light} base={light ? '#FFFFFF' : '#000000'} blurred={blurred} />
        <Text style={{ color: '#FFFFFF' }}>Settings</Text>
      </View>
    );
  }
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(menu(false)); });
  act(() => { tree.update(menu(true)); });
  const glass = tree.root.findAllByType(View).find(node => node.props.testID === 'menu-glass')!;
  const wash = glass.findAllByType(View).find(node => node !== glass)!;
  expect(StyleSheet.flatten(wash.props.style).backgroundColor).toBe('rgba(248,250,255,0.76)');
  expect(StyleSheet.flatten(glass.props.style).backgroundColor).toBe(blurred ? 'transparent' : '#FFFFFF');
  expect(StyleSheet.flatten(tree.root.findByType(Text).props.style).color).toBe('hsla(0,0%,4.3%,1)');
  act(() => tree.unmount());
});
