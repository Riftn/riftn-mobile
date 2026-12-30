import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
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
import { useFlatCards, useFlatStyles, useOpenPage, useSolidTop } from '../../components/page/openPage';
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

const legacy = [system, { ...system, themeChoice: 'system-light', isLight: true }];

it('keeps individual screens and shared controls from choosing a dark-only page layout', () => {
  const root = join(__dirname, '../..');
  const exceptions: string[] = [];
  for (const dir of ['screens', 'components', 'navigation', 'hooks', 'theme', 'context', 'libs']) {
    for (const name of readdirSync(join(root, dir), { recursive: true })) {
      if (!/\.[jt]sx?$/.test(name) || /\.(test|spec)\./.test(name)) continue;
      const path = join(dir, name);
      const source = readFileSync(join(root, path), 'utf8');
      if (!source.includes('themeChoice')) continue;
      // Colour choices are independent. Check the decisions that add or remove a surface.
      const decisions = source.match(/\b(?:return|(?:const|let)\s+(?:page|pill|open|flat|flatHeader|openPage|legacy|showTabs|showPill)\s*=)\s*[^;{}]+;/g) ?? [];
      for (const decision of decisions) {
        if (!/themeChoice\s*[!=]==?\s*(?:['"]system(?:-light)?['"]|SYSTEM_LIGHT)/.test(decision)) continue;
        if (/['"]system['"]/.test(decision) && /['"]system-light['"]|SYSTEM_LIGHT/.test(decision)) continue;
        if (/pageColors\.background|LIGHT_PAGE_FILL/.test(decision)) continue;
        exceptions.push(path + ' ' + decision.trim());
      }
    }
  }
  expect(exceptions).toEqual([]);
});

it.each(legacy)('draws open tabs and a solid main action on $themeChoice', (theme) => {
  mockApp = theme;
  expect(read(useOpenPage)).toBe(true);
  expect(fills(button)).toContain('#FFFFFF');
  expect(fills(quiet)).not.toContain('#FFFFFF');
  // The chosen tab keeps only its 2pt underline.
  expect(fills(tabs)).toEqual(['transparent', '#FFFFFF', 'transparent']);
});

it('keeps the solid button in a sheet, where there is no page behind it', () => {
  expect(fills(<KitButton label="Send" />)).toContain('#FFFFFF');
});

it.each([
  ['Colourful', { themeChoice: 'colourful' }],
  ['Minimal', { theme: 'minimal', themeChoice: 'minimal', isMinimal: true }],
  ['Minimal Light', { theme: 'minimal', themeChoice: 'minimal-light', isMinimal: true, isLight: true }],
  ['Winter', { theme: 'winter', themeChoice: 'winter', skin: {} }],
])('keeps boxes on %s', (_name, change) => {
  mockApp = { ...system, ...change };
  expect(read(useOpenPage)).toBe(false);
});

it.each(legacy)('keeps boxes in a dark room opened from $themeChoice', (theme) => {
  mockApp = theme;
  mockRoom = true;
  expect(read(useOpenPage)).toBe(false);
  expect(fills(button)).toContain('#FFFFFF');
});

function read<T>(hook: () => T): T {
  let value!: T;
  const Probe = () => { value = hook(); return null; };
  act(() => { create(<DarkRoom.Provider value={mockRoom}><Probe /></DarkRoom.Provider>); });
  return value;
}

it('gives both Legacy tones the same open rows, icon tiles, fields and choices', () => {
  const open = read(useFlatStyles);
  expect(open.row).toMatchObject({ backgroundColor: 'transparent', borderBottomWidth: 1, borderRadius: 0 });
  expect(open.tile).toMatchObject({ backgroundColor: 'transparent', borderWidth: 0 });
  mockApp = { ...system, themeChoice: 'system-light', isLight: true };
  expect(read(useFlatStyles)).toEqual(open);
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

it.each(legacy)('draws a line for page search and keeps sheet fields on $themeChoice', (theme) => {
  mockApp = theme;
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
