import React from 'react';
import { act, create } from 'react-test-renderer';
import EmailLoginFlow from '../../components/auth/EmailLoginFlow';
import EmailCodeEntry from '../../components/auth/EmailCodeEntry';

const mockFocus = jest.fn();
jest.mock('dehub-jsx/jsx-runtime', () => require('react/jsx-runtime'));
jest.mock('react-native', () => ({ View: 'View', Text: 'Text', Keyboard: { dismiss: jest.fn() } }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));
jest.mock('../../hooks/useSurfaceDraft', () => ({
  useSurfaceDraft: (_key: string, initial: string) => require('react').useState(initial),
}));
jest.mock('../../components/auth/AuthControls', () => {
  const { createElement: element, forwardRef, useImperativeHandle } = require('react');
  return {
    AuthButton: (props: object) => element('Button', props),
    AuthTextButton: 'TextButton',
    authText: {},
    AuthErrorNotice: (props: object) => element('Error', props),
    AuthField: forwardRef((props: object, ref: unknown) => {
      useImperativeHandle(ref, () => ({ focus: mockFocus }));
      return element('Field', props);
    }),
  };
});

it('prompts and focuses an empty email before allowing a valid address to submit', () => {
  const submit = jest.fn();
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<EmailLoginFlow startOpen onSubmit={submit} />); });
  const button = () => tree.root.findByType('Button' as any);
  expect(button().props.disabled).toBeFalsy();
  act(() => button().props.onPress());
  expect(tree.root.findByType('Error' as any).props.message).toBe('loginModal.emailPlaceholder');
  expect(mockFocus).toHaveBeenCalled();
  expect(submit).not.toHaveBeenCalled();
  act(() => tree.root.findByType('Field' as any).props.onChangeText('not-an-email'));
  act(() => button().props.onPress());
  expect(tree.root.findByType('Error' as any).props.message).toBe('loginModal.invalidEmail');
  expect(submit).not.toHaveBeenCalled();
  act(() => tree.root.findByType('Field' as any).props.onChangeText(' person@example.com '));
  act(() => button().props.onPress());
  expect(submit).toHaveBeenCalledWith('email_passwordless', 'person@example.com');
  act(() => tree.unmount());
});

it.each(['012345', '٠١٢٣٤٥', '۰۱۲۳۴۵'])('submits the six digits of %s including the leading zero', (input) => {
  const submit = jest.fn();
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(<EmailCodeEntry email="person@example.com" onSubmit={submit} onBack={jest.fn()} onResend={jest.fn()} />);
  });
  act(() => tree.root.findByType('Field' as any).props.onChangeText(input));
  act(() => tree.root.findByType('Button' as any).props.onPress());
  expect(submit).toHaveBeenCalledWith('012345');
  act(() => tree.unmount());
});

it.each(['65', '654321'])('checks a pasted email code by itself in place of %s', (previous) => {
  const submit = jest.fn();
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(<EmailCodeEntry replaceOnPaste email="person@example.com" onSubmit={submit} onBack={jest.fn()} onResend={jest.fn()} />);
  });
  const field = () => tree.root.findByType('Field' as any);
  act(() => field().props.onChangeText(previous));
  submit.mockClear();
  act(() => field().props.onChangeText(field().props.value + '012 345'));
  expect(submit.mock.calls).toEqual([['012345']]);
  // The same six digits again are not a new answer.
  act(() => field().props.onChangeText('012345'));
  expect(submit).toHaveBeenCalledTimes(1);
  act(() => tree.unmount());
});

it('waits for Verify while the passkey offer is still open', () => {
  const submit = jest.fn();
  let tree!: ReturnType<typeof create>;
  act(() => {
    tree = create(<EmailCodeEntry checksItself={false} email="+14155552671" onSubmit={submit} onBack={jest.fn()} onResend={jest.fn()} />);
  });
  const field = () => tree.root.findByType('Field' as any);
  act(() => field().props.onChangeText('012345'));
  expect(submit).not.toHaveBeenCalled();
  act(() => field().props.onSubmitEditing());
  expect(submit.mock.calls).toEqual([['012345']]);
  act(() => tree.unmount());
});

it('keeps the code on a limited email resend and clears it after replacement', () => {
  const props = { email: 'person@example.com', onSubmit: jest.fn(), onBack: jest.fn(), onResend: jest.fn() };
  let tree!: ReturnType<typeof create>;
  act(() => { tree = create(<EmailCodeEntry {...props} />); });
  const field = () => tree.root.findByType('Field' as any);
  act(() => field().props.onChangeText('012345'));
  act(() => tree.update(<EmailCodeEntry {...props} resendAt={Date.now() + 60000} />));
  expect(field().props.value).toBe('012345');
  expect(tree.root.findByProps({ label: 'auth.resendCodeIn' }).props.disabled).toBe(true);
  act(() => tree.update(<EmailCodeEntry {...props} codeRevision={1} />));
  expect(field().props.value).toBe('');
  props.onSubmit.mockClear();
  act(() => field().props.onSubmitEditing());
  expect(props.onSubmit).not.toHaveBeenCalled();
  act(() => tree.unmount());
});
