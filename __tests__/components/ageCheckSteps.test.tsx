import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import AgeCheckSteps from '../../components/AgeCheck/AgeCheckSteps';
import { tooDark } from '../../libs/photo-light';
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));

const mockApi = { status: jest.fn(), startFace: jest.fn(), sendFace: jest.fn(), sendId: jest.fn(), withdrawId: jest.fn() };
const mockCamera: { props?: any } = {};
const mockAllowed = jest.fn();
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', Image: 'Image', Pressable: 'Pressable', TouchableOpacity: 'TouchableOpacity', ActivityIndicator: 'ActivityIndicator',
  AppState: { addEventListener: () => ({ remove: () => {} }) },
  Platform: { OS: 'android' },
  StyleSheet: { create: (styles: unknown) => styles, absoluteFill: {}, flatten: (styles: unknown) => (Array.isArray(styles) ? Object.assign({}, ...styles) : styles) },
}));
jest.mock('expo-camera', () => ({ Camera: { getCameraPermissionsAsync: async () => ({ granted: false }) } }));
jest.mock('expo-image-picker', () => ({}));
jest.mock('expo-image-manipulator', () => ({}));
jest.mock('../../libs/permissions.util', () => ({ ensureCameraPermission: () => mockAllowed(), openAppSettings: jest.fn() }));
jest.mock('../../components/ui/Icon', () => () => null);
jest.mock('../../components/page/PageKit', () => ({
  KitButton: ({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) => {
    const { Text, TouchableOpacity } = jest.requireMock('react-native');
    return <TouchableOpacity onPress={onPress} disabled={disabled}><Text>{label}</Text></TouchableOpacity>;
  },
}));
jest.mock('../../components/AgeCheck/FaceCamera', () => ({
  __esModule: true,
  default: (props: unknown) => { mockCamera.props = props; return null; },
  FaceStage: () => null,
}));
jest.mock('../../services/age-check.service', () => ({
  AgeCheckService: new Proxy({}, { get: (_t, key: string) => (...args: unknown[]) => (mockApi as any)[key](...args) }),
}));
jest.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (_key: string, options: string | { defaultValue: string; left?: number }) => (typeof options === 'string' ? options : options.defaultValue.replace('{{left}}', String(options.left))) }),
}));

const open = (left = 5) => ({ status: 'none', reason: null, submittedAt: null, face: { open: left > 0, left } }) as any;
const refused = (code: string) => Object.assign(new Error('no'), { status: 400, code });
const passed = jest.fn();

async function agree() {
  render(<AgeCheckSteps initial={open()} onPassed={passed} onClose={jest.fn()} />);
  await act(async () => { fireEvent.press(screen.getByText('Agree and start')); });
}
/** Up to the moment the photos are handed over. */
async function shoot() {
  await agree();
  await act(async () => { await mockCamera.props.begin(); });
  await act(async () => { mockCamera.props.onDone(['a', 'b', 'c']); });
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.resetAllMocks();
  mockCamera.props = undefined;
  mockAllowed.mockResolvedValue({ granted: true });
  mockApi.startFace.mockResolvedValue({ id: 'try-1', moves: ['smile', 'look_up'], seconds: 300 });
});
afterEach(() => jest.useRealTimers());

it.each([[true, 'Try again'], [false, 'Open settings']])('helps with a refused camera before it asks for an ID (can ask again: %s)', async (canAskAgain, button) => {
  mockAllowed.mockResolvedValue({ granted: false, canAskAgain });
  await agree();
  expect(screen.getByText('Turn on your camera')).toBeTruthy();
  expect(screen.getByText(button)).toBeTruthy();
  expect(mockApi.startFace).not.toHaveBeenCalled();
});

it('sends the same try again when the connection drops', async () => {
  mockApi.sendFace.mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ result: 'passed' });
  await shoot();
  await act(async () => { await jest.advanceTimersByTimeAsync(2_000); });
  expect(mockApi.sendFace.mock.calls.map(call => call[0])).toEqual(['try-1', 'try-1']);
  expect(passed).toHaveBeenCalledTimes(1);
});

it('finds out it passed when only the answer was lost', async () => {
  mockApi.sendFace.mockRejectedValueOnce(new Error('offline')).mockRejectedValueOnce(refused('AGE_CHECK_EXPIRED'));
  mockApi.status.mockResolvedValue({ ...open(), status: 'passed' });
  await shoot();
  await act(async () => { await jest.advanceTimersByTimeAsync(3_000); });
  expect(passed).toHaveBeenCalledTimes(1);
});

it('says what to fix, and asks for an ID when the last try is used', async () => {
  mockApi.sendFace.mockResolvedValue({ result: 'retry', hint: 'face' });
  mockApi.status.mockResolvedValue(open(4));
  await shoot();
  expect(screen.getByText(/better light[^]*Tries left today: 4/)).toBeTruthy();
  mockApi.status.mockResolvedValue(open(0));
  await act(async () => { fireEvent.press(screen.getByText('Try again')); });
  await act(async () => { await mockCamera.props.begin(); });
  await act(async () => { mockCamera.props.onDone(['a', 'b', 'c']); });
  expect(screen.getByText('Show a photo ID')).toBeTruthy();
});

it('calls a room dark, not a person', () => {
  const picture = (bright: number) => Array.from({ length: 100 }, (_, i) => (i < bright ? [120, 110, 100, 255] : [25, 20, 18, 255])).flat();
  expect(tooDark(picture(0))).toBe(true);
  // A dark face filling most of a lit room.
  expect(tooDark(picture(30))).toBe(false);
});
