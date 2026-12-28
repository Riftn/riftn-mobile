import * as Notifications from 'expo-notifications';
import { handleReplyResponse, listenForReplies } from '../../services/push/message-reply';
import { storage } from '../../libs/storage';
import { restoreReply } from '../../libs/notification-reply-draft';
import { readDraft, writeDraft } from '../../libs/draft-cache';
import { sendQuickReply } from '../../libs/quick-reply';

jest.mock('expo-notifications', () => ({
  setNotificationCategoryAsync: jest.fn(),
  addNotificationResponseReceivedListener: jest.fn(),
  getLastNotificationResponseAsync: jest.fn(),
  dismissNotificationAsync: jest.fn().mockResolvedValue(undefined),
  scheduleNotificationAsync: jest.fn(),
}));
jest.mock('../../libs/quick-reply', () => ({ sendQuickReply: jest.fn() }));
jest.mock('../../libs/logger', () => ({ createLogger: () => ({ warn: jest.fn() }) }));
jest.mock('../../i18n/copy', () => ({ translateCopy: (_: string, opts: any) => opts.defaultValue }));
jest.mock('../../libs/storage', () => {
  const values = new Map();
  return { storage: { getString: (key: string) => values.get(key), set: values.set.bind(values), delete: values.delete.bind(values) } };
});

const data = { type: 'new_message', recipient: 'Alice', conversationId: 'c1' };
const response = (identifier: string, overrides: object = {}) => ({
  actionIdentifier: 'reply', userText: 'hello',
  notification: { request: { identifier, content: { data: { ...data, ...overrides } } } },
}) as unknown as Notifications.NotificationResponse;

beforeEach(() => { jest.clearAllMocks(); });

it.each<[string, boolean]>([['android', true], ['ios', false]])(
  'registers the authenticated reply action on %s', async (os, foreground) => {
    await jest.isolateModulesAsync(async () => {
      const { Platform } = require('react-native');
      const original = Platform.OS;
      try {
        Platform.OS = os;
        await require('../../services/push/message-reply').registerMessageReplyCategory();
        expect(require('expo-notifications').setNotificationCategoryAsync).toHaveBeenCalledWith('message_reply', [
          expect.objectContaining({ options: { opensAppToForeground: foreground, isAuthenticationRequired: true } }),
        ], expect.anything());
      } finally {
        Platform.OS = original;
      }
    });
  },
);

it('leaves ordinary taps to navigation', async () => {
  expect(await handleReplyResponse({ ...response('tap'), actionIdentifier: 'default' })).toBe(false);
  expect(sendQuickReply).not.toHaveBeenCalled();
});

it('handles a cold launch once even if the native listener repeats the reply', async () => {
  const action = response('cold');
  jest.mocked(Notifications.getLastNotificationResponseAsync).mockResolvedValueOnce(action);
  listenForReplies();
  listenForReplies();
  await Promise.resolve();
  expect(sendQuickReply).toHaveBeenCalledTimes(1);
  const listener = jest.mocked(Notifications.addNotificationResponseReceivedListener).mock.calls[0][0];
  listener(action);
  expect(await handleReplyResponse(action)).toBe(true);
  listener({ ...response('normal'), actionIdentifier: 'default' });
  await Promise.resolve();
  expect(Notifications.addNotificationResponseReceivedListener).toHaveBeenCalledTimes(1);
  expect(sendQuickReply).toHaveBeenCalledTimes(1);
  expect(Notifications.dismissNotificationAsync).toHaveBeenCalledWith('cold');
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
});

it.each(['getString', 'set'] as const)('handles a failed reply receipt %s without sending', async method => {
  const operation = jest.spyOn(storage, method).mockImplementationOnce(() => {
    throw new Error('Storage unavailable');
  });
  try {
    await expect(handleReplyResponse(response('storage-' + method))).resolves.toBe(true);
    expect(sendQuickReply).not.toHaveBeenCalled();
    expect(Notifications.dismissNotificationAsync).not.toHaveBeenCalled();
    expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(expect.objectContaining({
      content: expect.objectContaining({ title: "Your reply wasn't sent", data: {} }),
    }));
  } finally {
    operation.mockRestore();
  }
});

it('sends one reply across simultaneous delivery and replay', async () => {
  const action = response('reply', { conversationId: undefined, deepLink: '/dm/c1', actorAddress: 'bob' });
  await Promise.all([handleReplyResponse(action), handleReplyResponse(action)]);
  await handleReplyResponse(action);
  expect(sendQuickReply).toHaveBeenCalledTimes(1);
  expect(sendQuickReply).toHaveBeenCalledWith({ conversationId: 'c1', recipient: 'alice', text: 'hello', actorAddress: 'bob' });
  expect(Notifications.dismissNotificationAsync).toHaveBeenCalledWith('reply');
  expect(Notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
});

it.each([{ type: 'like' }, { recipient: undefined }, { conversationType: 'group' },
  { conversationId: '../other' }, { deepLink: '/dm/other' }])('reports an unsafe target without opening a thread %j', async overrides => {
  expect(await handleReplyResponse(response(JSON.stringify(overrides), overrides))).toBe(true);
  expect(sendQuickReply).not.toHaveBeenCalled();
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(expect.objectContaining({
    content: expect.objectContaining({ title: "Your reply wasn't sent", data: {} }),
  }));
});

it('does not put a rejected account’s reply in another profile’s drafts', async () => {
  jest.mocked(sendQuickReply).mockRejectedValueOnce({ unsafeTarget: true });
  await handleReplyResponse(response('wrong-account', { conversationId: 'private' }));
  expect(readDraft('alice|notification-reply:private')).toBe('');
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(expect.objectContaining({
    content: expect.objectContaining({ data: {} }),
  }));
});

it('shows an Android failure notice when the local notification cannot be scheduled', async () => {
  const { Platform, ToastAndroid } = require('react-native');
  const original = Platform.OS;
  const show = jest.spyOn(ToastAndroid, 'show').mockImplementation(() => {});
  try {
    Platform.OS = 'android';
    jest.mocked(Notifications.scheduleNotificationAsync).mockRejectedValueOnce(new Error('unavailable'));
    await handleReplyResponse(response('no-target', { recipient: undefined }));
    expect(show).toHaveBeenCalledWith("Your reply wasn't sent", ToastAndroid.LONG);
  } finally {
    Platform.OS = original;
    show.mockRestore();
  }
});

it('restores a full failed reply only in the intended account and thread without overwriting a draft', async () => {
  jest.mocked(sendQuickReply).mockRejectedValueOnce(new Error('offline'));
  const words = 'long message '.repeat(30);
  await handleReplyResponse({ ...response('failed'), userText: words });
  const conversation = { _id: 'c1', conversationType: 'dm',
    participants: ['alice', 'bob'].map(address => ({ participant: { address } })) } as any;
  restoreReply('bob', conversation);
  restoreReply('alice', { ...conversation, _id: 'c2' });
  expect(readDraft('bob|dm:alice')).toBe('');
  expect(readDraft('alice|dm:bob')).toBe('');
  writeDraft('alice|dm:bob', 'previous');
  restoreReply('alice', conversation);
  expect(readDraft('alice|dm:bob')).toBe('previous');
  writeDraft('alice|dm:bob', '');
  restoreReply('alice', conversation);
  expect(readDraft('alice|dm:bob')).toBe(words);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(expect.objectContaining({
    content: expect.objectContaining({ body: expect.not.stringContaining('long message'),
      data: expect.objectContaining({ recipient: 'alice', conversationId: 'c1' }) }),
  }));
});
