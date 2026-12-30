import { useCallback, useEffect, useState } from 'react';
import { AuthService } from '../services/auth.service';
import { isReservedUsername } from '../libs/reserved-usernames';

const TYPING_PAUSE_MS = 450;
const FIRST_RETRY_MS = 4_000;
const LONGEST_RETRY_MS = 30_000;

/**
 * Whether a username is free, asked once typing pauses. An empty name asks
 * nothing. A lookup that fails says nothing about the name, so it is asked
 * again by itself until there is an answer: people wait on this step to finish
 * signing up, and only retyping the name used to ask again.
 */
export function useUsernameAvailability(name: string) {
  const [checking, setChecking] = useState(false);
  const [available, setAvailable] = useState<boolean | null>(null);
  const [failed, setFailed] = useState(false);
  // Why a name is unavailable: too short, bad characters or taken.
  const [message, setMessage] = useState<string | null>(null);
  const [asked, setAsked] = useState(0);

  useEffect(() => {
    setAvailable(null);
    setChecking(false);
    setFailed(false);
    setMessage(null);
    if (!name) return;
    if (isReservedUsername(name)) {
      setAvailable(false);
      return;
    }

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const check = async (retryIn: number) => {
      setChecking(true);
      const answer = await AuthService.checkUsernameAvailability(name).catch(() => null);
      if (cancelled) return;
      setChecking(false);
      if (!answer || answer.failed) {
        setFailed(true);
        timer = setTimeout(() => void check(Math.min(retryIn * 2, LONGEST_RETRY_MS)), retryIn);
        return;
      }
      setFailed(false);
      setAvailable(answer.available);
      setMessage(answer.available ? null : answer.message || null);
    };
    timer = setTimeout(() => void check(FIRST_RETRY_MS), TYPING_PAUSE_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [name, asked]);

  const retry = useCallback(() => setAsked((times) => times + 1), []);
  /** The save itself said no: someone took the name after it was checked. */
  const markTaken = useCallback(() => setAvailable(false), []);
  return { checking, available, failed, message, retry, markTaken };
}
