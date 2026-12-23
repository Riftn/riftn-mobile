import { ownershipKind } from '../../libs/ownership-kind';

it('keeps individual copies separate even at exactly 1,000 copies', () => {
  expect(ownershipKind({}, { nftOnly: true, supply: 1500 })).toBe('nft');
  expect(ownershipKind({}, { madeInCreate: true, supply: 1000 })).toBe('nft');
  expect(ownershipKind({ creationKind: 'nft' }, { supply: 1 })).toBe('nft');
});

it('requires a verified supply before showing post fractions', () => {
  expect(ownershipKind({})).toBe('unverified');
  expect(ownershipKind({}, { supply: 1500 })).toBe('unverified');
  expect(ownershipKind({}, { supply: 1000 })).toBe('fraction');
  expect(ownershipKind({ nftOnly: true }, { creationKind: 'fraction', supply: 1000 })).toBe('fraction');
});
