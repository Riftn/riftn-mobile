import * as Notifications from 'expo-notifications';
import { handleReplyResponse, registerMessageReplyCategory } from '../../services/push/message-reply';
import { restoreReply } from '../../libs/notification-reply-draft';
import { readDraft, writeDraft } from '../../libs/draft-cache';
import { sendQuickReply } from '../../libs/quick-reply';

jest.mock('expo-notifications', () => ({
  setNotificationCategoryAsync: jest.fn(),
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
}) as Notifications.NotificationResponse;

beforeEach(() => { jest.clearAllMocks(); });

it('registers an authenticated background reply and leaves regular taps alone', async () => {
  await registerMessageReplyCategory();
  expect(Notifications.setNotificationCategoryAsync).toHaveBeenCalledWith('message_reply', [
    expect.objectContaining({ options: { opensAppToForeground: false, isAuthenticationRequired: true } }),
  ], expect.anything());
  expect(await handleReplyResponse({ ...response('tap'), actionIdentifier: 'default' })).toBe(false);
  expect(sendQuickReply).not.toHaveBeenCalled();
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
  { conversationId: '../other' }, { deepLink: '/dm/other' }])('ignores unsafe targets %j', async overrides => {
  expect(await handleReplyResponse(response(JSON.stringify(overrides), overrides))).toBe(true);
  expect(sendQuickReply).not.toHaveBeenCalled();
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
