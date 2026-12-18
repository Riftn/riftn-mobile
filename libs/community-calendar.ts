type EventTime = {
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

export function calendarEntry(event: EventTime, link: string, now = new Date()) {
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
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Riftn//Events//EN',
    'BEGIN:VEVENT', 'UID:event-' + event.event_number + '@riftn.com',
    'DTSTAMP:' + stamp(now), 'DTSTART:' + from, 'DTEND:' + to,
    'SUMMARY:' + escapeField(title), ...details,
    'BEGIN:VALARM', 'TRIGGER:-PT10M', 'ACTION:DISPLAY',
    'DESCRIPTION:' + escapeField(title), 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR', '',
  ].map(fold).join('\r\n');
  const google = 'https://calendar.google.com/calendar/render?action=TEMPLATE&dates=' + from + '/' + to +
    '&text=' + encodeURIComponent(title) + (publicLink ? '&details=' + encodeURIComponent(link) : '');
  return { title, ics, google };
}
