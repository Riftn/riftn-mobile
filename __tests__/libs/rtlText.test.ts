jest.mock('react-native', () => ({ Text: 'Text', TextInput: 'TextInput', View: 'View' }));

const { rtlTextProps } = require('../../libs/jsx/rtl-text');

const RTL = { textAlign: 'right', writingDirection: 'rtl' };

it('lines Arabic text up on the right', () => {
  const out = rtlTextProps('Text', { children: 'ماذا نبني بعد ذلك؟' });
  expect(out.style).toEqual(RTL);
});

it('keeps English, names and numbers on the left', () => {
  const props = { children: 'araf 1.7K' };
  expect(rtlTextProps('Text', props)).toBe(props);
  const digits = { children: '1.4K' };
  expect(rtlTextProps('Text', digits)).toBe(digits);
});

it('goes by the first letter, past emoji and numbers', () => {
  expect(rtlTextProps('Text', { children: ['🔥 12 ', 'مرحبا'] }).style).toEqual(RTL);
  const latinFirst = { children: '@usd مرحبا' };
  expect(rtlTextProps('Text', latinFirst)).toBe(latinFirst);
});

it('respects a chosen alignment', () => {
  const centred = { children: 'مرحبا', style: [{ fontSize: 12 }, { textAlign: 'center' }] };
  expect(rtlTextProps('Text', centred)).toBe(centred);
  const cls = { children: 'مرحبا', className: 'text-white text-center' };
  expect(rtlTextProps('Text', cls)).toBe(cls);
});

it('keeps the existing style and adds the alignment after it', () => {
  const base = { fontSize: 14 };
  expect(rtlTextProps('Text', { children: 'مرحبا', style: base }).style).toEqual([base, RTL]);
});

it('aligns a text box by what is typed, else by its placeholder', () => {
  expect(rtlTextProps('TextInput', { value: 'مرحبا' }).style).toEqual(RTL);
  const english = { value: 'hello', placeholder: 'اكتب' };
  expect(rtlTextProps('TextInput', english)).toBe(english);
  expect(rtlTextProps('TextInput', { value: '', placeholder: 'اكتب رسالة' }).style).toEqual(RTL);
});

it('leaves other elements alone', () => {
  const view = { children: 'مرحبا' };
  expect(rtlTextProps('View', view)).toBe(view);
});
