import React from 'react';
import { Text, View } from 'react-native';
import { act, create } from 'react-test-renderer';

// What a phone does: NativeWind hands a box to a component of its own, and
// ./plain.js sends a box with no class straight to React instead.
jest.mock('react-native-css-interop/jsx-runtime', () => {
  const react = jest.requireActual('react/jsx-runtime');
  const MockStyled = ({ mockType, ...rest }: any) => react.jsx(mockType, rest);
  const wrap = (fn: any) => (type: any, props: any, key: any) => type === 'View' ? fn(MockStyled, { ...props, mockType: type }, key) : fn(type, props, key);
  return { ...react, jsx: wrap(react.jsx), jsxs: wrap(react.jsxs) };
});
jest.mock('react-native-css-interop', () => ({ createInteropElement: jest.requireActual('react').createElement }));
jest.mock('react-native-css-interop/dist/runtime/native/styles', () => ({
  VariableContext: jest.requireActual('react').createContext(new Map([['--color-white', '11 11 13'], ['--color-black', '255 255 255']])),
  getStyle: (name: string) => (name === 'dark-surface' ? { n: [{ variables: [['--color-white', '255 255 255']] }] } : undefined),
  opaqueStyles: new WeakMap(),
}));
jest.mock('react-native', () => ({
  Text: 'Text', View: 'View', Pressable: 'Pressable', ScrollView: 'ScrollView', Modal: 'Modal', ImageBackground: 'ImageBackground',
  Platform: { OS: 'android' }, StyleSheet: { flatten: (s: unknown) => s },
}));

const { VariableContext } = require('react-native-css-interop/dist/runtime/native/styles');
const { setLightTone, tone, KeepDark } = require('../../libs/jsx/tone');

beforeEach(() => setLightTone(true));
afterEach(() => setLightTone(false));

let mounts = 0;
/** Counts how often it is built. */
const Pager = () => { React.useEffect(() => { mounts++; }, []); return null; };
beforeEach(() => { mounts = 0; });

it('keeps a page and all in it when its opening picture leaves', () => {
  // NativeWind hands a box over to one of its own components only while the box
  // has a class, so the class coming and going swaps the box itself.

  const { ImageBackground: Cover } = require('react-native');

  
  const fill = { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 };
  let seen: any;
  const Colours = () => { seen = { names: React.useContext(VariableContext), dark: React.useContext(KeepDark) }; return null; };
  const page = (cover: boolean) => {
    const [type, props] = tone(View, { style: { flex: 1 }, children: [cover ? React.createElement(Cover, { key: 'cover', source: {}, style: fill }) : null, React.createElement(Pager, { key: 'pager' }), React.createElement(Colours, { key: 'colours' })] });
    return React.createElement(type, props);
  };
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(page(true)); });
  // Over the picture the class colours and the inline ones are the dark theme's.
  expect(seen.names['--color-white']).toBe('255 255 255');
  expect(seen.names['--color-black']).toBe('255 255 255');
  expect(seen.dark).toBe(true);
  const box = tree.root.findByType(View as any);
  act(() => { tree.update(page(false)); });
  expect(tree.root.findByType(View as any)).toBe(box);
  expect(seen.names.get('--color-white')).toBe('11 11 13');
  expect(seen.dark).toBe(false);
  expect(mounts).toBe(1);
  act(() => tree.unmount());
});

it('keeps a field beside a line that comes and goes, and a row whose fill turns grey', () => {
  const form = (error: boolean, focused: boolean) => {
    const field = React.createElement(Pager, { key: 'field' });
    const [rowType, rowProps] = tone(View, { key: 'row', style: { backgroundColor: focused ? '#222222' : 'transparent' }, children: field });
    const [type, props] = tone(View, { children: [React.createElement(rowType, { ...rowProps, key: 'row' }), error ? React.createElement(Text, { key: 'error' }, 'Too short') : false] });
    return React.createElement(type, props);
  };
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(form(false, false)); });
  act(() => { tree.update(form(true, false)); });
  act(() => { tree.update(form(true, true)); });
  act(() => { tree.update(form(false, false)); });
  expect(mounts).toBe(1);
  act(() => tree.unmount());
  // Full from the start, then a line leaves.
  act(() => { tree = create(form(true, true)); });
  act(() => { tree.update(form(false, false)); });
  expect(mounts).toBe(2);
  act(() => tree.unmount());
});

it('turns a page surface dark in place', () => {
  const Name = () => { React.useEffect(() => { mounts++; }, []); return React.createElement(...tone(Text, { style: { color: '#fff' }, children: 'name' }) as [any, any]); };
  const header = (banner: boolean) => {
    const [type, props] = tone(View, { className: banner ? 'page-surface dark-surface' : 'page-surface', children: React.createElement(Name) });
    return React.createElement(type, props);
  };
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(header(false)); });
  const label = () => tree.root.findByType(Text as any).props.style;
  expect(label()).toEqual([{ color: '#fff' }, { color: 'hsla(0,0%,4.3%,1)' }]);
  act(() => { tree.update(header(true)); });
  expect(label()).toEqual({ color: '#fff' });
  expect(mounts).toBe(1);
  act(() => tree.unmount());
});

it('keeps a button and its picture when it is picked', () => {
  const { setControlMaterial, controlProps } = require('../../libs/jsx/controls');
  const wash = { backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', borderRadius: 12 };
  setControlMaterial({ surface: wash, foreground: '#FFFFFF', ownedSurfaces: [] });

  const chip = (picked: boolean) => {
    const [type, props] = tone(View, controlProps({
      onPress: () => {}, style: { backgroundColor: picked ? '#33ccff' : '#222222' },
      children: [React.createElement(Pager), React.createElement(Text, { style: { color: '#fff' } }, 'Ana')],
    }));
    return React.createElement(type, props);
  };
  const quiet = jest.spyOn(console, 'error').mockImplementation(() => {});
  try {
    let tree!: ReturnType<typeof create>;
    act(() => { tree = create(chip(false)); });
    act(() => { tree.update(chip(false)); });
    expect(mounts).toBe(1);
    act(() => { tree.update(chip(true)); });
    const afterPick = mounts;
    act(() => { tree.update(chip(false)); });
    act(() => { tree.update(chip(true)); });
    // The accent's own ink wraps the label once, the first time it is picked.
    expect(mounts).toBe(afterPick);
    act(() => tree.unmount());
  } finally {
    quiet.mockRestore();
    setControlMaterial(null);
  }
});
