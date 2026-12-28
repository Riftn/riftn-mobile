import React from 'react';
import { render, waitFor, act } from '@testing-library/react-native';
import WalletSetupScreen from '../../components/auth/WalletSetupScreen';
import { isBiometricUnlockAvailable } from '../../libs/wallet-core/biometric-unlock';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', ScrollView: 'ScrollView', TouchableOpacity: 'Touchable',
  ActivityIndicator: 'Spinner', StyleSheet: { create: (styles: unknown) => styles },
}));
jest.mock('@expo/vector-icons/Ionicons', () => 'Icon');
jest.mock('../../components/ui/TickRow', () => ({ __esModule: true, default: 'TickRow', Tick: 'Tick' }));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }), Trans: 'Trans' }));
jest.mock('../../components/ui/GlassModal', () => ({ __esModule: true, default: 'NativeSheet' }));
jest.mock('../../components/auth/PasswordStrengthMeter', () => 'StrengthMeter');
jest.mock('../../components/auth/RecoveryPhrase', () => ({
  RecoveryPhraseCheck: 'PhraseCheck', RecoveryPhraseGrid: 'PhraseGrid', RecoveryPhraseWarnings: 'PhraseWarnings',
}));
jest.mock('../../components/auth/AuthControls', () => ({
  AUTH_RADIUS: 12, AuthButton: 'Button', AuthDivider: 'Divider', AuthErrorNotice: 'Error', AuthField: 'Field',
  AuthIconButton: 'IconButton', AuthTextButton: 'TextButton', authColors: {}, authText: {},
}));
jest.mock('../../libs/wallet-core/backup-status', () => ({ markBackedUp: jest.fn() }));
jest.mock('../../libs/wallet-core/passwordStrength', () => ({
  assessLocal: jest.fn(() => null), assessPassword: jest.fn(), MIN_PASSWORD_LENGTH: 12,
}));
jest.mock('../../libs/wallet-core/biometric-unlock', () => ({
  isBiometricUnlockAvailable: jest.fn(), hasBiometricWrapKey: jest.fn(),
}));
jest.mock('../../libs/biometric-gate', () => ({ BiometricRejectedError: class extends Error {}, requireDeviceOwner: jest.fn() }));
jest.mock('../../libs/wallet-core/store', () => ({ probeOtherSeedCopies: jest.fn() }));
jest.mock('../../libs/wallet-core/derive', () => ({ isRawPrivateKey: jest.fn(), isValidMnemonic: jest.fn() }));
jest.mock('../../libs/links.utils', () => ({ openInApp: jest.fn() }));
jest.mock('../../config/links', () => ({ WEBSITE_LINK: 'https://dehub.io' }));
jest.mock('../../libs/logger', () => ({ createLogger: () => ({ error: jest.fn(), warn: jest.fn(), info: jest.fn() }) }));
jest.mock('../../libs/wallet-core/crypto', () => ({ getPayloadKdf: jest.fn() }));
jest.mock('../../hooks/useSecureScreen', () => ({ useSecureScreen: () => true }));

const request = { mode: 'create' as const, supabaseUserId: 'apple-user' };

function renderSheet(onCreate = jest.fn().mockResolvedValue(undefined), onClose = jest.fn()) {
  return render(
    <WalletSetupScreen
      visible
      request={request}
      onClose={onClose}
      onUnlock={jest.fn()}
      onBiometricUnlock={jest.fn()}
      onCreate={onCreate}
      onCreateConfirmed={jest.fn().mockResolvedValue(undefined)}
    />,
  );
}

const buttonLabelled = (screen: ReturnType<typeof render>, label: string) =>
  screen.UNSAFE_queryAllByType('Button' as any).find((b) => b.props.label === label);

it('offers the device key on a device with no biometrics or passcode', async () => {
  (isBiometricUnlockAvailable as jest.Mock).mockResolvedValue(false);
  const onCreate = jest.fn().mockResolvedValue(undefined);
  const screen = renderSheet(onCreate);
  await waitFor(() => expect(buttonLabelled(screen, 'walletSetup.secureOnDevice')).toBeDefined());

  const tabLabels = screen.UNSAFE_getAllByType('Touchable' as any)
    .map((tab) => tab.findByType('Text' as any).props.children);
  expect(tabLabels).toEqual(['walletSetup.deviceTab', 'walletSetup.password']);
  // The device key is preselected: no password form to fight first.
  expect(screen.UNSAFE_queryAllByType('Field' as any)).toHaveLength(0);

  await act(async () => {
    await buttonLabelled(screen, 'walletSetup.secureOnDevice')!.props.onPress();
  });
  expect(onCreate).toHaveBeenCalledWith({ kind: 'biometric' });
});

