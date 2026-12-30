jest.mock('react-native', () => ({ Platform: { OS: 'ios' }, Modal: 'Modal', View: 'View', StyleSheet: { flatten: (s: unknown) => s } }));
jest.mock('nativewind/jsx-runtime', () => ({ jsx: (type: unknown, props: object) => ({ type, props }), jsxs: (type: unknown, props: object) => ({ type, props }) }));

const { prepare } = require('../../libs/jsx/surface');
const { setThemePass } = require('../../libs/jsx/shape');
const { setLightTone } = require('../../libs/jsx/tone');

const backing = (props: object, type = 'Modal') => prepare(type, props)[1].backdropColor;

afterEach(() => { setLightTone(false); setThemePass(false, null); });

it('never leaves a full-screen pop-up on a white backing in the dark themes', () => {
  expect(backing({ animationType: 'none' })).toBe('#000000');
  setThemePass(false, 'rgba(1,3,5,0.4)', true, '#0A1420');
  expect(backing({ presentationStyle: 'fullScreen' })).toBe('#0A1420');
});

it('leaves see-through pop-ups, a chosen colour, System Light and other elements alone', () => {
  expect(backing({ transparent: true })).toBeUndefined();
  expect(backing({ backdropColor: 'red' })).toBe('red');
  expect(backing({}, 'View')).toBeUndefined();
  setLightTone(true);
  expect(backing({})).toBeUndefined();
});
