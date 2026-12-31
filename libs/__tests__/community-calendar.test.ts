import { calendarEntry } from '../community-calendar';

describe('community event calendar', () => {
  const event = { event_number: 71, title: 'Weekend, music; live', starts_at: '2026-12-19T23:30:00-03:00', ends_at: null, is_private: false, gate_fee: 0 };
  const link = 'https://riftn.com/app/events/71';

  it('uses UTC, keeps the event link, and defaults to one hour', () => {
    const entry = calendarEntry(event, link)!;
    expect(entry.ics).toContain('DTSTART:20261220T023000Z\r\nDTEND:20261220T033000Z');
    expect(entry.ics).toContain('SUMMARY:Weekend\\, music\\; live');
    expect(entry.ics).toContain('URL:' + link);
    expect(entry.google).toContain(encodeURIComponent(link));
    expect(entry.ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(calendarEntry({ ...event, ends_at: '2026-12-20T04:30:00Z' }, link)?.ics).toContain('DTEND:20261220T043000Z');
  });

  it('keeps restricted event titles and links out of calendar exports', () => {
    for (const restriction of [{ is_private: true }, { gate_fee: 1 }]) {
      const entry = calendarEntry({ ...event, ...restriction }, link)!;
      expect(entry.title).toBe('Riftn');
      expect(entry.ics + entry.google).not.toContain('Weekend');
      expect(entry.ics).not.toContain(link);
      expect(entry.google).not.toContain('details=');
    }
  });

  it('escapes field breaks, folds long lines, and rejects invalid intervals', () => {
    const ics = calendarEntry({ ...event, title: '🎤'.repeat(60) + '\r\nATTENDEE:bad' }, link)!.ics;
    expect(ics).not.toContain('\r\nATTENDEE:');
    expect(ics.replace(/\r\n /g, '')).toContain('🎤'.repeat(60) + '\\nATTENDEE:bad');
    expect(calendarEntry({ ...event, starts_at: 'invalid' }, link)).toBeNull();
    expect(calendarEntry({ ...event, ends_at: event.starts_at }, link)).toBeNull();
  });
});
