import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import type { SupabaseClient } from '@supabase/supabase-js';
import { supabase } from '../services/supabase';
import { withWalletHeader } from '../libs/supabase-wallet-client';
import { useUser } from '../context/AuthContext';
import { submissionError, type Inbox, type Reaction } from '../libs/feedback';

const db = supabase as unknown as SupabaseClient;
function useViewerWallet() {
  const user = useUser() as { walletAddress?: string; address?: string } | null;
  return (user?.walletAddress || user?.address)?.toLowerCase() || null;
}

export function useAdResponse(serve: string) {
  const wallet = useViewerWallet();
  const [form, setForm] = useState<'feedback' | 'report' | null>(null);
  const [reaction, setReaction] = useState<Reaction | null>(null);
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState({ report: false, feedback: false });
  const report = form === 'report';
  const canSend = !sending && (report ? !!note.trim() : !!reaction);
  function close() {
    setForm(null);
    setError('');
    setNote('');
    setReaction(null);
  }
  async function send() {
    if (!form || !canSend) return;
    setSending(true);
    setError('');
    try {
      const result = await withWalletHeader(db.rpc('submit_ad_feedback', {
        p_serve: serve, p_reaction: report ? 'report' : reaction, p_note: note.trim() || null,
      }), wallet);
      const message = submissionError(result.error ? null : result.data);
      if (message) setError(message);
      else {
        setDone(old => ({ ...old, [form]: true }));
        close();
      }
    } catch {
      setError(submissionError(null));
    } finally {
      setSending(false);
    }
  }
  return { form, report, setForm, reaction, setReaction, note, setNote, error, done, canSend, sending, close, send };
}

export function useInbox(campaign: string | null) {
  const wallet = useViewerWallet();
  return useInfiniteQuery({
    queryKey: ['private-ad-feedback', wallet, campaign],
    enabled: !!wallet,
    initialPageParam: null as number | null,
    gcTime: 0,
    meta: { persist: false },
    retry: 1,
    queryFn: async ({ pageParam }): Promise<Inbox> => {
      const { data, error } = await withWalletHeader(db.rpc('ad_feedback_inbox', {
        p_campaign: campaign, p_before: pageParam,
      }), wallet);
      if (error || !data) throw new Error('Cannot load ad feedback');
      return data as Inbox;
    },
    getNextPageParam: (last: Inbox) => last.more ? last.notes[last.notes.length - 1]?.id : undefined,
  });
}
