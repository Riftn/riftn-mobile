import { useEffect, useState } from 'react';
import { launchChad } from '../services/games.service';

type Answer = { owner: string; ticket: string | null; error: boolean };

// A launch ticket belongs to one player and one load. Never cache it with
// the catalogue or display the previous player's game during a wallet switch.
export function useChadEntry(required: boolean, owner: string | null) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setAnswer(null);
    if (!required || !owner) return;
    let active = true;
    launchChad(owner).then(({ ticket }) => {
      if (ticket !== null && (typeof ticket !== 'string' || !/^[a-f0-9]{64}$/.test(ticket))) throw new Error();
      if (active) setAnswer({ owner, ticket, error: false });
    }).catch(() => {
      if (active) setAnswer({ owner, ticket: null, error: true });
    });
    return () => { active = false; };
  }, [required, owner, attempt]);
  const current = required && answer?.owner === owner ? answer : null;
  return {
    ticket: current?.ticket,
    allowed: !required || Boolean(current?.ticket),
    checking: required && Boolean(owner) && !current,
    error: current?.error,
    retry: () => { setAnswer(null); setAttempt(n => n + 1); },
  };
}
