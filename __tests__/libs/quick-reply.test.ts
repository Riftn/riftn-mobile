const mockPost = jest.fn();
const mockUser = jest.fn();
const mockConversation = jest.fn();
const mockWantsEncryption = jest.fn();
const mockEncrypt = jest.fn();

jest.mock('../../libs/api.client', () => ({ apiClient: { post: (...a: any[]) => mockPost(...a) } }));
jest.mock('../../libs/auth.utils', () => ({ getAuthUser: () => mockUser(), getAuthToken: async () => 'session', tokenAddress: () => '0xme' }));
jest.mock('../../services/dm/dm.api', () => ({ getConversation: (id: string) => mockConversation(id) }));
jest.mock('../../libs/dm-e2ee/encrypt-choice', () => ({ chatWantsEncryption: (...a: any[]) => mockWantsEncryption(...a) }));
jest.mock('../../libs/dm-e2ee/keys', () => ({ encryptForPeer: (...a: any[]) => mockEncrypt(...a) }));

import type { DmConversation } from '../../services/dm/dm.types';
import { replyPeer } from '../../libs/reply-peer';
import { needsChat, sendQuickReply } from '../../libs/quick-reply';

const ME = '0xme';
const BOB = '0xbob';

beforeEach(() => {
  jest.clearAllMocks();
  mockUser.mockResolvedValue({ address: ME });
  mockConversation.mockResolvedValue({ _id: 'c1', conversationType: 'dm', participants: [{ participant: { address: ME } }, { participant: { address: BOB } }] });
  mockWantsEncryption.mockResolvedValue(false);
  mockPost.mockResolvedValue({ result: { dmId: 'c1', status: 'sent', messageId: 'm1' } });
});

describe('quick reply', () => {
  it('sends plain text to an unencrypted chat', async () => {
    await expect(sendQuickReply({ recipient: ME, conversationId: 'c1', text: ' hi ' })).resolves.toMatchObject({ status: 'sent' });
    expect(mockPost).toHaveBeenCalledWith('/dm/quick-reply', { dmId: 'c1', content: 'hi' }, { isAuthRequired: true, expectedAddress: ME });
  });

  it('seals the words for an encrypted chat', async () => {
    mockWantsEncryption.mockResolvedValue(true);
    mockEncrypt.mockResolvedValue('sealed');
    await sendQuickReply({ recipient: ME, conversationId: 'c1', text: 'hi' });
    expect(mockEncrypt).toHaveBeenCalledWith(BOB, 'hi');
    expect(mockPost.mock.calls[0][1]).toEqual({ dmId: 'c1', content: 'sealed' });
  });

  it('never sends an encrypted chat in the clear', async () => {
    mockWantsEncryption.mockResolvedValue(true);
    mockEncrypt.mockResolvedValue(null);
    const error = await sendQuickReply({ recipient: ME, conversationId: 'c1', text: 'hi' }).catch((e) => e);
    expect(needsChat(error)).toBe(true);
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('refuses a sender who is not the other participant', async () => {
    await expect(sendQuickReply({ conversationId: 'c1', text: 'hi', recipient: ME, actorAddress: 'other' })).rejects.toThrow();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('never replies from a different saved account', async () => {
    const error = await sendQuickReply({ conversationId: 'c1', text: 'hi', recipient: '0xother' }).catch((e) => e);
    expect(needsChat(error)).toBe(true);
    expect(error).toMatchObject({ unsafeTarget: true });
    expect(mockPost).not.toHaveBeenCalled();
  });

  it.each<[string, string, string[]]>([
    ['c2', 'dm', [ME, BOB]],
    ['c1', 'group', [ME, BOB]],
    ['c1', 'dm', [ME, BOB, 'other']],
    ['c1', 'dm', ['other', BOB]],
  ])('rejects a mismatched thread or membership', async (id, type, addresses) => {
    mockConversation.mockResolvedValueOnce({
      _id: id, conversationType: type,
      participants: addresses.map(address => ({ participant: { address } })),
    });
    await expect(sendQuickReply({ conversationId: 'c1', text: 'hi', recipient: ME })).rejects.toThrow();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it('requires a signed-in user and a confirmed result for this thread', async () => {
    const input = { conversationId: 'c1', text: 'hi', recipient: ME };
    mockUser.mockResolvedValueOnce(null);
    await expect(sendQuickReply(input)).rejects.toThrow();
    expect(mockPost).not.toHaveBeenCalled();
    mockPost.mockResolvedValueOnce({});
    await expect(sendQuickReply(input)).rejects.toThrow();
    mockPost.mockResolvedValueOnce({ result: { dmId: 'c2', status: 'sent' } });
    await expect(sendQuickReply(input)).rejects.toThrow();
  });
});

it.each([
  null,
  { _id: 'c1', conversationType: 'dm' },
  { _id: 'c1', conversationType: 'dm', participants: {} },
  { _id: 'c1', conversationType: 'dm', participants: [null, { participant: { address: ME } }] },
  { _id: 'old', conversationType: 'dm', participants: [null, null] },
])('rejects missing or stale reply targets before preparing a message (%#)', async conversation => {
  mockConversation.mockResolvedValueOnce(conversation);
  const input = { recipient: ME, actorAddress: BOB, conversationId: 'c1', text: 'hi' };
  await expect(sendQuickReply(input)).rejects.toMatchObject({ unsafeTarget: true });
  expect(mockWantsEncryption).not.toHaveBeenCalled();
  expect(mockPost).not.toHaveBeenCalled();
  await expect(sendQuickReply(input)).resolves.toMatchObject({ status: 'sent' });
  expect(mockPost).toHaveBeenCalledTimes(1);
});

it('ignores malformed preview fields and refuses a stale banner peer', () => {
  const thread = {
    _id: 'c1', conversationType: 'dm',
    participants: [
      { participant: { address: ME } },
      { participant: { address: BOB, avatarImageUrl: {}, displayName: {}, username: 'Bob' } },
    ],
  } as unknown as DmConversation;
  expect(replyPeer(thread, 'c1', ME, BOB)).toEqual({ address: BOB, name: 'Bob', avatar: undefined });
  expect(replyPeer(thread, 'c1', ME, 'other')).toBeNull();
  expect(replyPeer(thread, 'old', ME, BOB)).toBeNull();
});
