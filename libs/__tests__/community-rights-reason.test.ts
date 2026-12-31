import { inRoster, previewAvailable, rightSource, rightsCopy, rosterCopy, rosterFilters } from '../community-rights-reason';

const member = { role: 'member', community_id: 'a', status: 'active', muted_until: '2026-03-20T00:00:00Z' };
const until = Date.parse(member.muted_until);

describe('permission explanations', () => {
  it('keeps staff and ordinary members distinct and removes expired mutes', () => {
    const roster = ['owner', 'admin', 'member'].map(role => ({ ...member, role, muted_until: null }));
    expect(roster.filter(row => inRoster(row, 'staff', until)).map(row => row.role)).toEqual(['owner', 'admin']);
    expect(roster.filter(row => inRoster(row, 'members', until)).map(row => row.role)).toEqual(['member']);
    expect(inRoster(member, 'all', until)).toBe(true);
    expect(inRoster(member, 'muted', until - 1)).toBe(true);
    expect(inRoster(member, 'muted', until)).toBe(false);
    expect(inRoster({ ...member, muted_until: 'bad' }, 'muted', until)).toBe(false);
    for (const status of ['pending', 'banned', 'removed']) {
      expect(rosterFilters.some(key => inRoster({ ...member, status }, key, until - 1))).toBe(false);
    }
    for (const locale of ['en', 'fr-CA', 'nl', 'es', 'ar', 'tr']) {
      const labels = rosterCopy(locale);
      expect(new Set(rosterFilters.map(key => labels[key])).size).toBe(4);
      expect(labels.channel.length).toBeGreaterThan(30);
    }
    expect(rosterCopy('zz')).toEqual(rosterCopy('en'));
  });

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
