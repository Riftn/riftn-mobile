import { calendarEntry, upcomingCalendar } from '../libs/community-calendar';
import { availableTimes } from '../libs/community-extras';
import { linkedDraft, localSuggestions, publicRoom, sessionLabels, sprintEnd, sprintInvite } from '../libs/community-sessions';

const now = new Date('2029-01-01T22:59:30.000Z');
const start = now.getTime();
const link = (n: number) => 'https://riftn.com/events/' + n;
const event = {
  community_id: 'a', event_number: 1, title: 'New year', is_private: false, gate_fee: 0,
  starts_at: '2029-01-02T08:00:00Z', ends_at: null,
};

describe('community sessions', () => {
  it('limits public features to communities without access restrictions', () => {
    expect(publicRoom({ is_private: false, entry_price: '0' })).toBe(true);
    for (const rule of [{ is_private: true }, { entry_price: '1' }, { holder_gate_token: 'token' },
      { subscriber_plan_id: 'paid' }, { entry_price: 'bad' }]) {
      expect(publicRoom({ ...event, ...rule })).toBe(false);
    }
  });

  it('keeps links with their own quote and does not ping the author', () => {
    const source = { author: '@A', text: 'line\ntwo', link: 'https://riftn.com/communities/a?tab=chat&msg=1' };
    const first = linkedDraft('answer', source)!;
    const second = linkedDraft(first, { ...source, link: source.link + '2' })!;
    expect(second).toContain('＠A · line two\n' + source.link + '2\n' + first);
    expect(second.endsWith('answer')).toBe(true);
    expect(second).not.toContain('@A');
    expect(linkedDraft('x'.repeat(20000), source)).toBeNull();
    expect(linkedDraft('', { ...source, link: '' })).toBeNull();
  });

  it('uses the same UTC deadline for every language and for late joiners', () => {
    for (const lang of ['en', 'fr-FR', 'es', 'nl', 'ar', 'tr', 'constructor']) {
      const invite = sprintInvite(25, lang, start);
      expect(Object.values(sessionLabels(lang)).every(Boolean)).toBe(true);
      expect(sprintEnd(invite, start)).toBe(start + 1500000);
      expect(sprintEnd(invite, start + 900000)).toBe(start + 1500000);
      expect(sprintEnd(invite, start + 1500000)).toBeNull();
    }
  });

  it('rejects invalid dates, unknown formats, pasted content and distant deadlines', () => {
    const valid = sprintInvite(15, 'en', start);
    for (const invalid of [valid + ' https://example.org', '> ' + valid, valid.replace('2029-01-01', '2029-02-29'),
      sprintInvite(30, 'en', start), '✍️ Riftn · 2029-01-01 23:02:00 UTC\nother']) {
      expect(sprintEnd(invalid, start)).toBeNull();
    }
  });

  it('converts only complete numbered availability suggestions', () => {
    const times = availableTimes('2029-03-05 13:15\n2029-03-08 09:00')!;
    const local = localSuggestions(times, 'en-US')!;
    expect(local.split('\n')).toHaveLength(2);
    expect(local).toContain('1️⃣');
    expect(local).toContain('2️⃣');
    expect(local).toContain('2029');
    expect(localSuggestions(times + '\nother', 'en')).toBeNull();
    expect(localSuggestions('1️⃣ 2029-02-29 12:00 UTC', 'en')).toBeNull();
    expect(localSuggestions('2️⃣ 2029-02-28 12:00 UTC', 'en')).toBeNull();
  });
});

describe('community calendar', () => {
  it('combines events in one calendar and retains single-event identifiers', () => {
    const two = { ...event, event_number: 2, title: 'Test,\nEND:VEVENT' };
    const data = upcomingCalendar([event, two, event], 'a', link, now)!;
    expect(data.count).toBe(2);
    expect(data.ics.match(/BEGIN:VCALENDAR/g)).toHaveLength(1);
    expect(data.ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(data.ics.match(/\r\nEND:VEVENT\r\n/g)).toHaveLength(2);
    expect(data.ics).toContain('URL:' + link(2));
    expect(data.ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(upcomingCalendar([event], 'a', link, now)?.ics).toBe(calendarEntry(event, link(1), now)?.ics);
  });

  it('omits private, paid, stale, malformed and cross-community events', () => {
    const rows = [{ is_private: true }, { gate_fee: 1 }, { gate_fee: NaN }, { community_id: 'b' },
      { starts_at: '2026-01-01T10:00:00Z' }, { starts_at: 'bad' }, { ends_at: '2029-01-01T08:00:00Z' },
      { event_number: -1 }].map(row => ({ ...event, ...row, title: 'Hidden' }));
    expect(upcomingCalendar(rows, 'a', link, now)).toBeNull();
    expect(upcomingCalendar([...rows, event], 'a', link, now)?.ics).not.toContain('Hidden');
    expect(upcomingCalendar([event], '', link, now)).toBeNull();
  });
});
