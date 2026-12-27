import React from 'react';
import { Text, View } from 'react-native';
import { act, create } from 'react-test-renderer';

// The real styling runtime needs a device; what is under test is the pass.
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native-css-interop', () => ({ createInteropElement: jest.requireActual('react').createElement }));
jest.mock('react-native', () => ({ Text: 'Text', View: 'View', Modal: 'Modal', ImageBackground: 'ImageBackground', StyleSheet: { flatten: (s: unknown) => s } }));

const { setLightTone, toneColor, tone, ToneFill, KeepDarkHost } = require('../../libs/jsx/tone');

afterEach(() => setLightTone(false));

it('turns greys around and leaves colours, media black and scrims alone', () => {
  expect(toneColor('#FFFFFF', false)).toBe('hsla(0,0%,4.3%,1)');
  expect(toneColor('rgba(255,255,255,0.1)', false)).toBe('hsla(0,0%,4.3%,0.1)');
  expect(toneColor('#18181B', true)).toBe('hsla(0,0%,94.5%,1)');
  expect(toneColor('#010305', true)).toBe('hsla(0,0%,100%,1)');
  expect(toneColor('#000', true)).toBe('#000');
  expect(toneColor('rgba(0,0,0,0.5)', true)).toBe('rgba(0,0,0,0.5)');
  expect(toneColor('#ef4444', false)).toBe('#ef4444');
  expect(toneColor('#000000', false)).toBe('hsla(0,0%,100%,1)');
  // What the pass produced is never turned back when it is handed on.
  expect(toneColor('hsla(0,0%,4.3%,1)', false)).toBe('hsla(0,0%,4.3%,1)');
});

it('holds light text to AAA on white', () => {
  // Plain white text is ink either way.
  expect(toneColor('#FFFFFF', false, true)).toBe('hsla(0,0%,4.3%,1)');
  // Faint dark-theme labels would invert to ~3:1; text caps at #565656 (7.3:1).
  expect(toneColor('#71717A', false, true)).toBe('hsla(0,0%,29%,1)');
  expect(toneColor('rgba(255,255,255,0.5)', false, true)).toBe('hsla(0,0%,29%,1)');
  expect(toneColor('rgba(255,255,255,0.9)', false, true)).toBe('hsla(0,0%,13.9%,1)');
  // Cool slate muted copy counts as grey for text, not for fills.
  expect(toneColor('#919ca9', false, true)).toBe('hsla(0,0%,29%,1)');
  expect(toneColor('#919ca9', true)).toBe('#919ca9');
  // A dark label on a white key becomes the white label on an ink key.
  expect(toneColor('#000000', false, true)).toBe('hsla(0,0%,100%,1)');
});

it('does nothing while System Light is off', () => {
  const props = { style: { color: '#fff' } };
  expect(tone(Text, props)).toEqual([Text, props]);
});

it('flips inline greys, except inside a dark surface', () => {
  setLightTone(true);
  const [type, props] = tone(Text, { style: { color: '#fff' }, children: 'hi' });
  expect(type).toBe(ToneFill);
  let tree: any;
  act(() => { tree = create(React.createElement(type, props)); });
  expect(tree.root.findByType(Text as any).props.style).toEqual([{ color: '#fff' }, { color: 'hsla(0,0%,4.3%,1)' }]);

  const [darkType, darkProps] = tone(View, { className: 'dark-surface', children: React.createElement(type, props) });
  act(() => { tree = create(React.createElement(darkType, darkProps)); });
  expect(tree.root.findByType(Text as any).props.style).toEqual({ color: '#fff' });
});

it('holds muted class text to the readable strength', () => {
  const soft = { className: 'text-xs text-white/50 uppercase', children: 'hi' };
  expect(tone(Text, soft)).toEqual([Text, soft]);
  setLightTone(true);
  expect(tone(Text, soft)[1].className).toBe('text-xs text-white/70 uppercase');
  expect(tone(Text, { className: 'text-white/45' })[1].className).toBe('text-white/70');
  // Stronger text, faint disabled text and state variants stay as written.
  for (const className of ['text-white/80', 'text-white/30', 'active:text-white/50', 'placeholder:text-white/40', 'bg-white/50']) {
    expect(tone(Text, { className })[1].className).toBe(className);
  }
});

