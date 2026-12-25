import { buildTimeline, dayName, featuredEvent, placeName, timeLeft } from '../../libs/event-timeline';

const now = new Date(2026, 11, 23, 16, 0).getTime();
const at = (day: number, hour: number) => new Date(2026, 11, day, hour).toISOString();
const event = (id: string, starts_at: string, more: { ends_at?: string; is_private?: boolean } = {}) =>
  ({ id, title: id, starts_at, ends_at: null, is_private: false, ...more });
const none = { events: [], past: [], liveStages: [], plannedStages: [], streams: [], now };

describe('featured event', () => {
  it('takes the soonest public event', () => {
    expect(featuredEvent([event('later', at(30, 9)), event('secret', at(24, 9), { is_private: true }), event('soon', at(25, 9))], now)?.id).toBe('soon');
  });
  it('puts an event that is on before one that starts next', () => {
    expect(featuredEvent([event('next', at(23, 17)), event('on', at(23, 15), { ends_at: at(23, 19) })], now)?.id).toBe('on');
  });
  it('is empty when everything is over', () => {
    expect(featuredEvent([event('old', at(23, 15)), event('old2', at(22, 15), { ends_at: at(23, 15) })], now)).toBeNull();
  });
});

describe('timeline', () => {
  it('runs from now, to what is coming, to what is over', () => {
    const groups = buildTimeline({
      ...none,
      events: [event('top', at(24, 9)), event('b', at(26, 9))],
      past: [event('p1', at(20, 9)), event('p2', at(23, 9)), event('hidden', at(22, 9), { is_private: true })],
      liveStages: [{ id: 's1', title: 's1', scheduled_at: null }],
      plannedStages: [{ id: 's2', title: 's2', scheduled_at: at(23, 20) }, { id: 'bad', title: 'bad', scheduled_at: null }],
      streams: [{ id: 'l1', title: 'l1' }],
      featuredId: 'top',
    });
    expect(groups.map(g => g.items.map(i => i.key))).toEqual([['stream-l1', 'stage-s1'], ['stage-s2'], ['event-b'], ['event-p2'], ['event-p1']]);
    expect(groups[0].day).toBe('now');
    expect(groups[1].day).toBe(groups[3].day);
  });
  it('keeps the last four finished events of the past month', () => {
    const past = [1, 2, 3, 4, 5, 6].map(d => event(`p${d}`, at(d, 9)));
    expect(buildTimeline({ ...none, past: [event('old', new Date(2026, 5, 13).toISOString())] })).toEqual([]);
    expect(buildTimeline({ ...none, past }).flatMap(g => g.items.map(i => i.key))).toEqual(['event-p6', 'event-p5', 'event-p4', 'event-p3']);
  });
  it('shows an event with an end time as on until it ends', () => {
    const on = event('on', at(22, 9), { ends_at: at(24, 9) });
    expect(buildTimeline({ ...none, events: [on] })[0].day).toBe('now');
  });
});

it('splits the time left and stops at zero', () => {
  expect(timeLeft(now + ((2 * 24 + 3) * 3600 + 4 * 60 + 5) * 1000, now)).toEqual({ days: 2, hours: 3, minutes: 4, seconds: 5 });
  expect(timeLeft(now - 5000, now)).toEqual({ days: 0, hours: 0, minutes: 0, seconds: 0 });
});

it('names the days near today', () => {
  const words = { yesterday: 'Yesterday', today: 'Today', tomorrow: 'Tomorrow' };
  const day = (d: number) => new Date(2026, 11, d).getTime();
  expect([22, 23, 24].map(d => dayName(day(d), now, words, 'en'))).toEqual(['Yesterday', 'Today', 'Tomorrow']);
  expect(dayName(day(30), now, words, 'en')).toContain('December');
  expect(dayName(new Date(2027, 2, 12).getTime(), now, words, 'en')).toContain('2027');
});

it('shortens a link to its site', () => {
  expect(placeName('https://www.shotgun.live/fr/events/char')).toBe('shotgun.live');
  expect(placeName('Paris, 11e')).toBe('Paris, 11e');
});
