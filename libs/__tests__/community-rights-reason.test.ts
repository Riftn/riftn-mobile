import { previewAvailable, rightSource, rightsCopy } from '../community-rights-reason';

const member = { role: 'member', community_id: 'a', status: 'active', muted_until: '2026-03-20T00:00:00Z' };
const until = Date.parse(member.muted_until);

describe('permission explanations', () => {
  it('keeps the existing target, role and membership boundaries', () => {
    expect(previewAvailable(true, 'a', member)).toBe(true);
    expect(previewAvailable(false, 'a', member)).toBe(false);
    expect(previewAvailable(true, 'b', member)).toBe(false);
    expect(previewAvailable(true, 'a', { ...member, role: 'owner' })).toBe(false);
    for (const status of ['pending', 'banned', 'removed']) {
      expect(previewAvailable(true, 'a', { ...member, status })).toBe(false);
    }
  });

  it('explains active mutes only on the three posting flags', () => {
    for (const flag of ['send_media', 'send_messages', 'embed_links']) {
      expect(rightSource(member, flag, until - 1)).toBe('mute');
      expect(rightSource(member, flag, until)).toBe('defaults');
    }
    expect(rightSource(member, 'add_members', until - 1)).toBe('defaults');
    expect(rightSource({ ...member, muted_until: 'invalid' }, 'send_media', until)).toBe('defaults');
  });

  it('distinguishes explicit admin denials from inheritance and ignores stray member overrides', () => {
    const permissions = { pin_messages: false, change_info: true };
    const admin = { ...member, role: 'admin', permissions };
    expect(previewAvailable(true, 'a', admin)).toBe(true);
    expect(rightSource(admin, 'send_messages', until - 1)).toBe('defaults');
    expect(rightSource(admin, 'pin_messages')).toBe('override');
    expect(rightSource(admin, 'change_info')).toBe('override');
    expect(rightSource({ ...member, permissions }, 'change_info')).toBe('defaults');
    expect(rightsCopy('fr-CA').no).toBe('Refusé');
    expect(rightsCopy('xx').mute).toBe('Active mute');
  });
});
