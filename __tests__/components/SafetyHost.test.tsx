import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import SafetyHost from '../../components/Safety/SafetyHost';
import { askBeforeLeaving } from '../../libs/outside-links';
import { saveWithCare } from '../../libs/file-safety';

let mockGone: (() => void) | undefined;
const mockCheckLink = jest.fn();
const mockCheckFile = jest.fn();
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ isLight: false }) }));
jest.mock('../../services/safety.service', () => ({
  checkLink: (u: string) => mockCheckLink(u),
  checkFile: (u: string, n: string) => mockCheckFile(u, n),
  sendSafetyReport: jest.fn(),
}));
jest.mock('react-native', () => ({
  Platform: { OS: 'ios', select: (o: any) => o.ios ?? o.default }, StyleSheet: { create: (s: any) => s, flatten: (s: any) => (Array.isArray(s) ? Object.assign({}, ...s) : s) }, Alert: { alert: jest.fn() }, Linking: { openURL: jest.fn() },
  View: 'View', Text: 'Text', ScrollView: 'ScrollView', Pressable: 'Pressable', TextInput: 'TextInput', ActivityIndicator: 'ActivityIndicator',
}));
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ t: (k: string) => k }) }));
jest.mock('../../components/ui/Icon', () => ({ __esModule: true, default: () => null }));
jest.mock('../../components/ui/CustomSwitch', () => ({ __esModule: true, default: () => null }));
jest.mock('../../context/AuthContext', () => ({ useAuthState: () => ({ isSignedIn: true }) }));
jest.mock('../../hooks/useOpenSignIn', () => ({ useOpenSignIn: () => jest.fn() }));
jest.mock('../../components/page/PageKit', () => {
  const { Text } = require('react-native');
  return {
    useKitColors: () => ({}),
    KitButton: ({ label, onPress, disabled }: any) => <Text onPress={disabled ? undefined : onPress}>{label}</Text>,
  };
});
jest.mock('../../components/files/FilesParts', () => {
  const { Text, View } = require('react-native');
  return {
    FileBadge: () => null,
    FilesSheet: ({ visible, title, children, onDismiss }: any) => {
      mockGone = onDismiss;
      return visible ? <View><Text>{title}</Text>{children}</View> : null;
    },
  };
});

const answer = (state: string, reason: string | null = null) => ({ url: '', host: '', state, reason, trusted: false, download: false });

describe('SafetyHost', () => {
  beforeEach(() => { mockCheckLink.mockReset(); mockCheckFile.mockReset(); });

  it('shows the address and opens it only when told to', async () => {
    mockCheckLink.mockResolvedValue(answer('ok'));
    const open = jest.fn();
    const screen = render(<SafetyHost />);
    act(() => { void askBeforeLeaving('https://shop.example/a', open); });
    expect(screen.getByText('https://shop.example/a')).toBeTruthy();
    await waitFor(() => screen.getByText('safety.siteNotListed'));
    expect(open).not.toHaveBeenCalled();
    fireEvent.press(screen.getByText('safety.openSite'));
    // iPhone opens nothing while the sheet is still leaving.
    await act(async () => { await new Promise((r) => setTimeout(r, 500)); });
    expect(open).not.toHaveBeenCalled();
    act(() => mockGone?.());
    expect(open).toHaveBeenCalledTimes(1);
    await act(async () => { await new Promise((r) => setTimeout(r, 600)); });
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('opens it anyway when the sheet never says it is gone', async () => {
    mockCheckLink.mockResolvedValue(answer('ok'));
    const open = jest.fn();
    const screen = render(<SafetyHost />);
    act(() => { void askBeforeLeaving('https://shop.example/a', open); });
    fireEvent.press(screen.getByText('safety.openSite'));
    await waitFor(() => expect(open).toHaveBeenCalledTimes(1), { timeout: 2000 });
  });

  it('gives no way through to a dangerous site', async () => {
    mockCheckLink.mockResolvedValue(answer('danger', 'google'));
    const screen = render(<SafetyHost />);
    act(() => { void askBeforeLeaving('https://bad.example/', jest.fn()); });
    await waitFor(() => screen.getByText('safety.dangerTitle'));
    expect(screen.queryByText('safety.openSite')).toBeNull();
    expect(screen.getByText('safety.googleNotice')).toBeTruthy();
  });

  it('never saves a file after the reader said no', async () => {
    let settle: (v: unknown) => void = () => undefined;
    mockCheckFile.mockReturnValue(new Promise((done) => { settle = done; }));
    const save = jest.fn();
    const screen = render(<SafetyHost />);
    act(() => saveWithCare({ name: 'a.pdf', url: 'https://cdn/a.pdf', save }));
    fireEvent.press(screen.getByText('safety.goBack'));
    await act(async () => { settle({ state: 'clean', reason: null }); await new Promise((r) => setTimeout(r, 450)); });
    expect(save).not.toHaveBeenCalled();
  });

  it('refuses a virus and asks about a zip with a program in it', async () => {
    const save = jest.fn();
    const screen = render(<SafetyHost />);
    act(() => saveWithCare({ name: 'b.zip', check: { state: 'blocked', reason: 'virus' }, save }));
    expect(screen.getByText('safety.fileBlocked')).toBeTruthy();
    expect(screen.queryByText('safety.saveFile')).toBeNull();
    act(() => saveWithCare({ name: 'a.zip', check: { state: 'clean', reason: 'archive_program' }, save }));
    expect(screen.getByText('safety.careProgram')).toBeTruthy();
    fireEvent.press(screen.getByText('safety.saveFile'));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1), { timeout: 2000 });
  });
});
