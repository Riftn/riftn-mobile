import { clearDraft, dmDraftKey, flushDrafts, readDraft, writeDraft } from './draft-cache';
import type { DmConversation } from '../services/dm/dm.types';

function key(recipient: string, id: string) {
  return `${recipient.toLowerCase()}|notification-reply:${id}`;
}

export function keepReply(recipient: string, id: string, text: string) {
  const scope = key(recipient, id);
  const existing = readDraft(scope);
  writeDraft(scope, existing ? `${existing}\n${text}` : text);
  flushDrafts();
}

export function restoreReply(address: string, conversation: DmConversation) {
  const scope = key(address, conversation._id);
  const text = readDraft(scope);
  if (!text || conversation.conversationType !== 'dm') return;
  const members = conversation.participants.map(p => p.participant?.address?.toLowerCase());
  if (members.length !== 2 || !members.includes(address)) return;
  const draft = dmDraftKey(address, members.find(member => member !== address));
  // Leave an existing composer draft alone. Try again on the next visit.
  if (!draft || readDraft(draft)) return;
  writeDraft(draft, text);
  clearDraft(scope);
  flushDrafts();
}
