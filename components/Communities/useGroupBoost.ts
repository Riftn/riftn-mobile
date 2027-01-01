import { useAppTokens, APP_TOKENS_QUERY_KEY } from '../../hooks/useAppTokens';
import { newAppTokenKey } from '../../services/app-tokens.service';
import { apiClient } from '../../libs/api.client';
import { ensureWalletSession } from '../../libs/wallet-session';
import { refusedByServer as refused } from '../../libs/chat-token-pay';
const base = '/app-tokens/group-boosts';
export const readTerm = (id: string) => apiClient.fetch<Term>(base+'/'+encodeURIComponent(id),{isAuthRequired:false,quiet:true});
const purchase = (body: {communityId:string;months:number;key:string;walletSession:string}) => apiClient.post<Term>(base,body);
import { useState, useEffect, useRef } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';

export type Term = { startedAt: string | null; endsAt: string | null; serverTime: string };
export const price = 10000;
type Boosters = { boosters: {name:string; months:number}[] };
export function useBoosters(id: string, wallet: string, visible: boolean) {
  return useQuery({
    queryKey: ['group-boosters', id, wallet.toLowerCase()],
    enabled: visible && !!wallet,
    retry: 1,
    queryFn: async () => {
      const session = await ensureWalletSession(wallet.toLowerCase());
      if (!session) throw new Error('Session');
      const body = { communityId: id, walletSession: session.token };
      return apiClient.post<Boosters>(base+'/members',body);
    },
  });
}
const attempts = new Map<string,string>();
const drafts = new Map<string,number>();
export function extend(from: number, months: number, anchor: number) {
  const end = new Date(from);
  end.setUTCMonth(end.getUTCMonth() + months + 1, 0);
  end.setUTCDate(Math.min(end.getUTCDate(), new Date(anchor).getUTCDate()));
  return end;
}

export function remaining(now: number, end: number) {
  const a = new Date(now), b = new Date(end);
  let months = (b.getUTCFullYear()-a.getUTCFullYear())*12 + b.getUTCMonth()-a.getUTCMonth();
  if (extend(now, months, now).getTime() > end) months--;
  const rest = end - extend(now, months, now).getTime();
  return [months >= 12 && Math.floor(months/12)+'y', months%12 && months%12+'m',
    rest >= 86400000 && Math.floor(rest/86400000)+'d',
    !months && rest < 86400000 && (rest >= 3600000 ? Math.floor(rest/3600000)+'h' : Math.max(1,Math.ceil(rest/60000))+'min')].filter(Boolean).join(' ');
}

export function useBoost(id: string) {
  const result = useQuery({ queryKey: ['group-boost', id], queryFn: () => readTerm(id), enabled: !!id, retry: 1, staleTime: 30000 });
  const [, tick] = useState(0);
  const term = result.data;
  const now = term ? Date.parse(term.serverTime) + Math.max(0,Date.now()-result.dataUpdatedAt) : Date.now();
  const end = Date.parse(term?.endsAt || '') || 0;
  const start = Date.parse(term?.startedAt || '') || now;
  const active = !result.isError && end > now;
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => tick(n=>n+1), Math.min(60000,end-now+1));
    return () => clearTimeout(timer);
  }, [active, now, end]);
  return { ...result, active, end, now, start, fraction: active ? Math.min(1,(end-now)/Math.max(1,end-start)) : 0 };
}

export function usePurchase(id: string, wallet: string) {
  const client = useQueryClient();
  const term = useBoost(id);
  const account = useAppTokens();
  const scope = wallet.toLowerCase()+':'+id;
  const [months, setMonths] = useState(() => drafts.get(scope) || 1);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const total = months * price;
  const balance = account.data ? Number(account.data.balance) : NaN;
  const short = Number.isFinite(balance) && balance < total;
  const from = term.active ? term.end : term.now;
  const next = extend(from,months,term.active ? term.start : from);
  function choose(n: number) {
    if (lock.current) return;
    const value = Math.max(0,Math.min(95000,Math.trunc(n)||0));
    setMonths(value);
    drafts.set(scope,value);
  }
  async function pay() {
    if (lock.current || !wallet || !months || short || !Number.isFinite(balance) || !term.data || term.isError) return false;
    lock.current = true;
    setBusy(true);
    const order = scope+':'+months;
    const key = attempts.get(order) ?? newAppTokenKey();
    attempts.set(order,key);
    try {
      const session = await ensureWalletSession(wallet.toLowerCase());
      if (!session) throw new Error('Session');
      const result = await purchase({ communityId:id, months, key, walletSession:session.token });
      client.setQueryData(['group-boost',id],result);
      void client.invalidateQueries({queryKey:['group-boosters',id]});
      attempts.delete(order);
      drafts.delete(scope);
      setMonths(1);
      return true;
    } catch (error) {
      if (refused(error)) attempts.delete(order);
      void term.refetch();
      return false;
    } finally {
      void client.invalidateQueries({queryKey:[APP_TOKENS_QUERY_KEY]});
      lock.current = false;
      setBusy(false);
    }
  }
  return { months, choose, pay, busy, balance, short, total, next, term, account };
}
