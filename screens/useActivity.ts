import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';

export interface Activity {
  id: string;
  name: string;
  avatar?: string;
  total: number;
  days: Record<string, number>;
  shipped?: number;
  requests?: number;
  comments?: number;
  replies?: number;
  points?: number;
  votes?: number;
  bot?: boolean;
  repos?: Record<string, number>;
  branches?: Record<string, number>;
  outside?: Record<string, number>;
  otherDays?: Record<string, number>;
  eventTotals?: Record<string, number>;
}
interface History {
  asOf: string;
  authors: Activity[];
  commits: number;
  repos: Record<string, { total: number; files: number }>;
}
async function load<T>(name: string, signal: AbortSignal): Promise<T> {
  const response = await fetch('https://git.riftn.com/directory/' + name + '.json?v=14', { credentials: 'omit', signal });
  if (!response.ok) throw new Error('Activity unavailable');
  return response.json();
}

export function useActivity() {
  const [code, setCode] = useState(false);
  const [selected, select] = useState<Activity | null>(null);
  const [year, setYear] = useState('');
  const [date, setDate] = useState('');
  const [filter, setFilter] = useState('');
  const result = useQuery({
    queryKey: ['public-client-activity', 2],
    staleTime: 300000,
    retry: false,
    queryFn: async ({ signal }) => {
      const [builders, history] = await Promise.all([
        load<Activity[]>('builders', signal), load<History>('history', signal),
      ]);
      return { builders, history };
    },
  });
  const history = result.data?.history;
  const builders = result.data?.builders ?? [];
  const authors = history?.authors.filter(p => !p.bot) ?? [];
  const rows = (code ? authors : builders).filter(p => p.name.toLowerCase().includes(filter.trim().toLowerCase()));
  function open(person: Activity | null) {
    select(person);
    setDate('');
    setYear('');
  }
  function changeTab(next: boolean) {
    setCode(next);
    open(null);
    setFilter('');
  }
  return { builders, authors, rows, history, selected, open, changeTab, code, year, setYear, date, setDate, filter, setFilter,
    error: result.isError, retry: () => { void result.refetch(); } };
}

const day = 86400000;
const palette = ['#212830', '#0e4429', '#006d32', '#26a641', '#39d353'];
export function contributionGrid(person: Activity, year: string) {
  const now = Math.floor(Date.now() / day) * day;
  const from = year ? Date.UTC(Number(year), 0, 1) : now - 364 * day;
  const end = year ? Math.min(now, Date.UTC(Number(year) + 1, 0, 1) - day) : now;
  const first = from - new Date(from).getUTCDay() * day;
  let total = 0;
  const cells = Array.from({ length: Math.floor((end - first) / day) + 1 }, (_, index) => {
    const time = first + index * day;
    const date = new Date(time).toISOString().slice(0, 10);
    const count = time < from ? 0 : person.days[date] ?? 0;
    total += count;
    return { date, count, hidden: time < from, color: palette[count === 0 ? 0 : count <= 2 ? 1 : count <= 5 ? 2 : count <= 10 ? 3 : 4] };
  });
  const years = ['', ...Array.from(new Set(Object.keys(person.days).map(d => d.slice(0, 4)))).sort().reverse()];
  return { cells, years, total };
}

export function breakdown(p: Activity, t: import('i18next').TFunction) {
  if (p.repos) {
    const sum = (counts?: Record<string, number>) => Object.values(counts ?? {}).reduce((a, b) => a + b, 0);
    const parts = Object.entries(p.repos).map(([k, n]) => k + ' ' + n);
    if (p.branches) {
      parts.push((sum(p.otherDays) + sum(p.outside)) + ' ' + t('riftnDirectory.other'),
        sum(p.branches) + ' ' + t('riftnDirectory.branches'));
    }
    if (p.eventTotals) parts.push(t('riftnDirectory.github') + ' ' +
      Object.entries(p.eventTotals).map(([k, n]) => k + ' ' + n).join(', '));
    return parts.join(' · ');
  }
  return [p.requests + ' ' + t('riftnDirectory.requests'), p.comments + ' ' + t('riftnDirectory.comments'), p.replies + ' ' + t('riftnDirectory.replies'), p.shipped + ' ' + t('riftnDirectory.shipped'), p.votes + ' ' + t('riftnDirectory.votes'), p.points + ' ' + t('riftnDirectory.points')].join(' · ');
}
