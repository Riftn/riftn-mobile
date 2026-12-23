export type EventPreset = {
  title: string; description: string; location: string;
  hour: number; minute: number; duration: number | null;
};

export function eventPreset(title: string, description: string, location: string, start: Date, end?: Date | null): EventPreset | null {
  if (!title.trim() || !Number.isFinite(start.getTime())) return null;
  const duration = end ? end.getTime() - start.getTime() : null;
  if (duration !== null && (!Number.isFinite(duration) || duration <= 0)) return null;
  return { title: title.trim(), description, location, hour: start.getHours(), minute: start.getMinutes(), duration };
}

export function restoreEvent(item: EventPreset, selected: Date | undefined, now = new Date()) {
  const start = new Date((selected ?? now).getTime());
  start.setHours(item.hour, item.minute, 0, 0);
  if (!selected && start <= now) start.setDate(start.getDate() + 1);
  return { start, end: item.duration === null ? null : new Date(start.getTime() + item.duration) };
}

export function eventTime(date: Date) {
  return String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
}

export function datedTime(date: Date | undefined, time: string) {
  if (!date || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return undefined;
  const value = new Date(date.getTime());
  value.setHours(Number(time.slice(0, 2)), Number(time.slice(-2)), 0, 0);
  return eventTime(value) === time ? value : undefined;
}

export function savePreset(previous: EventPreset[], item: EventPreset) {
  return [item, ...previous.filter(row => row.title !== item.title)].slice(0, 8);
}
