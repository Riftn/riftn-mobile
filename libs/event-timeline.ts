/**
 * What the Events page puts first and in what order: the next event, then one
 * list with everything on Riftn that has a time (events, Stages and lives).
 * Same rules on the web (riftn-web src/lib/event-timeline.ts).
 */
export interface TimedEvent {
  id: string;
  title: string;
  starts_at: string;
  ends_at: string | null;
  is_private: boolean;
}

export interface TimedStage {
  id: string;
  title: string;
  scheduled_at?: string | null;
  host_username?: string | null;
}

export interface TimedStream {
  id: string;
  title: string;
}

export type TimelineItem<E extends TimedEvent, S extends TimedStage, L extends TimedStream> =
  | { kind: 'event'; key: string; at: number; event: E; past: boolean }
  | { kind: 'stage'; key: string; at: number; stage: S; live: boolean }
  | { kind: 'stream'; key: string; at: number; stream: L };

export interface TimelineGroup<T> {
  /** 'now', or the start of a local day. */
  day: 'now' | number;
  items: T[];
}

/** Finished events kept at the end of the list, so the page is never bare: the last few, none older than a month. */
const PAST_SHOWN = 4;
const PAST_AGE = 31 * 86400000;

const startOfDay = (at: number) => new Date(at).setHours(0, 0, 0, 0);

const isOn = (event: TimedEvent, now: number) =>
  Date.parse(event.starts_at) <= now && !!event.ends_at && Date.parse(event.ends_at) > now;

const isOver = (event: TimedEvent, now: number) => Date.parse(event.ends_at ?? event.starts_at) <= now;

/** The event for the top of the page: one that is on, else the next to start. Private ones stay in the list. */
export function featuredEvent<E extends TimedEvent>(events: readonly E[], now: number): E | null {
  const open = events
    .filter(event => !event.is_private && !isOver(event, now))
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
  return open.find(event => isOn(event, now)) ?? open[0] ?? null;
}

export function buildTimeline<E extends TimedEvent, S extends TimedStage, L extends TimedStream>({ events, past, liveStages, plannedStages, streams, featuredId, now }: {
  events: readonly E[];
  past: readonly E[];
  liveStages: readonly S[];
  plannedStages: readonly S[];
  streams: readonly L[];
  featuredId?: string | null;
  now: number;
}): TimelineGroup<TimelineItem<E, S, L>>[] {
  type Item = TimelineItem<E, S, L>;
  const event = (e: E, over: boolean): Item => ({ kind: 'event', key: `event-${e.id}`, at: Date.parse(e.starts_at), event: e, past: over });

  const open = events.filter(e => e.id !== featuredId && !isOver(e, now));
  const onNow: Item[] = [
    ...streams.map((stream): Item => ({ kind: 'stream', key: `stream-${stream.id}`, at: now, stream })),
    ...liveStages.map((stage): Item => ({ kind: 'stage', key: `stage-${stage.id}`, at: now, stage, live: true })),
    ...open.filter(e => isOn(e, now)).map(e => event(e, false)),
  ];
  const coming: Item[] = [
    ...open.filter(e => !isOn(e, now)).map(e => event(e, false)),
    ...plannedStages.flatMap((stage): Item[] => {
      const at = Date.parse(stage.scheduled_at ?? '');
      return Number.isFinite(at) ? [{ kind: 'stage', key: `stage-${stage.id}`, at, stage, live: false }] : [];
    }),
  ].sort((a, b) => a.at - b.at);
  const done = past
    .filter(e => !e.is_private && isOver(e, now) && now - Date.parse(e.ends_at ?? e.starts_at) < PAST_AGE)
    .sort((a, b) => Date.parse(b.starts_at) - Date.parse(a.starts_at))
    .slice(0, PAST_SHOWN)
    .map(e => event(e, true));

  const groups: TimelineGroup<Item>[] = onNow.length ? [{ day: 'now', items: onNow }] : [];
  // Coming and finished never share a heading, even on the same day: the
  // list runs forward in time first, then back.
  for (const list of [coming, done]) {
    const days: TimelineGroup<Item>[] = [];
    for (const item of list) {
      const day = startOfDay(item.at);
      if (days[days.length - 1]?.day !== day) days.push({ day, items: [] });
      days[days.length - 1].items.push(item);
    }
    groups.push(...days);
  }
  return groups;
}

/** Time left, split for the countdown. Never below zero. */
export function timeLeft(until: number, now: number) {
  const s = Math.max(0, Math.floor((until - now) / 1000));
  return { days: Math.floor(s / 86400), hours: Math.floor(s / 3600) % 24, minutes: Math.floor(s / 60) % 60, seconds: s % 60 };
}

/** Today, tomorrow and yesterday by name (the caller's own words), any other day by its date. */
export function dayName(day: number, now: number, words: { yesterday: string; today: string; tomorrow: string }, locale?: string): string {
  const away = Math.round((day - startOfDay(now)) / 86400000);
  if (Math.abs(away) <= 1) return [words.yesterday, words.today, words.tomorrow][away + 1];
  const sameYear = new Date(day).getFullYear() === new Date(now).getFullYear();
  return new Date(day).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'long', ...(sameYear ? {} : { year: 'numeric' }) });
}

/** A place as typed, or just the site's name when it is a link. */
export function placeName(location: string): string {
  return location.trim().match(/^https?:\/\/(?:www\.)?([^/?#\s]+)\S*$/i)?.[1] ?? location;
}
