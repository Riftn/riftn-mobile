import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { clearBadge, dismissSeenNotifications } from '../../services/push/push.service';

jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  setBadgeCountAsync: jest.fn(),
  getPresentedNotificationsAsync: jest.fn(),
  dismissNotificationAsync: jest.fn(),
}));
jest.mock('expo-device', () => ({ isDevice: true }));
jest.mock('../../libs/api.client', () => ({ apiClient: {} }));
jest.mock('../../libs/device', () => ({}));
jest.mock('../../modules/call-screen', () => ({}));
jest.mock('../../services/push/message-reply', () => ({ listenForReplies: jest.fn() }));

const originalPlatform = Platform.OS;
const setBadge = jest.mocked(Notifications.setBadgeCountAsync);
const presented = jest.mocked(Notifications.getPresentedNotificationsAsync);
const dismiss = jest.mocked(Notifications.dismissNotificationAsync);
const alert = (identifier: string, data: object) =>
  ({ date: 1, request: { identifier, content: { data }, trigger: null } }) as Notifications.Notification;

beforeEach(() => {
  setBadge.mockReset().mockResolvedValue(true);
  presented.mockReset();
  dismiss.mockReset().mockResolvedValue(undefined);
});
afterEach(() => { Platform.OS = originalPlatform; });

it('opening the app leaves the alerts on an Android phone alone', async () => {
  Platform.OS = 'android';
  await clearBadge();
  expect(setBadge).not.toHaveBeenCalled();
});

it('still clears the number on an iPhone', async () => {
  Platform.OS = 'ios';
  await clearBadge();
  expect(setBadge).toHaveBeenCalledWith(0);
});

it('opening the bell clears only what that account has now seen', async () => {
  presented.mockResolvedValue([
    alert('like', { type: 'like', recipient: '0xABC' }),
    alert('wrap up', { type: 'system', recipient: '0xabc' }),
    alert('message', { type: 'new_message', recipient: '0xabc' }),
    alert('call', { type: 'incoming_call', recipient: '0xabc' }),
    alert('other account', { type: 'like', recipient: '0xdef' }),
    alert('no owner', { type: 'like' }),
    alert('no data', {}),
  ]);
  await dismissSeenNotifications('0xabc', () => true);
  expect(dismiss.mock.calls).toEqual([['like'], ['wrap up']]);

  dismiss.mockClear();
  await dismissSeenNotifications('0xabc', () => false);
  expect(dismiss).not.toHaveBeenCalled();
});
