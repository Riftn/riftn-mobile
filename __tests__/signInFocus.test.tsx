import React from 'react';
// @ts-expect-error no types installed
import { act, create } from 'react-test-renderer';
import { TextInput } from 'react-native';
import { SignInScreen } from '../screens/SignInScreen';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null }));
jest.mock('../components/PairingPanel', () => ({ PairingPanel: () => null }));
jest.mock('../components/Focusable', () => ({
  Focusable: ({ children }: { children: (focused: boolean) => React.ReactNode }) => children(false),
}));
jest.mock('../components/Txt', () => ({ Txt: ({ children }: { children: React.ReactNode }) => children ?? null }));
jest.mock('../services/supabase', () => ({ supabase: {} }));
jest.mock('../contexts/AuthContext', () => ({ useAuth: () => ({ adopt: jest.fn(), refresh: jest.fn() }) }));

it('puts the remote in the email box, not on the menu', () => {
  jest.useFakeTimers();
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(<SignInScreen />);
  });
  const button = tree.root.findAll((n: any) => typeof n.type === 'function' && n.props.label === 'Use my email instead')[0];
  act(() => button.props.onPress());
  const box = tree.root.findByType(TextInput).instance;
  act(() => { jest.advanceTimersByTime(300); });
  expect(box.focus).toHaveBeenCalled();
});
