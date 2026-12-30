import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import MatureAgeSheet from '../../components/Settings/MatureAgeSheet';
import { ageOn, birthFromIso, birthToIso } from '../../libs/birth-date';
jest.mock('dehub-jsx/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  View: 'View', Text: 'Text', TouchableOpacity: 'TouchableOpacity',
  Platform: { OS: 'android' },
  StyleSheet: { create: (styles: unknown) => styles, flatten: (styles: unknown) => (Array.isArray(styles) ? Object.assign({}, ...styles) : styles) },
}));

const mockRead = jest.fn();
const mockSave = jest.fn();
const mockOn = jest.fn();
const mockPick: { onChange?: (event: { type: string }, date?: Date) => void } = {};
jest.mock('../../libs/feed-interests', () => ({
  readAccountPrefs: (...args: unknown[]) => mockRead(...args),
  saveAccountPrefs: (...args: unknown[]) => mockSave(...args),
}));
jest.mock('../../components/AgeCheck/AgeCheckSteps', () => {
  const { Text, TouchableOpacity } = jest.requireActual('react-native');
  return ({ onPassed }: { onPassed: () => void }) => <TouchableOpacity onPress={onPassed}><Text>face ok</Text></TouchableOpacity>;
});
const mockStanding: { status?: string } = {};
jest.mock('../../hooks/useAgeCheckStatus', () => ({ useAgeCheckStatus: () => ({ data: mockStanding.status ? mockStanding : undefined, refetch: async () => ({}) }) }));
jest.mock('../../hooks/useMatureContent', () => ({
  needsAgeCheck: (error: { code?: string }) => error?.code === 'MATURE_AGE_CHECK_NEEDED',
  useMatureContent: () => ({ turnOnMatureContent: mockOn }),
}));
jest.mock('../../context/AuthContext', () => ({ useUser: () => ({ address: '0xABC' }) }));
jest.mock('../../context/ThemeContext', () => ({ useAppTheme: () => ({ theme: 'scroller' }) }));
jest.mock('../../libs/toast', () => ({ toastError: jest.fn(), toastSuccess: jest.fn() }));
jest.mock('../../components/ui/Icon', () => () => null);
jest.mock('../../components/ui/GlassModal', () => ({ visible, children }: { visible: boolean; children: React.ReactNode }) => (visible ? children : null));
jest.mock('../../components/ui/PrimaryButton', () => {
  const { Text, TouchableOpacity } = jest.requireActual('react-native');
  return ({ title, onPress, disabled, loading }: { title: string; onPress: () => void; disabled?: boolean; loading?: boolean }) => (
    <TouchableOpacity onPress={onPress} disabled={disabled || loading}><Text>{title}</Text></TouchableOpacity>
  );
});
jest.mock('@react-native-community/datetimepicker', () => (props: { onChange: typeof mockPick.onChange }) => {
  mockPick.onChange = props.onChange;
  return null;
});
jest.mock('react-i18next', () => ({
  useTranslation: () => ({
    i18n: { language: 'en' },
    t: (_key: string, options: string | { defaultValue: string; age?: number }) =>
      typeof options === 'string' ? options : options.defaultValue.replace('{{age}}', String(options.age)),
  }),
}));

const pick = async (date: Date) => {
  await act(async () => {});
  fireEvent.press(screen.getByLabelText('Date of birth'));
  act(() => mockPick.onChange?.({ type: 'set' }, date));
};

beforeEach(() => {
  jest.clearAllMocks();
  mockStanding.status = undefined;
  mockRead.mockResolvedValue({});
  mockSave.mockResolvedValue(undefined);
  mockOn.mockResolvedValue(undefined);
});

it('turns mature content on for an adult', async () => {
  const onClose = jest.fn();
  render(<MatureAgeSheet visible onClose={onClose} />);
  await pick(new Date(1990, 4, 21));
  fireEvent.press(screen.getByText('Show mature content'));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(mockSave).toHaveBeenCalledWith('0xabc', { birthDate: '1990-05-21' });
  expect(mockOn).toHaveBeenCalledWith('1990-05-21');
});

it('refuses under 18 and does not offer another date', async () => {
  render(<MatureAgeSheet visible onClose={jest.fn()} />);
  await pick(new Date(new Date().getFullYear() - 15, 0, 1));
  fireEvent.press(screen.getByText('Show mature content'));
  expect(await screen.findByText('You need to be 18 or older to see mature content.')).toBeTruthy();
  expect(mockSave).toHaveBeenCalled();
  expect(mockOn).not.toHaveBeenCalled();
  expect(screen.queryByLabelText('Date of birth')).toBeNull();
  expect(screen.queryByText('Show mature content')).toBeNull();
});

it('confirms the date given at sign-up instead of asking again', async () => {
  mockRead.mockResolvedValue({ birthDate: '1988-02-03' });
  render(<MatureAgeSheet visible onClose={jest.fn()} />);
  expect(await screen.findByText(/1988/)).toBeTruthy();
  fireEvent.press(screen.getByText('Show mature content'));
  await waitFor(() => expect(mockOn).toHaveBeenCalledWith('1988-02-03'));
  expect(mockSave).not.toHaveBeenCalled();
});

it('asks for the age check when the server wants one, then turns it on', async () => {
  mockRead.mockResolvedValue({ birthDate: '1988-02-03' });
  mockOn.mockRejectedValueOnce(Object.assign(new Error('no'), { code: 'MATURE_AGE_CHECK_NEEDED' }));
  const onClose = jest.fn();
  render(<MatureAgeSheet visible onClose={onClose} />);
  await screen.findByText(/1988/);
  fireEvent.press(screen.getByText('Show mature content'));
  fireEvent.press(await screen.findByText('face ok'));
  await waitFor(() => expect(onClose).toHaveBeenCalled());
  expect(mockOn).toHaveBeenCalledTimes(2);
});

it('goes straight to the ID that is waiting', async () => {
  mockRead.mockResolvedValue({ birthDate: '1988-02-03' });
  mockStanding.status = 'review';
  render(<MatureAgeSheet visible onClose={jest.fn()} />);
  expect(await screen.findByText('face ok')).toBeTruthy();
  expect(mockOn).not.toHaveBeenCalled();
});

it('keeps it off when the date cannot be saved', async () => {
  mockSave.mockRejectedValue(new Error('offline'));
  render(<MatureAgeSheet visible onClose={jest.fn()} />);
  await pick(new Date(1990, 4, 21));
  fireEvent.press(screen.getByText('Show mature content'));
  await waitFor(() => expect(mockSave).toHaveBeenCalled());
  expect(mockOn).not.toHaveBeenCalled();
});

it('reads dates strictly', () => {
  const today = new Date(2026, 11, 27);
  expect(birthFromIso('2005-02-30', today)).toBeNull();
  expect(birthFromIso('2026-12-28', today)).toBeNull();
  expect(birthFromIso(undefined, today)).toBeNull();
  expect(birthToIso(birthFromIso('1990-05-01', today)!)).toBe('1990-05-01');
  expect(ageOn(new Date(2008, 11, 27), today)).toBe(18);
  expect(ageOn(new Date(2008, 11, 28), today)).toBe(17);
});
