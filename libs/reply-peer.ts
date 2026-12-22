import type { DmConversation } from '../services/dm/dm.types';

const addressOf = (value: unknown) => typeof value === 'string' ? value.toLowerCase() : '';

/**
 * Use the same verified peer for the banner preview and the fresh lookup at send time.
 * The server only answers this lookup for one-to-one chats and may leave the
 * type out; a missing type is a direct chat, any other type is refused.
 */
export function replyPeer(
  conversation: DmConversation | null | undefined,
  conversationId: string,
  account: string,
  actorAddress?: string,
) {
  if (!account || conversation?._id !== conversationId || (conversation.conversationType ?? 'dm') !== 'dm'
    || !Array.isArray(conversation.participants) || conversation.participants.length !== 2) return null;

  const users = conversation.participants.map(row => row?.participant);
  if (!users.some(user => addressOf(user?.address) === account)) return null;
  const peer = users.find(user => addressOf(user?.address) !== account);
  const address = addressOf(peer?.address);
  if (!peer || !address.trim() || (actorAddress && addressOf(actorAddress) !== address)) return null;

  return {
    address,
    avatar: typeof peer.avatarImageUrl === 'string' ? peer.avatarImageUrl : undefined,
    name: typeof peer.displayName === 'string' && peer.displayName
      ? peer.displayName : typeof peer.username === 'string' ? peer.username : undefined,
  };
}
