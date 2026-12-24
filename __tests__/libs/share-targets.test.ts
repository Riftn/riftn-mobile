import { groupShareTarget, justWrittenIn, recentShareTargets } from '../../libs/share-targets';

jest.mock('../../libs/misc', () => ({ getAvatarUrl: (url: string) => (url.startsWith('http') ? url : 'default-avatar') }));

const chat = (id: string, sender: string, extra: object = {}) => ({
  _id: id, conversationType: 'dm', createdAt: '', updatedAt: '',
  participants: [
    { participant: { _id: 'me', address: '0xme' } },
    { participant: { _id: id, address: `0x${id}`, displayName: `Name ${id}`, avatarImageUrl: `https://cdn/${id}.webp` } },
  ],
  messages: [{ _id: `m-${id}`, conversation: id, sender }],
  ...extra,
}) as any;

it('offers recent chats, but never requests, blocked people or empty chats', () => {
  const chats = [chat('a', 'a'), chat('b', 'b', { isRequest: true }), chat('c', 'c', { blockList: [{}] }), chat('d', 'd', { messages: [] }), chat('e', 'e')];
  const targets = recentShareTargets(chats, '0xme', 'me');
  expect(targets.map((t) => t.id)).toEqual(['0xme|dm|a', '0xme|dm|e']);
  expect(targets[0]).toMatchObject({ title: 'Name a', avatar: 'https://cdn/a.webp', url: 'https://riftn.com/app/messages/a' });
});

it('stops at eight', () => {
  expect(recentShareTargets(Array.from({ length: 20 }, (_, i) => chat(`c${i}`, 'x')), '0xme', 'me')).toHaveLength(8);
});

it('counts a chat as used only when the last word is yours', () => {
  expect(justWrittenIn([chat('a', 'a')], '0xme', 'me')).toBeNull();
  expect(justWrittenIn([chat('a', 'me')], '0xme', 'me')).toMatchObject({ messageId: 'm-a' });
});

it('leaves the picture out when a group has none', () => {
  expect(groupShareTarget({ slug: 'riftn', name: 'Riftn', avatar_url: null }, '0xme')).toEqual({
    id: '0xme|group|riftn', title: 'Riftn', group: true, url: 'https://riftn.com/app/communities/riftn',
  });
});
