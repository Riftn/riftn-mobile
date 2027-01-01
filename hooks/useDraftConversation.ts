import { useCallback, useMemo } from 'react';
import { useAccountDraftKey, useDraftState } from './useDraftState';
import { isNewVisit, newDraftId, openOnStartPage } from '../libs/assistant-visit';

type Session = { id: string | null; draft: string; aliases: Record<string, string> };

/** A server-assigned id must not move the box while its first request is pending. */
export function useDraftConversation(surface = 'assistant') {
  const accountKey = useAccountDraftKey(`${surface}:session`);
  const visitKey = surface === 'assistant' ? accountKey : null;
  // In render, ahead of the read below, so the last conversation never flashes.
  useMemo(() => { if (visitKey) openOnStartPage(visitKey); }, [visitKey]);
  const [session, setSession] = useDraftState<Session>(`${surface}:session`, { id: null, draft: 'new', aliases: {} });
  const assign = useCallback((id: string) => setSession(previous => ({
    ...previous, id: previous.draft === session.draft ? id : previous.id,
    aliases: Object.fromEntries([...Object.entries(previous.aliases).filter(([key]) => key !== id), [id, session.draft]].slice(-50)),
  })), [setSession, session.draft]);
  const select = useCallback((id: string) => setSession(previous => ({ ...previous, id, draft: previous.aliases[id] ?? id })), [setSession]);
  const start = useCallback(() => setSession(previous => ({
    ...previous, id: null, draft: newDraftId(),
  })), [setSession]);
  /** Coming back to a screen that was left open: true when it should show its start page. */
  const isStale = useCallback(() => !!visitKey && isNewVisit(visitKey) && !!session.id, [visitKey, session.id]);
  return { id: session.id, draft: session.draft, assign, select, start, isStale };
}
