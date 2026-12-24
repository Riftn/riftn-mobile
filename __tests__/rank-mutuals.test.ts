import { interactionScores, rankMutuals } from '../libs/rank-mutuals';

it('ranks before truncating and preserves recent order on ties', () => {
  const items = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'].map(address => ({
    address, avatarImageUrl: 'efg'.includes(address) ? 'photo' : ' ',
  }));
  const scores = interactionScores(['H', 'g'], ['F', 'f', 'c']);
  expect(rankMutuals(items, item => item, scores).map(item => item.address))
    .toEqual(['g', 'f', 'h', 'e', 'c']);
  expect(rankMutuals(items, item => item, new Map()).map(item => item.address))
    .toEqual(['e', 'f', 'g', 'a', 'b']);
  expect(items[0].address).toBe('a');
});
