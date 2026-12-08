import { redactDiagnostic } from '../../libs/redactDiagnostic';
it('removes credentials while retaining public identifiers', () => {
  const raw = { tokenId: 45, nested: { privateKey: 'secret', refresh_token: 'secret' },
    stack: 'Bearer secret\n/overlay/secret\n/auth?code=secret', key: '0x' + 'a'.repeat(64) };
  const clean = redactDiagnostic(raw);
  expect(clean.tokenId).toBe(45);
  expect(JSON.stringify(clean)).not.toContain('secret');
  expect(clean.key).toBe('[redacted]');
  expect(raw.nested.privateKey).toBe('secret');
});
