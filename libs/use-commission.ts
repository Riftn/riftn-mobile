import { useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';

export const categories = ['impersonation', 'investment', 'phishing', 'marketplace', 'other'] as const;
export type Category = typeof categories[number];
export type Case = {
  id: string; name: string; aliases: string; category: Category; summary: string; reports: number;
  first: string; latest: string;
};
type Draft = { anonymous: boolean; contact: string; subject: string; details: string; evidence: string; category: Category; target: string; correction: boolean };
type Outcome = { state: 'pending' | 'dismissed' | 'published' | 'withdrawn'; caseId?: string };
export type CommissionApi = {
  list: () => Promise<{ items: Case[] }>;
  file: (input: ReturnType<typeof reportInput>) => Promise<{ received: boolean }>;
  status: (receipt: string) => Promise<Outcome>;
  uuid: () => string;
};
export type Tab = 'board' | 'report' | 'track';
export const canonical = 'https://riftn.com/arcade/sec';
const blank: Draft = { anonymous: true, contact: '', subject: '', category: 'other', details: '', evidence: '', target: '', correction: false };

export function reportInput(draft: Draft, receipt: string) {
  const { anonymous, contact, ...report } = draft;
  return { ...report, receipt, ...(anonymous ? {} : { shareContact: true, contact: contact.trim() }) };
}

// No session, referral, device headers or cookies on submissions or receipt checks.
export function reportOptions(data: object) {
  return {
    method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  } as const;
}

export async function privateRequest<T>(base: string, route: 'reports' | 'status', data: object, locked: boolean): Promise<T> {
  if (locked) throw new Error('Unavailable');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const options = { ...reportOptions(data), signal: controller.signal };
    const response = await fetch(base + '/games/sec/' + route, options);
    if (!response.ok) throw new Error('Request unavailable');
    return await response.json() as T;
  } finally { clearTimeout(timeout); }
}

export function filterCases(items: Case[], query: string, recent: boolean) {
  const needle = query.trim().toLowerCase();
  const result = items.map((item, index) => ({ ...item, rank: index + 1 }))
    .filter(item => [item.name, item.aliases, item.id, item.category, item.summary].join(' ').toLowerCase().includes(needle));
  return recent ? result.sort((a, b) => b.latest.localeCompare(a.latest)) : result;
}

export function useCommission(api: CommissionApi) {
  const [tab, setTab] = useState<Tab>('board');
  const [query, setQuery] = useState('');
  const [recent, setRecent] = useState(false);
  const [selected, select] = useState('');
  const [draft, setDraft] = useState<Draft>(blank);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(false);
  const [saved, setSaved] = useState('');
  const [receipt, setReceipt] = useState('');
  const [status, setStatus] = useState<Outcome>();
  const lock = useRef(false);
  const attempt = useRef('');
  const board = useQuery({
    queryKey: ['arcade', 'sec', 'cases'],
    queryFn: async () => {
      const result = await api.list();
      if (!Array.isArray(result?.items)) throw new Error('Board unavailable');
      return result.items;
    },
    staleTime: 30000, retry: 1, enabled: tab === 'board',
  });
  const items = useMemo(() => board.data ?? [], [board.data]);
  const searchable = items.length >= 4;
  const rows = useMemo(() => filterCases(items, searchable ? query : '', searchable && recent), [items, searchable, query, recent]);
  const match = useMemo(() => {
    const term = draft.subject.trim().toLowerCase();
    if (draft.target || term.length < 2) return undefined;
    return items.find(row => [row.name, ...row.aliases.split(',')].some(alias => alias.trim().toLowerCase() === term));
  }, [items, draft.subject, draft.target]);
  const current = items.find(row => row.id === selected);
  const valid = (draft.anonymous || draft.contact.trim().length >= 2) && draft.subject.trim().length >= 2 && draft.details.trim().length >= 24 && draft.evidence.trim().length >= 8;
  const trackable = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(receipt.trim());
  const go = (next: Tab) => {
    if (lock.current) return;
    setProblem(false);
    select('');
    setTab(next);
  };
  const change = (patch: Partial<Draft>) => {
    if (lock.current) return;
    setProblem(false);
    attempt.current = '';
    setDraft(old => ({ ...old, ...patch, ...(patch.anonymous === true ? { contact: '' } : {}) }));
  };
  const start = (item?: Case, correction = false) => {
    if (lock.current) return;
    if (item) change({ ...blank, subject: item.name, target: item.id, category: item.category, correction });
    else if (draft.target || saved) change(blank);
    setSaved('');
    go('report');
  };
  const check = (code: string) => {
    if (lock.current) return;
    setReceipt(code);
    setProblem(false);
    setStatus(undefined);
  };
  const send = async () => {
    if (lock.current || (tab === 'report' ? !valid : !trackable)) return;
    lock.current = true;
    setBusy(true);
    setProblem(false);
    try {
      if (tab === 'report') {
        if (!attempt.current) attempt.current = api.uuid();
        const result = await api.file(reportInput(draft, attempt.current));
        if (result?.received !== true) throw new Error('Report not received');
        setSaved(attempt.current);
        setReceipt(attempt.current);
        setStatus(undefined);
        attempt.current = '';
        setDraft(blank);
      } else {
        const result = await api.status(receipt.trim());
        if (!['pending','published','withdrawn','dismissed'].includes(result?.state)) throw new Error('Unknown status');
        setStatus(result);
        if (result.caseId) void board.refetch();
      }
    } catch { setProblem(true); } finally { lock.current = false; setBusy(false); }
  };
  return { tab, go, board, rows, current, match, searchable, query, setQuery, recent, setRecent, select,
    start, draft, change, valid, send, problem, busy, saved, receipt, check, status, trackable };
}
