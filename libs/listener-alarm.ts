export type ListenerAlarm = { room: string; at: number };

export function activeAlarm(alarm: ListenerAlarm | null, room?: string, role?: string | null) {
  return alarm && room && alarm.room === room && role === 'listener' ? alarm : null;
}

export function alarmLabel(at: number) {
  const d = new Date(at);
  return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
}
