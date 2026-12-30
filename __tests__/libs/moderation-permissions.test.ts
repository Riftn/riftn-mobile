import { resolvePermission } from '../../libs/community-permissions';

jest.mock('../../config/storefront', () => ({ IS_APP_STORE_BUILD: false }));
jest.mock('../../i18n/copy', () => ({ translateCopy: (_key: string, opt: { defaultValue: string }) => opt.defaultValue }));

const defaults = { default_permissions: { send_messages: true, send_media: true, embed_links: true, add_members: true } };
const future = '2999-01-01T00:00:00Z';
const past = '2000-01-01T00:00:00Z';
type Permission = Parameters<typeof resolvePermission>[2];

function can(right: Permission, fields: Record<string, unknown> = {}) {
  const member = { status: 'active', role: 'member', ...fields };
  return resolvePermission(defaults as never, member as never, right);
}

describe('community moderation rights', () => {
  it('requires an active member even for an owner', () => {
    expect(resolvePermission(defaults as never, null, 'restrict_members')).toBe(false);
    expect(can('restrict_members', { role: 'owner', status: 'pending' })).toBe(false);
    expect(can('restrict_members', { role: 'owner' })).toBe(true);
    expect(can('restrict_members', { permissions: { restrict_members: true } })).toBe(false);
  });

  it('keeps moderator access explicit and rejects missing grants', () => {
    expect(can('restrict_members')).toBe(false);
    expect(can('restrict_members', { role: 'admin' })).toBe(false);
    expect(can('restrict_members', { role: 'admin', permissions: { restrict_members: true } })).toBe(true);
    expect(can('restrict_members', { role: 'admin', permissions: { restrict_members: false } })).toBe(false);
  });

  it('resolves timed restrictions at read time', () => {
    const banned = { role: 'owner', status: 'banned' };
    expect(can('restrict_members', banned)).toBe(false);
    expect(can('restrict_members', { ...banned, banned_until: 'invalid' })).toBe(false);
    expect(can('restrict_members', { ...banned, banned_until: future })).toBe(false);
    expect(can('restrict_members', { ...banned, banned_until: past })).toBe(true);
  });

  it('distinguishes muting, inherited defaults and explicit admin overrides', () => {
    const muted = { muted_until: future };
    for (const right of ['send_messages', 'send_media', 'embed_links'] as const) {
      expect(can(right, muted)).toBe(false);
      expect(can(right, { muted_until: past })).toBe(true);
      expect(can(right, { ...muted, role: 'admin' })).toBe(true);
      expect(can(right, { role: 'admin', permissions: { [right]: false } })).toBe(false);
    }
    expect(can('add_members', muted)).toBe(true);
  });
});
