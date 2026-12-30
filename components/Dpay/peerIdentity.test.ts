import { identityMessage, signer } from './peerIdentityApi';

it('binds the exact target and the empty body hash to a short-lived status signature', () => {
  const target = '/v3/identity?platform=paypal&callerAddress=0xabc';
  expect(identityMessage('0xABC', target, '', '123')).toBe([
    'Peer API request v1', 'Audience: peer-prod', 'Wallet: 0xabc', 'Method: GET',
    'Target: ' + target,
    'Body SHA-256: e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    'Expires: 123',
  ].join('\n'));
});

it('rejects a disconnected or changed wallet', async () => {
  await expect(signer(null)).rejects.toThrow();
  await expect(signer({ request: async () => ['0x' + '1'.repeat(40)] }, '0x' + '2'.repeat(40))).rejects.toThrow();
});
