const { createElement } = jest.requireActual('react') as typeof import('react');
import { getThemeSkin } from '../../theme/skins';
import { themeAccent, tintSkin } from '../../theme/themeColor';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { setControlMaterial, controlProps } = require('../../libs/jsx/controls');

const flatten = (style: any): any => Array.isArray(style)
  ? Object.assign({}, ...style.map(flatten)) : style ?? {};
const useSkin = (theme: Parameters<typeof getThemeSkin>[0]) => {
  const skin = getThemeSkin(theme)!;
  setControlMaterial({ surface: skin.centre, foreground: skin.centreIcon,
    ownedSurfaces: [skin.card, skin.strip, skin.stripActive, skin.barFill, skin.barBorder] });
  return skin;
};
afterEach(() => setControlMaterial(null));

it('preserves marked media controls instead of putting white labels on a pale fill', () => {
  setControlMaterial({ surface: { backgroundColor: '#F4F4F5', borderRadius: 12 }, foreground: '#FFFFFF' });
  for (const own of [
    { className: 'px-3 dark-surface bg-black/60' },
    { className: 'dark-surface', style: { backgroundColor: 'rgba(0,0,0,0.5)' } },
  ]) {
    const props = { ...own, onPress: jest.fn(), children: createElement('Text', { style: { color: '#fff' } }, 'Shop') };
    expect(controlProps(props)).toBe(props);
  }
});

it('keeps existing theme cards and selected navigation surfaces intact', () => {
  const skin = useSkin('hazy');
  for (const surface of [skin.card, skin.strip, skin.stripActive]) {
    const props = { onPress: jest.fn(), style: [surface, { width: 80 }],
      children: createElement('Text', { style: { color: skin.tabIcon } }, 'Menu') };
    expect(controlProps(props)).toBe(props);
  }
});

it('leaves a date or list picker looking like the text box beside it', () => {
  useSkin('winter');
  const props = { onPress: jest.fn(), accessibilityRole: 'combobox', style: { backgroundColor: 'rgba(255,255,255,0.05)' },
    children: createElement('Text', { style: { color: '#fff' } }, 'Pick date') };
  expect(controlProps(props)).toBe(props);
});

it('keeps tinted cards and their muted metadata intact when buttons share the material', () => {
  const skin = tintSkin(getThemeSkin('island')!, themeAccent('island', {}, []));
  setControlMaterial({ surface: skin.centre, foreground: skin.centreIcon, ownedSurfaces: [skin.card] });
  const props = { onPress: jest.fn(), style: [skin.card, { borderRadius: 12 }],
    children: createElement('Text', { style: { color: '#A1A1AA' } }, 'Updated yesterday') };
  expect(controlProps(props)).toBe(props);
});

it('themes inline neutral actions and their dark labels without changing the action', () => {
  const skin = useSkin('osaka');
  const action = jest.fn();
  const props = { onPress: action, style: { backgroundColor: '#F4F4F5', height: 44 },
    children: createElement('Text', { style: { color: '#09090B', fontSize: 14 } }, 'Continue') };
  const result = controlProps(props);
  expect(flatten(result.style)).toMatchObject({ ...skin.centre, height: 44 });
  expect(result.onPress).toBe(action);
  expect(flatten(result.children.props.style).color).toBe(skin.centreIcon);
});

it('themes neutral utility fills and labels', () => {
  const skin = useSkin('hacker');
  const result = controlProps({ onPress: jest.fn(), className: 'h-10 bg-white rounded-xl',
    children: createElement('Text', { className: 'text-black font-semibold' }, 'Save') });
  expect(flatten(result.style)).toMatchObject(skin.centre);
  expect(result.children.props.className).toContain('text-white');
  expect(result.children.props.className).toContain('font-semibold');
});

it('repaints a white key\'s ink label written as an arbitrary colour', () => {
  const skin = useSkin('hazy');
  const result = controlProps({ onPress: jest.fn(), className: 'px-4 bg-white opacity-40',
    children: createElement('Text', { className: 'text-[#09090B] text-sm' }, 'Send code') });
  expect(flatten(result.style)).toMatchObject(skin.centre);
  expect(result.children.props.className).toBe('text-white text-sm');
  expect(flatten(result.children.props.style).color).toBe(skin.centreIcon);
  const brand = controlProps({ onPress: jest.fn(), className: 'bg-white',
    children: createElement('Text', { className: 'text-[#7C3AED]' }, 'Go') });
  expect(brand.children.props.className).toBe('text-[#7C3AED]');
});

it('preserves bare actions, progress fills and semantic coloured actions', () => {
  useSkin('hazy');
  for (const props of [
    { onPress: jest.fn(), style: { backgroundColor: 'transparent' } },
    { onPress: jest.fn(), style: { backgroundColor: '#EF4444' } },
    { onPress: jest.fn(), style: () => ({ backgroundColor: '#EF4444' }) },
    { style: { backgroundColor: '#FFFFFF', width: 100 } },
    { onPress: jest.fn(), className: 'hover:bg-white/10' },
  ]) {
    const action = { ...props, children: 'Action' };
    expect(controlProps(action)).toBe(action);
  }
});

