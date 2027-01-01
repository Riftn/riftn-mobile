import { avatarSettings, avatarTarget } from '../../libs/avatar-nft';

const asset = { chainId: 8453, contract: '0x' + 'a'.repeat(40), tokenId: '9007199254740993', standard: 'erc1155' } as const;

it('opens only chain, contract and token and preserves the exact token ID', () => {
  const latest = { publicTimeZone: 'UTC', other: 7 };
  const saved = avatarSettings(latest, asset);
  expect(avatarTarget(saved.avatarNft)).toEqual({ chain: 8453, contract: asset.contract, token: asset.tokenId });
  expect(avatarSettings(saved, null)).toEqual(latest);
  expect(latest).toEqual({ publicTimeZone: 'UTC', other: 7 });
});

it('refuses arbitrary destinations and invalid identifiers', () => {
  for (const raw of ['https://example.invalid/', '1:0xabc:12', '1:' + asset.contract + ':1?x=2',
    '999:' + asset.contract + ':1', '1:' + asset.contract + ':' + (2n ** 256n), '1:0x' + '0'.repeat(40) + ':2']) {
    expect(avatarTarget(raw)).toBeNull();
  }
});

it('never evicts other keys or truncates settings', () => {
  const full = Object.fromEntries(Array.from({ length: 32 }, (_, i) => [String(i), i]));
  expect(() => avatarSettings(full, asset)).toThrow();
  expect(() => avatarSettings({ note: 'a'.repeat(501) }, asset)).toThrow();
  delete full['0'];
  const saved = avatarSettings(full, asset);
  expect(Object.keys(avatarSettings(saved, asset))).toHaveLength(32);
  expect(avatarSettings(saved, null)).toEqual(full);
});
