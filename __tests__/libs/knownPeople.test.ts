import { knownPerson, rememberAuthor, rememberPeople } from '../../libs/known-people';

it('finds a person by address or @username, whoever listed them', () => {
  rememberPeople([
    { address: '0xAbC0000000000000000000000000000000000001', username: 'Ada', displayName: 'Ada L' },
    { account: '0xabc0000000000000000000000000000000000002', username: 'noor', userDisplayName: 'Noor' },
    null,
  ]);
  expect(knownPerson('0xabc0000000000000000000000000000000000001')?.displayName).toBe('Ada L');
  expect(knownPerson('@ada')?.displayName).toBe('Ada L');
  expect(knownPerson('0xABC0000000000000000000000000000000000002')?.userDisplayName).toBe('Noor');
});

it('keeps the better answer when a later row has neither name nor handle', () => {
  rememberPeople([{ address: '0x01', username: 'kai' }]);
  rememberPeople([{ address: '0x01' }]);
  expect(knownPerson('0x01')?.username).toBe('kai');
  expect(knownPerson('')).toBeNull();
});

it('lets go of the oldest, and of the end of a long list before its top', () => {
  rememberPeople([{ username: 'before' }]);
  rememberPeople(Array.from({ length: 900 }, (_, i) => ({ username: `p${i}` })));
  expect(knownPerson('before')).toBeNull();
  expect(knownPerson('p0')).not.toBeNull();
  expect(knownPerson('p899')).toBeNull();
});

it('knows who made a post, without hiding a fuller row about them', () => {
  rememberAuthor({ minter: '0x0a', mintername: 'mira', minterDisplayName: 'Mira', minterAvatarUrl: 'avatars/a.jpg' });
  expect(knownPerson('mira')?.avatarImageUrl).toBe('avatars/a.jpg');
  rememberPeople([{ address: '0x0b', username: 'jonas', badgeBalance: 5 }]);
  rememberAuthor({ minter: '0x0b', mintername: 'jonas' });
  expect(knownPerson('jonas')?.badgeBalance).toBe(5);
  rememberAuthor(null);
});
