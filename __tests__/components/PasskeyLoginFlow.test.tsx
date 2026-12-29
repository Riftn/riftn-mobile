import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import PasskeyLoginFlow from '../../components/auth/PasskeyLoginFlow';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({ View: 'View', Text: 'Text', StyleSheet: { create: (s: unknown) => s, flatten: (s: unknown) => s } }));
jest.mock('../../components/auth/AuthControls', () => {
  const { createElement: element } = require('react');
  return { AuthButton: ({ label, onPress }: any) => element('View', { accessible: true, accessibilityRole: 'button', accessibilityLabel: label, onPress }), authColors: { label: '#fff' } };
});
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

it('goes on to sign-up when the fingerprint has no account', () => {
  const signUp = jest.fn(), back = jest.fn();
  const flow = (notSetUp: boolean) => <PasskeyLoginFlow startOpen compact onSignIn={jest.fn()} onSignUp={signUp} notSetUp={notSetUp} onHaveAccount={back} />;
  const view = render(flow(false));
  expect(view.getByRole('button', { name: 'loginModal.passkeySignIn' })).toBeTruthy();
  view.rerender(flow(true));
  expect(view.queryByRole('button', { name: 'loginModal.passkeySignIn' })).toBeNull();
  fireEvent.press(view.getByRole('button', { name: 'loginModal.passkeyCreate' }));
  expect(signUp).toHaveBeenCalled();
  fireEvent.press(view.getByRole('button', { name: 'loginModal.haveAccount' }));
  expect(back).toHaveBeenCalled();
});
