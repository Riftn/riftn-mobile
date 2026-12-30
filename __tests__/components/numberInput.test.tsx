import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import { NumberInput } from '../../components/LiveStudio/NumberInput';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ TextInput: 'TextInput', StyleSheet: { flatten: (s: unknown) => s, create: (s: unknown) => s }, Platform: { OS: 'ios', select: (o: any) => o.ios } }));

function Box({ start, min, max, spy }: { start: number; min: number; max: number; spy: jest.Mock }) {
  const [value, setValue] = React.useState(start);
  return <NumberInput testID="box" value={value} min={min} max={max} onValue={(v) => { spy(v); setValue(v); }} />;
}

it('can be emptied, then takes a new number', () => {
  const spy = jest.fn();
  const { getByTestId } = render(<Box start={1} min={1} max={1e12} spy={spy} />);
  const box = () => getByTestId('box');
  fireEvent.changeText(box(), '');
  expect(box().props.value).toBe('');
  expect(spy).not.toHaveBeenCalled();
  fireEvent.changeText(box(), '2000');
  expect(spy).toHaveBeenLastCalledWith(2000);
});

it('lets 15 be typed when the least is 2, and tidies up on the way out', () => {
  const spy = jest.fn();
  const { getByTestId } = render(<Box start={5} min={2} max={20} spy={spy} />);
  const box = () => getByTestId('box');
  fireEvent.changeText(box(), '1');
  expect(box().props.value).toBe('1');
  fireEvent.changeText(box(), '15');
  expect(spy).toHaveBeenLastCalledWith(15);
  fireEvent.changeText(box(), '99');
  expect(box().props.value).toBe('20');
  fireEvent.changeText(box(), '');
  fireEvent(box(), 'blur');
  expect(box().props.value).toBe('20');
});