it('preserves press feedback and refreshes cached styles on a theme switch', () => {
  const style = { backgroundColor: '#FFFFFF', opacity: 1 };
  useSkin('hazy');
  const hazy = controlProps({ onPress: jest.fn(), style, children: 'Action' });
  const jungle = useSkin('jungle');
  const next = controlProps({ onPress: jest.fn(), style, children: 'Action' });
  expect(flatten(next.style)).toMatchObject(jungle.centre);
  expect(flatten(next.style).backgroundColor).not.toBe(flatten(hazy.style).backgroundColor);
  const pressed = controlProps({ onPress: jest.fn(), children: 'Action', style: ({ pressed }: any) => [style, { opacity: pressed ? .5 : 1 }] });
  expect(flatten(pressed.style({ pressed: true }))).toMatchObject({ ...jungle.centre, opacity: .5 });
});

it('keeps colour swatches and content previews accurate', () => {
  useSkin('hazy');
  for (const props of [
    { onPress: jest.fn(), accessibilityRole: 'button', style: { backgroundColor: '#FFFFFF', width: 30, height: 30 } },
    { onPress: jest.fn(), style: { backgroundColor: '#FFFFFF', aspectRatio: 1.4 }, children: 'Preview' },
  ]) expect(controlProps(props)).toBe(props);
});

it('keeps a single child single, so one-child wrappers still render', () => {
  const React = jest.requireActual('react') as typeof import('react');
  useSkin('hazy');
  const gallery = createElement('View', { style: { backgroundColor: '#000' } });
  const detector = createElement('GestureDetector', null, gallery);
  const result = controlProps({ onPress: jest.fn(), style: { backgroundColor: '#000000' },
    children: createElement('View', null, createElement('View', null, detector)) });
  const outer = result.children;
  expect(Array.isArray(outer)).toBe(false);
  const painted = outer.props.children.props.children;
  expect(painted.type).toBe('GestureDetector');
  expect(() => React.Children.only(painted.props.children)).not.toThrow();
});

it('still paints every label in a row of children', () => {
  const skin = useSkin('osaka');
  const result = controlProps({ onPress: jest.fn(), style: { backgroundColor: '#F4F4F5' },
    children: [createElement('Text', { key: 'a', style: { color: '#09090B' } }, 'A'),
      createElement('Text', { key: 'b', style: { color: '#09090B' } }, 'B')] });
  expect(result.children).toHaveLength(2);
  for (const label of result.children) expect(flatten(label.props.style).color).toBe(skin.centreIcon);
});

it('leaves a button alone when its fill sits on an inner view (hold sheet Reply tile)', () => {
  // System Light material: written dark, so on a kept-dark tile it is a faint
  // white wash under a white label.
  setControlMaterial({ surface: { backgroundColor: 'rgba(255,255,255,0.06)', borderRadius: 12 }, foreground: '#FFFFFF' });
  const label = createElement('Text', { style: { color: '#ffffff' } }, 'Reply');
  // What a touchable hands its own view: the role and the fill, no class.
  const inner = { accessibilityRole: 'button', style: { backgroundColor: '#0b0b0d' }, children: label };
  expect(flatten(controlProps(inner).style).backgroundColor).toBe('rgba(255,255,255,0.06)');
  // The tile as drawn now: no fill on the button, the fill on a marked view.
  const face = createElement('View', { className: 'dark-surface', style: { backgroundColor: '#0b0b0d' } }, label);
  const button = { accessibilityRole: 'button', onPress: jest.fn(), style: { borderRadius: 16 }, children: face };
  expect(controlProps(button)).toBe(button);
});

it('keeps the label of an inner chip that paints its own solid fill', () => {
  const skin = useSkin('hazy');
  const chip = createElement('View', { style: { backgroundColor: '#FFFFFF', borderRadius: 8 } },
    createElement('Text', { style: { color: '#09090B' } }, 'Join'));
  const badge = createElement('View', { className: 'bg-white rounded-lg' },
    createElement('Text', { className: 'text-black' }, '3'));
  const title = createElement('Text', { style: { color: '#FFFFFF' } }, 'Late night beats');
  const result = controlProps({ onPress: jest.fn(), style: { backgroundColor: 'rgba(255,255,255,0.06)' },
    children: [title, chip, badge] });
  const [paintedTitle, keptChip, keptBadge] = result.children;
  expect(flatten(paintedTitle.props.style).color).toBe(skin.centreIcon);
  expect(keptChip.props.children.props.style.color).toBe('#09090B');
  expect(keptBadge.props.children.props.className).toBe('text-black');
});