it('keeps biometric wording where a fingerprint or face is enrolled', async () => {
  (isBiometricUnlockAvailable as jest.Mock).mockResolvedValue(true);
  const screen = renderSheet();
  await waitFor(() => expect(buttonLabelled(screen, 'walletSetup.secureWithBiometrics')).toBeDefined());
  expect(buttonLabelled(screen, 'walletSetup.secureOnDevice')).toBeUndefined();
});

it('does not let a stray dismiss drop a new sign-in back at the login screen', async () => {
  (isBiometricUnlockAvailable as jest.Mock).mockResolvedValue(false);
  const onCreate = jest.fn().mockResolvedValue({ recoveryPhrase: 'twelve words', address: '0xabc' });
  const onClose = jest.fn();
  const screen = renderSheet(onCreate, onClose);
  await waitFor(() => expect(buttonLabelled(screen, 'walletSetup.secureOnDevice')).toBeDefined());
  expect(screen.UNSAFE_getByType('NativeSheet' as any).props.dismissible).toBe(false);

  // Cancel stays the explicit way out.
  const cancel = screen.UNSAFE_getAllByType('TextButton' as any).find((b) => b.props.label === 'common.cancel');
  expect(cancel).toBeDefined();

  // Once the wallet is saved, a dismiss is "Skip for now" and may close.
  await act(async () => {
    await buttonLabelled(screen, 'walletSetup.secureOnDevice')!.props.onPress();
  });
  expect(screen.UNSAFE_getByType('NativeSheet' as any).props.dismissible).toBe(true);
  expect(onClose).not.toHaveBeenCalled();
});

describe('after the backup offer is answered', () => {
  const openOffer = async (onCreateConfirmed: jest.Mock, onClose = jest.fn()) => {
    (isBiometricUnlockAvailable as jest.Mock).mockResolvedValue(false);
    const screen = render(
      <WalletSetupScreen visible request={request} onClose={onClose} onUnlock={jest.fn()} onBiometricUnlock={jest.fn()}
        onCreate={jest.fn().mockResolvedValue({ recoveryPhrase: 'twelve words', address: '0xabc' })}
        onCreateConfirmed={onCreateConfirmed} />,
    );
    await waitFor(() => expect(buttonLabelled(screen, 'walletSetup.secureOnDevice')).toBeDefined());
    await act(async () => { await buttonLabelled(screen, 'walletSetup.secureOnDevice')!.props.onPress(); });
    return screen;
  };
  const textButton = (screen: ReturnType<typeof render>, label: string) =>
    screen.UNSAFE_queryAllByType('TextButton' as any).find((b) => b.props.label === label);
  const texts = (screen: ReturnType<typeof render>) =>
    screen.UNSAFE_getAllByType('Text' as any).map((node) => node.props.children);
  afterEach(() => jest.useRealTimers());

  it('shows the sign-in running before the work starts, and lets a slow one be closed', async () => {
    const onClose = jest.fn();
    const confirmed = jest.fn(() => new Promise<void>(() => {}));
    const screen = await openOffer(confirmed as jest.Mock, onClose);
    jest.useFakeTimers();
    act(() => { textButton(screen, 'walletBackup.skipForNow')!.props.onPress(); });
    expect(confirmed).not.toHaveBeenCalled();
    expect(texts(screen)).toContain('walletBackup.signingIn');
    expect(screen.UNSAFE_getAllByType('Spinner' as any)).toHaveLength(1);
    expect(buttonLabelled(screen, 'walletBackup.saveNow')).toBeUndefined();

    await act(async () => { jest.advanceTimersByTime(100); });
    expect(confirmed).toHaveBeenCalledTimes(1);
    expect(textButton(screen, 'common.close')).toBeUndefined();
    await act(async () => { jest.advanceTimersByTime(12_000); });
    act(() => { textButton(screen, 'common.close')!.props.onPress(); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('comes back with the reason, a retry and a way out when the sign-in fails', async () => {
    const onClose = jest.fn();
    const screen = await openOffer(jest.fn().mockRejectedValue(new Error('No connection')), onClose);
    await act(async () => {
      textButton(screen, 'walletBackup.skipForNow')!.props.onPress();
      await new Promise((resolve) => setTimeout(resolve, 80));
    });
    expect(screen.UNSAFE_getAllByType('Error' as any)[0].props.message).toBe('No connection');
    expect(textButton(screen, 'walletBackup.skipForNow')).toBeDefined();
    act(() => { textButton(screen, 'common.cancel')!.props.onPress(); });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
