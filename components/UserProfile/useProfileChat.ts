import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { apiClient } from '../../libs/api.client';
import { streamAIChat } from '../../services/ai.service';
import { getAuthToken } from '../../libs/auth.utils';
import { useUser } from '../../context/AuthContext';

export type ProfileAsk = { prompt: string; handle: string; key?: string };
type Turn = { role: 'user' | 'assistant'; content: string; cards?: string[] };
type Proposal = {
  follow?: { actionId?: string };
  reactions: { actionId?: string; error?: string; message?: string; remaining?: number; dailyLimit?: number; dailyLimitNote?: string };
};

async function propose(handle: string, follow: boolean): Promise<Proposal> {
  const res = await apiClient.post('/assistant-actions/profile', { handle, follow }, { isAuthRequired: true });
  return res?.data?.reactions ? res.data : res;
}

export function useProfileChat(ask: ProfileAsk) {
  const { t, i18n } = useTranslation();
  const user = useUser();
  const address = user?.walletAddress || user?.address;
  const [messages, setMessages] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState<ProfileAsk | null>(null);
  const [draft, setDraft] = useState('');
  const active = useRef(false);
  const cancel = useRef<() => void>(() => {});

  async function send(request: ProfileAsk, history: Turn[]) {
    const content = request.prompt.trim();
    if (!content || active.current) return;
    active.current = true;
    setBusy(true);
    setRetry(null);
    setDraft('');
    const turns: Turn[] = [...history, { role: 'user', content }];
    setMessages(turns);
    let stopped = false;
    let abort = () => {};
    cancel.current = () => { stopped = true; abort(); active.current = false; };
    function finish() {
      if (stopped) return;
      active.current = false;
      setBusy(false);
    }
    function fail() {
      if (stopped) return;
      setRetry(request);
      finish();
    }
    try {
      if (request.key === 'likeAll' || request.key === 'followLikeAll') {
        const { reactions, follow } = await propose(request.handle, request.key === 'followLikeAll');
        if (stopped) return;
        const cards = [follow?.actionId, reactions.actionId].filter((id): id is string => !!id);
        const remaining = reactions.dailyLimitNote || (reactions.remaining
          ? t('commandCentre.remaining') + ' ' + reactions.remaining : '');
        const text = [reactions.error || reactions.message, remaining].filter(Boolean).join(' ');
        if (!text && !cards.length) return fail();
        setMessages([...turns, { role: 'assistant', content: text, cards }]);
        finish();
        return;
      }
      const token = await getAuthToken();
      if (stopped) return;
      const body = {
        messages: turns.map(({ role, content }) => ({ role, content })),
        surface: 'assistant' as const, userLanguage: i18n.language, isAuthenticated: !!token,
        dehubToken: token || undefined, callerAddress: address || undefined,
      };
      let reply = '';
      const handlers = {
        onDelta: (delta: string) => {
          reply += delta;
          if (!stopped) setMessages([...turns, { role: 'assistant', content: reply }]);
        },
        onDone: () => reply.trim() ? finish() : fail(),
        onError: fail,
      };
      const stream = streamAIChat(body, handlers);
      abort = () => stream.abort();
    } catch { fail(); }
  }

  useEffect(() => {
    // Defer past the mount cleanup so a remount cannot submit a duplicate card.
    const start = setTimeout(() => void send(ask, []), 0);
    return () => { clearTimeout(start); cancel.current(); };
    // Only a new shortcut starts a new conversation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ask]);

  return {
    messages, draft, setDraft, busy,
    submit: () => void send({ prompt: draft, handle: ask.handle }, messages),
    retry: retry ? () => void send(retry, messages.slice(0, messages[messages.length - 1]?.role === 'assistant' ? -2 : -1)) : null,
  };
}
