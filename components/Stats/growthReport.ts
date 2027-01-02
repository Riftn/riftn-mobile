/**
 * Community missions
 * ==================
 * Each track is a ladder of milestones. The first one not yet reached is the
 * open mission; the rest of the ladder shows what comes after it. Every rung
 * already reached is a finished mission, dated from the daily history the
 * stats endpoint publishes: the exact day when the history shows it being
 * crossed, or the month of the first recorded day when the history already
 * starts above it.
 *
 * Each track also runs against a clock (UTC): the daily goal until midnight,
 * the monthly goals until the month ends, members until the year ends.
 *
 * Meaningful interactions start again every month. The rules for what counts
 * are the server's; until it sends them, the agents track keeps its place.
 */

interface HistoryRow {
  date: string;
  registered: number;
  total?: number;
  activeDaily?: number | null;
  activeMonthly?: number | null;
  interactions?: { people: number; count: number; month: number };
}

interface Snapshot {
  fetchedAt: string;
  totals: { registered: number; total?: number };
  /** The platform's active counts: the same figures the activity tiles and chart show. */
  active?: { daily: number; monthly: number };
  /** People taking part today and what counts this month; null when it could not be read. */
  interactions?: { peopleToday: number; month: number } | null;
  history: { days: HistoryRow[] };
}

export type MissionKey = 'activeDaily' | 'registered' | 'activeMonthly' | 'agents' | 'interactions';

const tracks: { key: MissionKey; label: string; period: string; steps: number[] }[] = [
  { key: 'activeDaily', label: 'Daily active users', period: 'Today so far', steps: [100, 200, 250, 300, 500, 750, 1000] },
  { key: 'registered', label: 'Members', period: 'All members', steps: [2500, 5000, 7500, 10000] },
  { key: 'activeMonthly', label: 'Monthly active users', period: 'Last 30 days', steps: [250, 500, 750, 1000] },
  { key: 'agents', label: 'Active AI agents', period: 'Last 30 days', steps: [10, 25, 50, 100] },
  { key: 'interactions', label: 'Meaningful interactions', period: 'This month', steps: [500, 1000, 5000, 7500, 10000] },
];

const valid = (n: unknown): n is number => typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;

export interface FinishedMission {
  key: MissionKey;
  label: string;
  target: number;
  /** `YYYY-MM-DD`, or `YYYY-MM` when `month` is set; null when the track keeps no history. */
  date: string | null;
  /** The history already started above this target: the month of its first recorded day. */
  month: boolean;
}

export interface Mission {
  key: MissionKey;
  label: string;
  period: string;
  value: number | null;
  /** The open mission's target, or the top of the ladder once every rung is reached. */
  target: number;
  /** Position of the open mission in the ladder, from 1. */
  stage: number;
  percent: number | null;
  remaining: number | null;
  done: boolean;
  steps: { target: number; reached: boolean }[];
  /** Highest recorded day, for the daily track where today is still partial. */
  best: { value: number; date: string } | null;
  /** Different people taking part today, on the interactions track only. */
  peopleToday: number | null;
}

