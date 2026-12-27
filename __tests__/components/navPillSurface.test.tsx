import React from 'react';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { Platform } from 'react-native';
import NavPillSurface, { NAV_PILL_RADIUS } from '../../components/ui/NavPillSurface';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  Platform: { OS: 'android', select: (options: any) => options.default },
  View: 'View', Image: 'Image',
  StyleSheet: { create: (styles: any) => styles, absoluteFill: { position: 'absolute' }, absoluteFillObject: { position: 'absolute' } },
}));
let mockTheme: any;
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => mockTheme }));
jest.mock('../../theme/skins', () => ({ GRAIN: 1, glassTint: (colour: string, alpha: number) => `${colour}:${alpha}` }));
jest.mock('../../components/ui/ChromeSurface', () => (props: any) => require('react').createElement('ChromeSurface', props));
jest.mock('../../components/ui/FrostedPill', () => (props: any) => require('react').createElement('FrostedPill', props));
jest.mock('../../components/theme/HudBrackets', () => (props: any) => require('react').createElement('HudBrackets', props));

let tree: ReactTestRenderer;
const flatten = (style: any): any => Array.isArray(style) ? Object.assign({}, ...style.map(flatten)) : style || {};
beforeEach(() => {
  mockTheme = { colors: { background: '#f9f8f4' }, isLight: false, isMinimal: false, skin: null };
  (Platform as any).OS = 'android';
});
afterEach(() => { act(() => tree?.unmount()); });

it.each(['android', 'ios'])('%s keeps the dark feed pill opaque inside its rim', os => {
  (Platform as any).OS = os;
  act(() => { tree = create(<NavPillSurface opaque borderRadius={12} />); });
  expect(tree.root.findAllByType('FrostedPill' as any)).toHaveLength(0);
  const views = tree.root.findAllByType('View' as any).map(view => flatten(view.props.style));
  expect(views[0]).toMatchObject({ backgroundColor: '#18181B', borderRadius: 12 });
  expect(views[1]).toMatchObject({ borderWidth: 1, borderRadius: 12 });
});

it.each(['android', 'ios'])('%s keeps Winter navigation opaque beneath the frost', os => {
  (Platform as any).OS = os;
  mockTheme.theme = 'winter';
  mockTheme.skin = { barBorder: { borderRadius: 12 }, navigationBase: '#16344D', pillTint: 'rgba(9,26,44,0.45)' };
  act(() => { tree = create(<NavPillSurface />); });
  if (os === 'android') {
    expect(tree.root.findByType('FrostedPill' as any).props.base).toBe('#16344D');
  } else {
    expect(flatten(tree.root.findAllByType('View' as any)[0].props.style)).toMatchObject({ backgroundColor: '#16344D', borderRadius: 12 });
  }
});

it('Android uses shared frost with the same tint and geometry', () => {
  act(() => { tree = create(<NavPillSurface />); });
  const views = tree.root.findAllByType('View' as any).map(view => flatten(view.props.style));
  expect(tree.root.findByType('FrostedPill' as any).props).toMatchObject({ tint: '#18181B:0.22', borderRadius: NAV_PILL_RADIUS, bordered: false });
  expect(views[0]).toMatchObject({ borderRadius: 16, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.10)' });
});

it('iOS retains the bottom navigation liquid glass tint and radius', () => {
  (Platform as any).OS = 'ios';
  act(() => { tree = create(<NavPillSurface />); });
  expect(tree.root.findByType('FrostedPill' as any).props).toMatchObject({ tint: '#18181B:0.22', borderRadius: NAV_PILL_RADIUS });
});

it('iOS canvas navigation uses themed chrome without stacking System glass or grain', () => {
  (Platform as any).OS = 'ios';
  mockTheme.skin = { barBorder: { borderRadius: 11 }, grain: true };
  act(() => { tree = create(<NavPillSurface />); });
  expect(tree.root.findByType('ChromeSurface' as any).props.radius).toBe(11);
  expect(tree.root.findAllByType('FrostedPill' as any)).toHaveLength(0);
  expect(tree.root.findAllByType('Image' as any)).toHaveLength(0);
});

it('iOS keeps minimal solid', () => {
  (Platform as any).OS = 'ios';
  mockTheme.isMinimal = true;
  act(() => { tree = create(<NavPillSurface />); });
  expect(tree.root.findAllByType('FrostedPill' as any)).toHaveLength(0);
  expect(flatten(tree.root.findAllByType('View' as any)[0].props.style).backgroundColor).toBe('#000');
  expect(flatten(tree.root.findAllByType('View' as any)[0].props.style).borderRadius).toBe(NAV_PILL_RADIUS);
});

it('System Light keeps the glass pill (its colours flip as it renders)', () => {
  (Platform as any).OS = 'ios';
  mockTheme.isLight = true;
  act(() => { tree = create(<NavPillSurface />); });
  expect(tree.root.findAllByType('FrostedPill' as any)).toHaveLength(1);
});

it('preserves a theme’s fill, rim, grain and brackets', () => {
  mockTheme.skin = { barFill: { backgroundColor: '#112233' }, barBorder: { borderRadius: 9, borderColor: '#aabbcc' }, grain: true, brackets: '#778899' };
  act(() => { tree = create(<NavPillSurface />); });
  const views = tree.root.findAllByType('View' as any).map(view => flatten(view.props.style));
  expect(tree.root.findByType('FrostedPill' as any).props).toMatchObject({ tint: '#112233:0.22', borderRadius: 9 });
  expect(views[0]).toMatchObject({ borderRadius: 9, borderColor: '#aabbcc' });
  expect(tree.root.findByType('Image' as any).props.resizeMode).toBe('repeat');
  expect(flatten(tree.root.findByType('Image' as any).props.style).borderRadius).toBe(views[0].borderRadius);
  expect(tree.root.findByType('HudBrackets' as any).props.color).toBe('#778899');
});

it('keeps the fill square when the theme rim is square', () => {
  mockTheme.skin = { barFill: { backgroundColor: '#000803' }, barBorder: { borderRadius: 0 } };
  act(() => { tree = create(<NavPillSurface />); });
  const views = tree.root.findAllByType('View' as any).map(view => flatten(view.props.style));
  expect(tree.root.findByType('FrostedPill' as any).props.borderRadius).toBe(0);
  expect(views[0].borderRadius).toBe(0);
});

it('keeps the Requests header white after the Scroller Light colour pass', () => {
  const { toneColor } = require('../../libs/jsx/tone');
  mockTheme.theme = 'scroller';
  mockTheme.isLight = true;
  act(() => { tree = create(<NavPillSurface borderRadius={16} />); });
  const fill = flatten(tree.root.findByType('View' as any).props.style).backgroundColor;
  expect(toneColor(fill, true)).toBe('hsla(0,0%,100%,1)');
});