it('keeps LIGHT_PAGE_FILL white, where a plain white fill turns to ink', () => {
  const { LIGHT_PAGE_FILL } = jest.requireActual('../../theme/colors');
  // Navigator options reach a View through react-native-screens' source, so
  // the pass sees them: '#FFFFFF' there painted iPhone pages black.
  expect(toneColor('#FFFFFF', true)).toBe('hsla(0,0%,4.3%,1)');
  expect(toneColor(LIGHT_PAGE_FILL, true)).toBe(LIGHT_PAGE_FILL);
});

it('keeps dim labels, icons and placeholders readable on white', () => {
  // #52525B was dim copy on black; inverted it would be #b8b8b8 (1.9:1).
  expect(toneColor('#52525B', false, true)).toBe('hsla(0,0%,39.2%,1)');
  // Icons hold 4:1+, placeholders 4.5:1+.
  expect(toneColor('#52525B', false, false, 118)).toBe('hsla(0,0%,46.3%,1)');
  expect(toneColor('#8B8D90', false, false, 96)).toBe('hsla(0,0%,37.6%,1)');
  // Fills and near-black labels are untouched by the cap.
  expect(toneColor('#52525B', true)).toBe('hsla(0,0%,71%,1)');
  expect(toneColor('#18181B', false, true)).toBe('hsla(0,0%,94.5%,1)');
});

it('keeps a Pressable style function routed past NativeWind after the colour pass', () => {
  setLightTone(true);
  const Pressable = 'Pressable';
  const style = ({ pressed }: { pressed: boolean }) => ({ minWidth: 40, opacity: pressed ? 0.6 : 1 });
  const [type, props] = tone(Pressable, { style, onPress: () => {}, children: 'tab' });
  expect(type).toBe(ToneFill);
  // NativeWind deletes the flag from the element it was set on (the ToneFill),
  // so the real element has to carry its own.
  let tree: any;
  act(() => { tree = create(React.createElement(type, props)); });
  const inner = tree.root.findByType(Pressable as any);
  expect(inner.props.cssInterop).toBe(false);
  expect(inner.props.style({ pressed: false })).toEqual({ minWidth: 40, opacity: 1 });
});

it('keeps a dark surface its own fill, not just its children', () => {
  setLightTone(true);
  // React Native draws a View through its own JSX; that inner element must
  // also see the dark surface, or the surface's fill is turned around.
  const Inner = (p: any) => React.createElement(...tone(View, { style: p.style, children: p.children }) as [any, any]);
  const [type, props] = tone(Inner, { className: 'dark-surface', style: { backgroundColor: '#F2F2F4' }, children: 'x' });
  let tree: any;
  act(() => { tree = create(React.createElement(type, props)); });
  expect(tree.root.findByType(View as any).props.style).toEqual({ backgroundColor: '#F2F2F4' });
});

it('leaves a dark-surface element alone when a parent re-creates it', () => {
  setLightTone(true);
  const [type, props] = tone('View', { className: 'dark-surface', children: null });
  expect(type).toBe(KeepDarkHost);
  // A touchable or gesture detector cloning its child sends it through again.
  const [again, againProps] = tone(type, { ...props, onPress: () => {} });
  expect(again).toBe(KeepDarkHost);
  expect(againProps.__keepType).toBe('View');
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(React.createElement(again, againProps)); });
  expect(tree.root.findByType('View' as any)).toBeTruthy();
  act(() => tree.unmount());
});

it('gives neutral buttons in a dark room System glass, and leaves other dark surfaces alone', () => {
  const { setControlMaterial, controlProps } = require('../../libs/jsx/controls');
  const { DarkRoom } = require('../../libs/jsx/tone');
  const wash = { backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)', borderRadius: 12 };
  const glass = { backgroundColor: 'rgba(255,255,255,0.12)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.30)', borderRadius: 12 };
  setControlMaterial({ surface: wash, foreground: '#FFFFFF', ownedSurfaces: [], dark: glass });
  setLightTone(true);
  try {
    const own = { height: 40, backgroundColor: 'rgba(0,0,0,0.4)' };
    const [type, props] = tone(View, controlProps({ onPress: () => {}, style: own, children: 'x' }));
    const [darkType, darkProps] = tone(View, { className: 'dark-surface', children: React.createElement(type, props) });
    const button = (inRoom: boolean) => {
      let tree: any;
      const host = React.createElement(darkType, darkProps);
      act(() => { tree = create(inRoom ? React.createElement(DarkRoom.Provider, { value: true }, host) : host); });
      return tree.root.findAllByType(View as any).find((v: any) => v.props.onPress).props.style;
    };
    expect(button(true)).toEqual([own, glass]);
    expect(button(false)).toEqual([own, wash]);
  } finally {
    setControlMaterial(null);
  }
});

