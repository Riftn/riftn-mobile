import { clearOpenConversation, isConversationOpen, setOpenConversation } from '../../libs/activeChat';

test('tracks the chat on screen', () => {
  expect(isConversationOpen('a')).toBe(false);
  setOpenConversation('a');
  expect(isConversationOpen('a')).toBe(true);
  expect(isConversationOpen('b')).toBe(false);
  // A newer chat took over before the old one blurred: the old clear is a no-op.
  setOpenConversation('b');
  clearOpenConversation('a');
  expect(isConversationOpen('b')).toBe(true);
  clearOpenConversation('b');
  expect(isConversationOpen('b')).toBe(false);
  expect(isConversationOpen(undefined)).toBe(false);
});

it('keeps alerts for a different saved account in the same group', () => {
  setOpenConversation('group', '0xABC');
  expect(isConversationOpen('group', '0xabc')).toBe(true);
  expect(isConversationOpen('group', '0xdef')).toBe(false);
  expect(isConversationOpen('group')).toBe(true);
  setOpenConversation('group', '0xdef');
  clearOpenConversation('group', '0xABC');
  expect(isConversationOpen('group', '0xdef')).toBe(true);
  clearOpenConversation('group', '0xdef');
});

it('keeps a targeted alert when the current account is unknown', () => {
  setOpenConversation('group');
  expect(isConversationOpen('group', '0xabc')).toBe(false);
  clearOpenConversation('group');
});
