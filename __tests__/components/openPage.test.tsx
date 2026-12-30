import React from 'react';
import { act, create, ReactTestRenderer } from 'react-test-renderer';

let mockApp: any;
let mockRoom = false;
jest.mock('../../components/theme/CardFrost', () => ({ CardFrost: () => null, useCardFrost: () => false }));
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  Platform: { OS: 'android' },
  View: 'View', Text: 'Text', Pressable: 'Pressable', ScrollView: 'ScrollView',
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {}, hairlineWidth: 1 },
}));
jest.mock('expo-image', () => ({ Image: 'Image' }));
jest.mock('expo-linear-gradient', () => ({ LinearGradient: 'LinearGradient' }));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => mockApp }));

import { KitButton, PageSection, PageTabs } from '../../components/page/PageKit';
import { useFlatCards, useFlatStyles, useSolidTop } from '../../components/page/openPage';
import { useSearchFieldMaterial } from '../../hooks/useSearchFieldMaterial';
import { DarkRoom } from '../../libs/jsx/tone';

const flatten = (style: any): any => Array.isArray(style) ? Object.assign({}, ...style.map(flatten)) : style || {};
const system = { theme: 'system', themeChoice: 'system', isLight: false, isMinimal: false, skin: undefined, colors: { card: '#18181B' } };

function fills(node: React.ReactElement) {
  let tree!: ReactTestRenderer;
  act(() => { tree = create(<DarkRoom.Provider value={mockRoom}>{node}</DarkRoom.Provider>); });
  const views = tree.root.findAllByType('View' as any).map((view) => flatten(view.props.style).backgroundColor);
  act(() => tree.unmount());
  return views;
}
const button = <PageSection><KitButton label="Post" /></PageSection>;
const quiet = <PageSection><KitButton label="Details" variant="quiet" /></PageSection>;
const tabs = <PageTabs<string> value="a" onChange={() => {}} tabs={[{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }]} />;

beforeEach(() => { mockApp = system; mockRoom = false; });

it('draws side buttons and tabs without a box on dark System, and the main button solid', () => {
  expect(fills(button)).toContain('#FFFFFF');
  expect(fills(quiet)).not.toContain('#FFFFFF');
  // The chosen tab keeps only its 2pt underline.
  expect(fills(tabs)).toEqual(['transparent', '#FFFFFF', 'transparent']);
});

it('keeps the solid button in a sheet, where there is no page behind it', () => {
  expect(fills(<KitButton label="Send" />)).toContain('#FFFFFF');
});

it.each([
  ['System Light', { themeChoice: 'system-light', isLight: true }],
  ['Colourful', { themeChoice: 'colourful' }],
  ['Minimal', { theme: 'minimal', themeChoice: 'minimal', isMinimal: true }],
])('keeps boxes on %s', (_name, change) => {
  mockApp = { ...system, ...change };
  expect(fills(button)).toContain('#FFFFFF');
});

it('keeps boxes in a dark room', () => {
  mockRoom = true;
  expect(fills(button)).toContain('#FFFFFF');
});

function read<T>(hook: () => T): T {
  let value!: T;
  const Probe = () => { value = hook(); return null; };
  act(() => { create(<DarkRoom.Provider value={mockRoom}><Probe /></DarkRoom.Provider>); });
  return value;
}

it('gives a screen its open rows and icon tiles on dark System only', () => {
  const open = read(useFlatStyles);
  expect(open.row).toMatchObject({ backgroundColor: 'transparent', borderBottomWidth: 1, borderRadius: 0 });
  expect(open.tile).toMatchObject({ backgroundColor: 'transparent', borderWidth: 0 });
  mockApp = { ...system, themeChoice: 'system-light', isLight: true };
  expect(read(useFlatStyles)).toMatchObject({ row: undefined, flat: undefined, openRow: undefined, tile: undefined });
  mockApp = { ...system, theme: 'minimal', themeChoice: 'minimal', isMinimal: true };
  const minimal = read(useFlatStyles);
  expect(minimal.row).toMatchObject({ backgroundColor: 'transparent' });
  expect(minimal.tile).toBeUndefined();
});

it('takes the box off a card on light System too, and leaves a picture theme its glass', () => {
  expect(read(useFlatCards).flat).toMatchObject({ backgroundColor: 'transparent', borderWidth: 0 });
  mockApp = { ...system, themeChoice: 'system-light', isLight: true };
  expect(read(useFlatCards).flat).toMatchObject({ backgroundColor: 'transparent', borderWidth: 0 });
  expect(read(useFlatCards).row).toMatchObject({ backgroundColor: 'transparent', borderBottomWidth: 1 });
  mockApp = { ...system, theme: 'winter', themeChoice: 'winter', skin: { card: {} } };
  expect(read(useFlatCards)).toEqual({ row: undefined, flat: undefined });
});

it('draws a page search field as a line and leaves a sheet its field', () => {
  expect(read(() => useSearchFieldMaterial(true)).surface).toMatchObject({ backgroundColor: 'transparent', borderBottomWidth: 1 });
  expect(read(() => useSearchFieldMaterial()).surface.backgroundColor).not.toBe('transparent');
});

it('gives tops that content scrolls under a solid page colour on dark System and System Light only', () => {
  const pageColors = { background: '#000000' };
  mockApp = { ...system, pageColors };
  expect(read(useSolidTop)).toBe('#000000');
  mockApp = { ...system, themeChoice: 'system-light', isLight: true, pageColors };
  expect(read(useSolidTop)).toBe('hsla(0,0%,100%,1)');
  mockRoom = true;
  expect(read(useSolidTop)).toBeNull();
  mockRoom = false;
  for (const change of [{ themeChoice: 'colourful' }, { theme: 'scroller', themeChoice: 'scroller' }, { theme: 'cosmic', themeChoice: 'cosmic', skin: {} }]) {
    mockApp = { ...system, pageColors, ...change };
    expect(read(useSolidTop)).toBeNull();
  }
});
