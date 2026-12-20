/**
 * Replying to a message without opening the chat: from the Reply box on the
 * phone's own notification, or from the in-app message banner.
 *
 * Sent over HTTP (POST /dm/quick-reply), not the chat socket: a reply typed
 * into a notification can wake the app in the background, where no socket is
 * open. The server runs the same checks as any message and pushes the line to
 * every open chat screen, the sender's own included.
 *
 * An encrypted chat gets the sealed envelope, exactly like a line sent by hand.
 * When the keys are not at hand the reply is refused rather than sent in the
 * clear, and the caller keeps the draft.
 */
import { apiClient } from './api.client';
import { getAuthUser, getAuthToken, tokenAddress } from './auth.utils';
import { getConversation } from '../services/dm/dm.api';
import { encryptForPeer } from './dm-e2ee/keys';
import { chatWantsEncryption } from './dm-e2ee/encrypt-choice';

export type QuickReplyResult = { dmId: string; status: 'sent' | 'queued'; messageId?: string };

/** The reply cannot go from here (group, encrypted chat locked, another account): open the chat. */
export class QuickReplyNeedsChatError extends Error {
  readonly needsChat = true;
}

// A rejected identity or thread must never be used to store or route a draft.
class UnsafeReplyTargetError extends QuickReplyNeedsChatError {
  readonly unsafeTarget = true;
}

export function needsChat(error: unknown): boolean {
  return !!(error as { needsChat?: boolean })?.needsChat;
}

const lower = (value: unknown) => (typeof value === 'string' ? value.toLowerCase() : '');

export async function sendQuickReply(input: {
  conversationId: string;
  text: string;
  /** Address the push was sent to; a reply never goes out from a different account. */
  recipient: string;
  actorAddress?: string;
}): Promise<QuickReplyResult> {
  const text = (input.text || '').trim();
  if (!text || !input.conversationId || !/^[\w-]+$/.test(input.conversationId)) throw new Error('Write a message first.');

  const user = await getAuthUser<{ address?: string; walletAddress?: string }>().catch(() => null);
  const me = tokenAddress(await getAuthToken().catch(() => null));
  if (!me || (lower(user?.address) !== me && lower(user?.walletAddress) !== me)) throw new UnsafeReplyTargetError('Not signed in');
  if (lower(input.recipient) !== me) throw new UnsafeReplyTargetError('Another account');

  const conversation = await getConversation(input.conversationId);
  const members = conversation.participants.map(p => lower(p.participant?.address));
  if (conversation._id !== input.conversationId || conversation.conversationType !== 'dm'
    || members.length !== 2 || !members.includes(me)) {
    throw new UnsafeReplyTargetError('Invalid direct conversation');
  }
  const peer = members.find(address => address && address !== me);
  if (!peer || (input.actorAddress && lower(input.actorAddress) !== peer)) throw new UnsafeReplyTargetError('No one to reply to');

  let content = text;
  if (await chatWantsEncryption(input.conversationId, peer)) {
    const sealed = await encryptForPeer(peer, text);
    if (!sealed) throw new QuickReplyNeedsChatError('Encrypted chat');
    content = sealed;
  }

  const res = await apiClient.post<{ result: QuickReplyResult }>(
    '/dm/quick-reply',
    { dmId: input.conversationId, content },
    { isAuthRequired: true, expectedAddress: me },
  );
  if (res?.result?.dmId !== input.conversationId || !['sent', 'queued'].includes(res.result.status)) {
    throw new Error('Reply was not confirmed');
  }
  return res.result;
}
