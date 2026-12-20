export type EventTime = {
  event_number: number;
  starts_at: string;
  ends_at: string | null;
  title: string;
  is_private: boolean;
  gate_fee: number;
};

const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';

function escapeField(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/\r\n?|\n/g, '\\n').replace(/[,;]/g, '\\$&');
}

// Fold at 75 UTF-8 bytes, including the space that continues a line.
function fold(line: string) {
  let output = '';
  let width = 0;
  for (const char of line) {
    const code = char.codePointAt(0)!;
    const bytes = code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4;
    if (width + bytes > 75) {
      output += '\r\n ';
      width = 1;
    }
    output += char;
    width += bytes;
  }
  return output;
}

const header = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Riftn//Events//EN'];
const calendar = (rows: string[]) => [...header, ...rows, 'END:VCALENDAR', ''].map(fold).join('\r\n');

function eventLines(event: EventTime, link: string, now: Date) {
  const start = new Date(event.starts_at);
  if (!Number.isFinite(start.getTime())) return null;
  const end = event.ends_at ? new Date(event.ends_at) : new Date(start.getTime() + 3600000);
  if (!Number.isFinite(end.getTime()) || end <= start) return null;
  const from = stamp(start);
  const to = stamp(end);
  const restricted = event.is_private || event.gate_fee > 0;
  const title = restricted ? 'Riftn' : event.title;
  const publicLink = !restricted && /^https:\/\/[^\s]+$/.test(link);
  const details = publicLink ? ['URL:' + link, 'DESCRIPTION:' + escapeField(link)] : [];
  const rows = [
    'BEGIN:VEVENT', 'UID:event-' + event.event_number + '@riftn.com',
    'DTSTAMP:' + stamp(now), 'DTSTART:' + from, 'DTEND:' + to,
    'SUMMARY:' + escapeField(title), ...details,
    'BEGIN:VALARM', 'TRIGGER:-PT10M', 'ACTION:DISPLAY',
    'DESCRIPTION:' + escapeField(title), 'END:VALARM', 'END:VEVENT',
  ];
  return { rows, title, from, to, publicLink };
}

export function calendarEntry(event: EventTime, link: string, now = new Date()) {
  const data = eventLines(event, link, now);
  if (!data) return null;
  const { rows, title, from, to, publicLink } = data;
  const ics = calendar(rows);
  const google = 'https://calendar.google.com/calendar/render?action=TEMPLATE&dates=' + from + '/' + to +
    '&text=' + encodeURIComponent(title) + (publicLink ? '&details=' + encodeURIComponent(link) : '');
  return { title, ics, google };
}

// Only export the currently visible community. A cache refresh can temporarily leave older rows in memory.
export function upcomingCalendar(events: readonly (EventTime & { community_id: string | null })[],
  communityId: string, link: (id: number) => string, now = new Date()) {
  const seen = new Set<number>();
  const rows: string[] = [];
  for (const event of events) {
    const id = event.event_number;
    if (!communityId || event.community_id !== communityId || event.is_private !== false ||
        event.gate_fee == null || Number(event.gate_fee) !== 0 || !Number.isSafeInteger(id) ||
        id < 1 || seen.has(id) || Date.parse(event.starts_at) < now.getTime()) continue;
    const data = eventLines(event, link(id), now);
    if (!data) continue;
    seen.add(id);
    rows.push(...data.rows);
  }
  return rows.length ? { count: seen.size, ics: calendar(rows) } : null;
}

// Build from the current list again at download time. A stored selection alone
// must never export an event that has been removed, sold or made private.
export function selectedCalendar(events: readonly EventTime[], selected: ReadonlySet<number>,
  titles: boolean, now = new Date()) {
  const rows: string[] = [];
  const seen = new Set<number>();
  for (const event of events) {
    const id = event.event_number;
    if (!selected.has(id) || seen.has(id) || !canPlan(event, now)) continue;
    const data = eventLines({ ...event, title: titles ? event.title : 'Riftn' }, '', now);
    if (!data) continue;
    rows.push(...data.rows);
    seen.add(id);
  }
  return rows.length ? calendar(rows) : null;
}

export function canPlan(event: EventTime, now: Date) {
  const start = Date.parse(event.starts_at);
  return event.is_private === false && event.gate_fee === 0 &&
    Number.isSafeInteger(event.event_number) && event.event_number > 0 &&
    Number.isFinite(start) && start >= now.getTime() &&
    (event.ends_at === null || Date.parse(event.ends_at) > start);
}
