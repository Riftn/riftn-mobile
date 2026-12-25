import { useEffect, useRef, useState } from 'react';
import { checkIdentity, type Platform, type Signer } from './peerIdentityApi';

type Status = 'idle' | 'working' | 'verified' | 'missing' | 'failed' | 'unavailable' | 'locked';
export function useIdentity(platform: Platform, getWallet: () => Promise<Signer>) {
  const [status, setStatus] = useState<Status>('idle');
  const [expiry, setExpiry] = useState(0);
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => { pending.current?.abort(); pending.current = null; }, []);
  useEffect(() => {
    if (!expiry) return;
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      const remaining = expiry - Date.now();
      if (remaining <= 0) setStatus('missing');
      else timer = setTimeout(update, Math.min(remaining, 86400000));
    };
    update();
    return () => clearTimeout(timer);
  }, [expiry]);

  function cancel() {
    pending.current?.abort();
    pending.current = null;
    setStatus('idle');
    setExpiry(0);
  }

  async function run(operation: (wallet: Signer, signal: AbortSignal) => Promise<number | null> = (w, s) => checkIdentity(w, platform, s)) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setStatus('working');
    setExpiry(0);
    const timer = setTimeout(() => {
      if (pending.current === controller) { cancel(); setStatus('failed'); }
    }, 180000);
    try {
      const wallet = await getWallet().catch(() => null);
      if (controller.signal.aborted) return;
      if (!wallet) { setStatus('locked'); return; }
      const until = await operation(wallet, controller.signal);
      if (controller.signal.aborted) return;
      if (until === null) { setStatus('idle'); return; }
      setExpiry(until);
      setStatus(until > Date.now() ? 'verified' : 'missing');
    } catch {
      if (!controller.signal.aborted) setStatus('failed');
    } finally {
      clearTimeout(timer);
      if (pending.current === controller) pending.current = null;
    }
  }
  return { status, setStatus, run, cancel };
}
