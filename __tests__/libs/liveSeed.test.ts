import { liveSeed } from '../../libs/liveSeed';

it('opens a live on what the tapped post already says', () => {
  const seed = liveSeed({
    name: 'Night stream', minter: '0xabc', minterDisplayName: 'Briskee', minterUsername: 'briskee',
    minterAvatarUrl: 'face.jpg', stream: { totalTips: 1200 },
  });
  expect(seed.title).toBe('Night stream');
  expect(seed.tips).toBe(1200);
  expect(seed.creator).toMatchObject({ address: '0xabc', username: 'briskee', displayName: 'Briskee', avatarImageUrl: 'face.jpg' });
});

it('keeps the placeholders when the post names nobody', () => {
  expect(liveSeed(undefined)).toEqual({ creator: null, title: '', tips: 0 });
  expect(liveSeed({ minter: '0xabc' }).creator).toBeNull();
});
