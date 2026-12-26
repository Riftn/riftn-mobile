import { availableTimes, countWords, nextWeek, outgoing, quoteDraft, remainingTime, roomLabels, sharedGames } from '../libs/community-extras';
import { activeAlarm, alarmLabel } from '../libs/listener-alarm';
import { datedTime, eventPreset, eventTime, restoreEvent, savePreset } from '../libs/event-presets';

describe('community sharing', () => {
  it('keeps earlier quotes and the original draft, without re-tagging anyone', () => {
    const first = quoteDraft('Reply', 'A', 'Ask @pat\nnow');
    const next = quoteDraft(first!, 'B', '/admin');
    expect(next).toBe('> B · /admin\n> A · Ask ＠pat now\nReply');
    expect(quoteDraft('x'.repeat(19999), 'A', 'hello')).toBeNull();
    expect(quoteDraft('', 'A', '  ')).toBeNull();
    expect(quoteDraft('', '', 'x'.repeat(359) + '😀')).toEqual('> ' + 'x'.repeat(359) + '…\n');
  });

  it('preserves functional arguments, signed links and fenced code', () => {
    const url = 'https://example.org/a?x=3&utm_source=t&x=5#part';
    expect(outgoing(url, false)).toBe(url);
    expect(outgoing(url, true)).toBe('https://example.org/a?x=3&x=5#part');
    const signed = 'https://example.org/a?utm_medium=x&X-Amz-Signature=abcd';
    expect(outgoing(signed, true)).toBe(signed);
    const code = '```\n' + url + '\n```';
    expect(outgoing(code, true)).toBe(code);
  });

  it('compares all player lists and preserves the first spelling', () => {
    expect(sharedGames('Tetris, Go, GO, Mini Golf\ngo,mini  golf, Frog\nGO، Mini Golf')).toEqual(['Go', 'Mini Golf']);
    expect(sharedGames('Go\nChess')).toEqual([]);
    expect(sharedGames('Go, Chess')).toBeNull();
    expect(sharedGames('Go\n,')).toBeNull();
    expect(sharedGames('X\n'.repeat(33))).toBeNull();
  });

  it('converts real local dates to deduplicated chronological UTC options', () => {
    const local = new Date(2028, 1, 29, 13, 30);
    expect(availableTimes('2028-02-29 13:30\n2028-02-29 13:30')).toBe('1️⃣ ' + local.toISOString().slice(0, 16).replace('T', ' ') + ' UTC');
    for (const bad of ['2027-02-29 13:30', '2027-01-01 24:30', '', '2027-01-01 12:00\n'.repeat(7)]) {
      expect(availableTimes(bad)).toBeNull();
    }
  });

  it('uses the six room languages and falls back for unsupported language keys', () => {
    for (const code of ['ar', 'es', 'fr', 'nl', 'tr']) {
      const labels = roomLabels(code + '-XX');
      expect(labels.week).not.toBe(roomLabels('en').week);
      expect(Object.values(labels).every(Boolean)).toBe(true);
    }
    expect(roomLabels('constructor')).toEqual(roomLabels('en'));
  });

  it('handles elapsed sprints and blank drafts', () => {
    expect(countWords('   ')).toBe(0);
    expect(countWords('two words\nمرحبا')).toBe(3);
    expect(remainingTime(60001, 0)).toBe('1:01');
    expect(remainingTime(900, 1100)).toBe('0:00');
  });
});

describe('listening and events', () => {
  it('never applies an alarm after leaving, switching rooms or taking the stage', () => {
    const alarm = { room: 'a', at: new Date(2026, 11, 12, 8, 1).getTime() };
    expect(activeAlarm(alarm, 'a', 'listener')).toBe(alarm);
    expect(alarmLabel(alarm.at)).toBe('08:01');
    expect(activeAlarm(alarm, 'b', 'listener')).toBeNull();
    expect(activeAlarm(alarm, undefined, 'listener')).toBeNull();
    for (const role of ['host', 'speaker', null]) expect(activeAlarm(alarm, 'a', role)).toBeNull();
    expect(activeAlarm(null, 'a', 'listener')).toBeNull();
  });

  it('retains the time and duration without persisting identifiers, access, date or price', () => {
    const start = new Date(2026, 11, 31, 23, 15);
    const end = new Date(2027, 0, 1, 1, 15);
    const item = eventPreset(' Room ', 'Details', 'Here', start, end)!;
    expect(item).toEqual({ title: 'Room', description: 'Details', location: 'Here', hour: 23, minute: 15, duration: 7200000 });
    const dates = restoreEvent(item, nextWeek(start));
    expect(dates.start).toEqual(new Date(2027, 0, 7, 23, 15));
    expect(dates.end).toEqual(new Date(2027, 0, 8, 1, 15));
    expect(start.getDate()).toBe(31);
    expect(eventTime(dates.end!)).toBe('01:15');
    expect(datedTime(start, '23:15')).toEqual(start);
    expect(datedTime(start, '24:00')).toBeUndefined();
    expect(datedTime(undefined, '09:00')).toBeUndefined();
  });

  it('rejects invalid intervals, updates duplicate titles and bounds local storage', () => {
    const now = new Date(2027, 0, 3, 10, 0);
    expect(eventPreset('', '', '', now)).toBeNull();
    expect(eventPreset('Test', '', '', now, now)).toBeNull();
    expect(eventPreset('Test', '', '', new Date(NaN))).toBeNull();
    const item = eventPreset('Test', '', '', now)!;
    const rows = savePreset([item], { ...item, location: 'There' });
    expect(rows).toHaveLength(1);
    expect(rows[0].location).toBe('There');
    expect(restoreEvent(item, undefined, now)).toEqual({ start: new Date(2027, 0, 4, 10), end: null });
    expect(savePreset(Array.from({ length: 8 }, (_, i) => ({ ...item, title: String(i) })), item)).toHaveLength(8);
  });
});