export function missionBoard(data: Snapshot, agents?: { activeMonth: number } | null) {
  const today = data.fetchedAt.slice(0, 10);
  const rows = [...data.history.days].sort((a, b) => a.date.localeCompare(b.date));
  const finished: FinishedMission[] = [];

  const fourth: MissionKey = data.interactions === undefined ? 'agents' : 'interactions';
  const shown = tracks.filter(({ key }) => (key !== 'agents' && key !== 'interactions') || key === fourth);
  const missions: Mission[] = shown.map(({ key, label, period, steps }) => {
    // One source per metric: members is the same total the Members card and
    // chart show, and active users are the same counts as the activity tiles.
    const current = key === 'registered' ? (data.totals.total ?? data.totals.registered) :
      key === 'activeDaily' ? data.active?.daily :
        key === 'activeMonthly' ? data.active?.monthly :
          key === 'interactions' ? data.interactions?.month : agents?.activeMonth;
    const read = (row: HistoryRow) => key === 'registered' ? (row.total ?? row.registered) :
      key === 'activeDaily' ? row.activeDaily : key === 'activeMonthly' ? row.activeMonthly :
        key === 'interactions' ? row.interactions?.month : undefined;
    const value = valid(current) ? current : null;
    const recorded = rows.filter(row => valid(read(row)));

    // Starts again every month, so only this month's days can have reached it.
    const counted = key === 'interactions' ? recorded.filter(row => row.date.startsWith(today.slice(0, 7))) : recorded;
    const firstIsStart = counted.length === recorded.length;

    const ladder = steps.map(target => {
      const index = counted.findIndex(row => (read(row) as number) >= target);
      if (index >= 0) {
        const row = counted[index];
        const month = index === 0 && firstIsStart;
        return { target, reached: true, date: month ? row.date.slice(0, 7) : row.date, month };
      }
      if (value != null && value >= target) {
        // Crossed today, past the last snapshot. Agents keep no daily history,
        // so a rung they already passed has no date to give.
        return { target, reached: true, date: key === 'agents' ? null : today, month: false };
      }
      return { target, reached: false, date: null as string | null, month: false };
    });
    for (const step of ladder) {
      if (step.reached) finished.push({ key, label, target: step.target, date: step.date, month: step.month });
      if (counted === recorded) continue;
      // Earlier months that made it stay finished, each on its own day.
      let month = today.slice(0, 7);
      for (const row of recorded) {
        if (row.date.slice(0, 7) === month || row.date.startsWith(today.slice(0, 7)) || (read(row) as number) < step.target) continue;
        month = row.date.slice(0, 7);
        finished.push({ key, label, target: step.target, date: row.date, month: false });
      }
    }

    const open = ladder.findIndex(step => !step.reached);
    const done = open < 0;
    const target = done ? steps[steps.length - 1] : steps[open];
    let best: Mission['best'] = null;
    for (const row of recorded) {
      const n = read(row) as number;
      if (!best || n > best.value) best = { value: n, date: row.date };
    }
    return {
      key, label, period, value, target, done,
      stage: done ? steps.length : open + 1,
      percent: value == null ? null : Math.min(100, Math.floor(value * 1000 / target) / 10),
      remaining: value == null ? null : Math.max(0, target - value),
      steps: ladder.map(step => ({ target: step.target, reached: step.reached })),
      best: key === 'activeDaily' ? best : null,
      peopleToday: key === 'interactions' ? data.interactions?.peopleToday ?? null : null,
    };
  });

  // Newest first; undated rungs last. `YYYY-MM` sorts with the days of its month.
  finished.sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '') || b.target - a.target);
  return { missions, finished };
}

export type MissionClock = 'today' | 'month' | 'year';

const clocks: Record<MissionKey, MissionClock> = {
  activeDaily: 'today',
  registered: 'year',
  activeMonthly: 'month',
  agents: 'month',
  interactions: 'month',
};

/** The moment a goal's current day, month or year ends, in UTC. */
export function missionDeadline(key: MissionKey, now: number): { clock: MissionClock; ends: number } {
  const date = new Date(now);
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth();
  const clock = clocks[key];
  const ends = clock === 'today' ? Date.UTC(year, month, date.getUTCDate() + 1)
    : clock === 'month' ? Date.UTC(year, month + 1, 1) : Date.UTC(year + 1, 0, 1);
  return { clock, ends };
}

/** Whole days, hours, minutes and seconds between two moments, never negative. */
export function splitTimeLeft(ends: number, now: number) {
  const total = Math.max(0, Math.ceil((ends - now) / 1000));
  return {
    days: Math.floor(total / 86400),
    hours: Math.floor(total % 86400 / 3600),
    minutes: Math.floor(total % 3600 / 60),
    seconds: total % 60,
  };
}

/** Only the narrow display skips these labels. Keep the full ladder for progress and history. */
export function compactMissionStep(mission: Pick<Mission, 'key' | 'target'>, target: number): boolean {
  return mission.key !== 'activeDaily' || target === mission.target || (target !== 200 && target !== 300);
}
