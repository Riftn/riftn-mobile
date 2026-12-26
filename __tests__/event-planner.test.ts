import { localRange, planEvents, plannerLabels, togglePlan } from '../libs/event-planner';
import { selectedCalendar } from '../libs/community-calendar';

const now = new Date('2029-01-02T10:00:00Z');
const event = (id: number, start: string, end: string | null = null) => ({
  event_number: id, community_id: 'room-' + id, starts_at: '2029-01-02T' + start + ':00Z',
  ends_at: end && '2029-01-02T' + end + ':00Z', title: 'Meet, ' + id, is_private: false, gate_fee: 0,
});
const a = event(1, '11:00', '15:00');
const b = event(2, '11:30');
const c = event(3, '13:00');
const d = event(4, '15:00');
const all = new Set([1, 2, 3, 4]);

describe('cross-community calendar', () => {
  it('finds nested conflicts but allows touching endpoints', () => {
    const plan = planEvents([b, a, d, b, c], all, now);
    expect(plan.count).toBe(4);
    expect(plan.eligible).toEqual([a, b, c, d]);
    expect([...plan.conflicts].sort()).toEqual([1, 2, 3]);
    const reduced = togglePlan(all, 1);
    expect(all.size).toBe(4);
    expect(planEvents([a, b, c, d], reduced, now).conflicts.size).toBe(0);
    expect(togglePlan(reduced, 1)).toEqual(all);
  });

  it('exports selected times only by default across rooms with a one-hour fallback', () => {
    const ics = selectedCalendar([a, b, b, c], new Set([1, 2]), false, now)!;
    expect(ics.match(/BEGIN:VEVENT/g)).toHaveLength(2);
    expect(ics).toContain('SUMMARY:Riftn');
    expect(ics).toContain('DTEND:20290102T123000Z');
    expect(ics).not.toMatch(/Meet|room-|URL:|event-3@/);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
  });

  it('rejects stale selections, paid or private rows and invalid intervals at download time', () => {
    const hidden = [{ ...a, gate_fee: 3 }, { ...b, is_private: true }, event(3, '09:30'),
      event(4, '12:00', '11:00'), { ...a, starts_at: 'bad' }, { ...b, event_number: 0 }];
    expect(planEvents(hidden, all, now).eligible).toEqual([]);
    expect(selectedCalendar(hidden, all, true, now)).toBeNull();
    expect(selectedCalendar([a], new Set([2]), true, now)).toBeNull();
    expect(selectedCalendar([a], all, true, new Date('2029-01-02T12:00:00Z'))).toBeNull();
  });

  it('escapes opt-in titles and keeps a stable event identity', () => {
    const ics = selectedCalendar([{ ...a, title: 'Music, games\r\nURL:surprise' }], all, true, now)!;
    expect(ics).toContain('UID:event-1@riftn.com');
    expect(ics).toContain('SUMMARY:Music\\, games\\nURL:surprise');
    expect(ics).not.toContain('\r\nURL:');
  });

  it('formats the calendar in each supported language with fallback', () => {
    for (const language of ['en', 'fr-FR', 'es', 'nl', 'tr', 'ar', 'other_language']) {
      expect(localRange(b, language)).toContain(' – ');
      expect(Object.values(plannerLabels(language)).every(Boolean)).toBe(true);
    }
  });
});