it('shows which key is picked when every key shares one material', () => {
  const surface = { backgroundColor: 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.3)', borderRadius: 12 };
  const picked = { backgroundColor: 'rgba(255,255,255,0.28)', borderColor: '#FFFFFF' };
  setControlMaterial({ surface, picked, foreground: '#FFFFFF' });
  const key = (accessibilityState?: object) => flatten(controlProps({ onPress: jest.fn(), className: 'bg-white/10', accessibilityState,
    children: createElement('Text', {}, '1080p') }).style);
  expect(key({ selected: false })).toMatchObject(surface);
  expect(key({ selected: true })).toMatchObject(picked);
  expect(key({ checked: true })).toMatchObject(picked);
  expect(key()).toMatchObject(surface);
});

it('fills a picked white chip with the accent of a painted theme, and keeps its small corner', () => {
  const surface = { backgroundColor: 'rgba(8,24,48,0.3)', borderColor: 'rgba(255,255,255,0.3)', borderRadius: 12 };
  const accent = { backgroundColor: 'rgb(159,196,240)', borderColor: 'rgb(159,196,240)' };
  setControlMaterial({ surface, picked: { borderColor: 'rgba(255,255,255,0.45)' }, pickedSolid: accent, pickedInk: '#0B0B0C', foreground: '#FFFFFF' });
  const chip = (selected: boolean) => controlProps({ onPress: jest.fn(), accessibilityState: { selected },
    style: { borderRadius: 8, backgroundColor: selected ? '#FFFFFF' : 'rgba(255,255,255,0.06)' },
    children: createElement('Text', { style: { color: selected ? '#09090B' : '#A1A1AA' } }, 'Newest') });
  const word = (props: { children: { props: { style: unknown } } }) => flatten(props.children.props.style).color;
  expect(flatten(chip(true).style)).toMatchObject({ ...accent, borderRadius: 8 });
  expect(word(chip(true))).toBe('#0B0B0C');
  expect(flatten(chip(false).style)).toMatchObject({ backgroundColor: surface.backgroundColor, borderRadius: 8 });
  expect(word(chip(false))).toBe('#FFFFFF');
});

it('knows the main button when its icon and words share a row or a fragment', () => {
  const material = { surface: { backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12 }, foreground: '#FFFFFF' };
  const words = createElement('Text', { style: { color: '#000000' } }, 'Send');
  const key = (children: unknown) => ({ onPress: jest.fn(), style: { backgroundColor: '#FFFFFF' }, children });
  setControlMaterial({ ...material, keepsMain: true });
  const grouped = key(createElement(jest.requireActual('react').Fragment, null, words));
  const row = key(createElement('View', { style: { flexDirection: 'row' } }, words));
  const card = key(createElement('View', { style: { padding: 12 } }, words));
  expect(controlProps(grouped)).toBe(grouped);
  expect(controlProps(row)).toBe(row);
  expect(controlProps(card)).not.toBe(card);
});

it('leaves the one white main button alone where the colour pass turns it to ink, and nothing else', () => {
  const material = { surface: { backgroundColor: 'rgba(255,255,255,0.05)', borderRadius: 12 }, foreground: '#FFFFFF' };
  const main = { onPress: jest.fn(), style: { backgroundColor: '#FFFFFF' },
    children: createElement('Text', { style: { color: '#09090B' } }, 'Continue') };
  const byClass = { onPress: jest.fn(), className: 'h-10 bg-white rounded-xl',
    children: createElement('Text', { className: 'text-black' }, 'Post') };
  const quiet = { onPress: jest.fn(), style: { backgroundColor: 'rgba(255,255,255,0.08)' },
    children: createElement('Text', { style: { color: '#FFFFFF' } }, 'Cancel') };
  const choice = { ...main, accessibilityState: { selected: true } };

  setControlMaterial({ ...material, keepsMain: true });
  expect(controlProps(main)).toBe(main);
  expect(controlProps(byClass)).toBe(byClass);
  expect(controlProps(quiet)).not.toBe(quiet);
  expect(controlProps(choice)).not.toBe(choice);

  setControlMaterial(material);
  expect(controlProps(main)).not.toBe(main);
});

it('keeps a corner written as a class, and gives an icon square the corner of the key', () => {
  const surface = { backgroundColor: 'rgba(255,255,255,0.12)', borderColor: 'rgba(255,255,255,0.3)', borderRadius: 12 };
  setControlMaterial({ surface, foreground: '#FFFFFF' });
  const corner = (className: string, style?: object) => {
    const painted = controlProps({ accessibilityRole: 'button', onPress: jest.fn(), className, style, children: 'Cancel' });
    return flatten(painted.style).borderRadius;
  };
  expect(corner('px-4 rounded-[10px] bg-white/10')).toBe(10);
  expect(corner('px-3 rounded-lg bg-white/10')).toBe(8);
  expect(corner('px-3 bg-white/10', { borderRadius: 10 })).toBe(10);
  expect(corner('px-4 rounded-xl bg-white/10')).toBe(12);
});
