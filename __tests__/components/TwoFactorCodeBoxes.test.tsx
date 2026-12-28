import React from 'react';
import { act, create } from 'react-test-renderer';
import TwoFactorCodeBoxes from '../../components/auth/TwoFactorCodeBoxes';

jest.mock('dehub-jsx/jsx-runtime', () => require('react/jsx-runtime'));
jest.mock('react-native', () => ({
  Animated: { Value: class {}, View: 'View' },
  StyleSheet: { create: (styles: object) => styles, absoluteFillObject: { position: 'absolute' } },
  View: 'View', Text: 'Text', TextInput: 'TextInput',
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../components/auth/AuthControls', () => ({ authColors: {} }));

function setup(value: string, disabled = false) {
  const change = jest.fn();
  const complete = jest.fn();
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(<TwoFactorCodeBoxes value={value} onChange={change} onComplete={complete} disabled={disabled} />);
  });
  const input = tree.root.findByType('TextInput' as any).props;
  return { input, change, complete, unmount: () => act(() => tree.unmount()) };
}

it.each([0, 1, 2, 3, 4, 5])('accepts a whole code at offset %i', (start) => {
  const value = '98765';
  const { input, change, complete, unmount } = setup(value);
  expect(input.maxLength).toBeUndefined();
  input.onSelectionChange({ nativeEvent: { selection: { start, end: start } } });
  input.onChangeText(value.slice(0, start) + '012345' + value.slice(start));
  expect(change).toHaveBeenCalledWith('012345');
  expect(complete).toHaveBeenCalledTimes(1);
  expect(complete).toHaveBeenCalledWith('012345');
  unmount();
});

it('keeps typing, deletion and autofill without submitting malformed input', () => {
  const { input, change, complete, unmount } = setup('98');
  input.onChangeText('987');
  input.onChangeText('9');
  input.onChangeText('1234567');
  input.onChangeText('012345a');
  expect(change.mock.calls).toEqual([['987'], ['9']]);
  expect(complete).not.toHaveBeenCalled();
  input.onChangeText('012345');
  expect(complete).toHaveBeenCalledWith('012345');
  unmount();
});

it('ignores edits while busy', () => {
  const { input, change, complete, unmount } = setup('', true);
  expect(input.editable).toBe(false);
  input.onChangeText('012345');
  expect(change).not.toHaveBeenCalled();
  expect(complete).not.toHaveBeenCalled();
  unmount();
});

it('replaces a selected range without retaining either surrounding digit', () => {
  const { input, change, complete, unmount } = setup('9876');
  input.onSelectionChange({ nativeEvent: { selection: { start: 1, end: 3 } } });
  input.onChangeText('90123456');
  expect(change).toHaveBeenCalledWith('012345');
  expect(complete).toHaveBeenCalledWith('012345');
  unmount();
});
