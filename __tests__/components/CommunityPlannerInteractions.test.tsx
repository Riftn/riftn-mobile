import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';
import { Platform, Share } from 'react-native';
import * as FileSystem from 'expo-file-system/legacy';
import { EventPlanner } from '../../components/Events/EventPlanner';
import { CommunityChoices } from '../../components/Communities/CommunityChoices';
import { parseChoices, singleBallot } from '../../libs/community-choices';
import { toastError } from '../../libs/toast';

jest.mock('react-native-css-interop/jsx-runtime', () => jest.requireActual('react/jsx-runtime'));
jest.mock('react-native', () => ({
  Platform: { OS: 'ios', select: (options: Record<string, unknown>) => options.ios ?? options.default },
  Share: { share: jest.fn().mockResolvedValue({ action: 'sharedAction' }) },
  StyleSheet: { create: (styles: unknown) => styles, flatten: (style: unknown) => style },
  View: 'View', Text: 'Text',
  Pressable: (props: { onPress?: () => void; disabled?: boolean }) =>
    jest.requireActual('react').createElement('View', {
      accessible: true, ...props, onPress: props.disabled ? undefined : props.onPress,
    }),
}));
jest.mock('react-i18next', () => ({ useTranslation: () => ({ i18n: { language: 'en' } }) }));
jest.mock('../../libs/toast', () => ({ toastSuccess: jest.fn(), toastError: jest.fn() }));
jest.mock('expo-file-system/legacy', () => ({
  cacheDirectory: 'file:///cache/',
  writeAsStringAsync: jest.fn().mockResolvedValue(undefined),
  deleteAsync: jest.fn().mockResolvedValue(undefined),
  StorageAccessFramework: {
    requestDirectoryPermissionsAsync: jest.fn(),
    createFileAsync: jest.fn().mockResolvedValue('content://calendar'),
  },
}));

const event = (id: number, title: string) => ({
  event_number: id, title, starts_at: '2099-06-03T08:30:00Z', ends_at: null,
  is_private: false, gate_fee: 0, community_id: 'room-' + id,
});
const events = [
  event(1, 'Radio session'), event(2, 'Garden walk'),
  { ...event(3, 'Private chat'), is_private: true },
  { ...event(4, 'Paid session'), gate_fee: 1 },
];
const games = parseChoices(singleBallot('Ski, Rally, Chess\nChess, Rally, Puzzle', 'fr', true)!, 'en')!;

const original = Platform.OS;
const setPlatform = (value: string) => Object.defineProperty(Platform, 'OS', { configurable: true, value });
const saf = FileSystem.StorageAccessFramework;
afterEach(() => {
  setPlatform(original);
  jest.clearAllMocks();
});

function openCalendar() {
  const view = render(<EventPlanner events={events} />);
  fireEvent.press(view.getByText('Plan my calendar'));
  expect(view.queryByText('Private chat')).toBeNull();
  expect(view.queryByText('Paid session')).toBeNull();
  fireEvent.press(view.getByText('Radio session'));
  return view;
}

describe('community planning on phones', () => {
  it('switches from a voter to a read-only viewer without exposing individual game lists', () => {
    const respond = jest.fn();
    const view = render(<CommunityChoices language="en" options={games} respond={respond} />);
    fireEvent.press(view.getByText('Single choice'));
    expect(view.queryByText('Ski')).toBeNull();
    expect(view.queryByText('Puzzle')).toBeNull();
    fireEvent.press(view.getByText('Chess'));
    expect(respond).toHaveBeenCalledWith('❤️');
    view.rerender(<CommunityChoices language="en" options={games} address="reader" reactions={{ '❤️': ['reader'] }} />);
    expect(view.getAllByRole('checkbox')[1].props.accessibilityState).toMatchObject({ checked: true, disabled: true });
    fireEvent.press(view.getByText('Chess'));
    expect(respond).toHaveBeenCalledTimes(1);
  });

  it('exports selected Android events with default redaction and handles conflicts and reset', async () => {
    setPlatform('android');
    (saf.requestDirectoryPermissionsAsync as jest.Mock).mockResolvedValueOnce({ granted: true, directoryUri: 'content://folder' });
    const view = openCalendar();
    fireEvent.press(view.getByText('Garden walk'));
    expect(view.getAllByText('Overlaps another selection')).toHaveLength(2);
    fireEvent.press(view.getByText(/Export calendar/));
    await waitFor(() => expect(FileSystem.writeAsStringAsync).toHaveBeenCalledTimes(1));
    expect(saf.createFileAsync).toHaveBeenCalledWith('content://folder', expect.stringMatching(/\.ics$/), 'text/calendar');
    const data = (FileSystem.writeAsStringAsync as jest.Mock).mock.calls[0][1];
    expect(data.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(data).not.toMatch(/Radio session|Garden walk|Private chat|Paid session/);
    fireEvent.press(view.getByText('Clear'));
    expect(view.queryByText('Overlaps another selection')).toBeNull();
    expect(Share.share).not.toHaveBeenCalled();
  });

  it('cancels the Android folder chooser without writing a file', async () => {
    setPlatform('android');
    (saf.requestDirectoryPermissionsAsync as jest.Mock).mockResolvedValueOnce({ granted: false });
    const view = openCalendar();
    fireEvent.press(view.getByText(/Export calendar/));
    await waitFor(() => expect(saf.requestDirectoryPermissionsAsync).toHaveBeenCalledTimes(1));
    expect(saf.createFileAsync).not.toHaveBeenCalled();
    expect(FileSystem.writeAsStringAsync).not.toHaveBeenCalled();
    expect(toastError).not.toHaveBeenCalled();
  });

  it('removes the iPhone file even when the share sheet fails', async () => {
    setPlatform('ios');
    (Share.share as jest.Mock).mockRejectedValueOnce(new Error('Share unavailable'));
    const view = openCalendar();
    fireEvent.press(view.getByText(/Include event titles/));
    fireEvent.press(view.getByText(/Export calendar/));
    await waitFor(() => expect(toastError).toHaveBeenCalledTimes(1));
    const [url, data] = (FileSystem.writeAsStringAsync as jest.Mock).mock.calls[0];
    expect(data).toContain('SUMMARY:Radio session');
    expect(data).not.toContain('Garden walk');
    expect(Share.share).toHaveBeenCalledWith({ url, title: 'Export calendar' });
    expect(FileSystem.deleteAsync).toHaveBeenCalledWith(url, { idempotent: true });
  });
});