it('keeps what sits beside a picture mounted when the picture comes and goes', () => {
  setLightTone(true);
  const { ImageBackground: Cover } = require('react-native');
  let mounts = 0;
  const Clip = () => { React.useEffect(() => { mounts++; }, []); return null; };
  const clip = React.createElement(Clip, { key: 'clip' });
  const frame = (picture: boolean) => {
    const [type, props] = tone(View, {
      children: [picture ? React.createElement(Cover, { key: 'cover', source: {}, style: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0 } }) : null, clip],
    });
    return React.createElement(type, props);
  };
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(frame(true)); });
  act(() => { tree.update(frame(false)); });
  act(() => { tree.update(frame(true)); });
  expect(mounts).toBe(1);
  act(() => tree.unmount());
});

it('darkens pastel words to read on white, and leaves the ones that already do', () => {
  for (const pastel of ['#FDA4AF', '#FCA5A5', '#6EE7B7', '#FCD34D', '#C4B5FD', '#7DD3FC', '#34D399', '#F87171']) {
    const ink = toneColor(pastel, false, true) as string;
    const [, h, s, l] = /^hsla\((\d+),(\d+)%,(\d+)%,1\)$/.exec(ink)!.map(Number);
    expect(l).toBeLessThanOrEqual(60);
    expect(s).toBeGreaterThanOrEqual(55);
    expect(h).toBeLessThan(360);
    // Handed on to a child, it is not darkened again.
    expect(toneColor(ink, false, true)).toBe(ink);
  }
  expect(toneColor('#B91C1C', false, true)).toBe('#B91C1C');
  // Fills and hairlines keep their colour.
  expect(toneColor('#FCA5A5', true)).toBe('#FCA5A5');
  expect(toneColor('#FCA5A5', false)).toBe('#FCA5A5');
});

it('darkens pastel class text on the page, not over a dark picture or on a bright fill', () => {
  setLightTone(true);
  const words = (extra = {}) => {
    const [type, props] = tone(Text, { className: 'text-sm text-red-300', children: 'No', ...extra });
    return React.createElement(type, props);
  };
  const styleIn = (wrap: (child: React.ReactElement) => React.ReactElement, extra = {}) => {
    let tree: any;
    act(() => { tree = create(wrap(words(extra))); });
    return tree.root.findByType(Text as any).props.style;
  };
  const ink = toneColor('#fca5a5', false, true);
  expect(styleIn((child) => child)).toEqual({ color: ink });
  // A colour the element names itself wins over its class.
  expect(styleIn((child) => child, { style: { color: '#123456' } })).toEqual([{ color: ink }, { color: '#123456' }]);
  expect(styleIn((child) => {
    const [type, props] = tone(View, { className: 'dark-surface', children: child });
    return React.createElement(type, props);
  })).toBeUndefined();
  expect(styleIn((child) => {
    const [type, props] = tone(View, { style: { backgroundColor: '#FDE047' }, children: child });
    return React.createElement(type, props);
  })).toBeUndefined();
});

it('turns the lines of a slider around with the rest', () => {
  setLightTone(true);
  const Slider = 'Slider' as any;
  const [type, props] = tone(Slider, { minimumTrackTintColor: '#ffffff', maximumTrackTintColor: 'rgba(255,255,255,0.2)', thumbTintColor: '#ffffff' });
  let tree: any;
  act(() => { tree = create(React.createElement(type, props)); });
  const drawn = tree.root.findByType(Slider).props;
  expect(drawn.minimumTrackTintColor).toBe('hsla(0,0%,4.3%,1)');
  expect(drawn.thumbTintColor).toBe('hsla(0,0%,4.3%,1)');
  expect(drawn.maximumTrackTintColor).not.toContain('255,255,255');
});
