import storage from '@react-native-async-storage/async-storage';
import { useEffect, useRef, useState } from 'react';
import { platforms, type Signer } from './peerIdentityApi';
import { prepareOrder, submitOrder, inspectOrder, requireOrder, type Choice, type Order, type Review, type Progress } from './peerOrder';

const errors = ['existing', 'empty', 'expired', 'gasFunds', 'network', 'verifyFirst', 'unavailableOrder', 'gasLimit'];
export function usePeerOrder(address: string, wallet: () => Promise<Signer>, choice?: Choice) {
  const key = 'peer:base:1:' + address.toLowerCase();
  const [ready, setReady] = useState(false);
  const [order, setOrder] = useState<Order>();
  const [review, setReview] = useState<Review>();
  const [status, setStatus] = useState<Progress>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const task = useRef<AbortController | null>(null);
  const selection = JSON.stringify(choice);
  const current = useRef(selection);
  current.current = selection;
  useEffect(() => {
    let live = true;
    void (async () => {
      const saved = await storage.getItem(key);
      if (!live) return;
      if (saved) {
        const item = JSON.parse(saved) as Order;
        requireOrder(item.recipient.toLowerCase() === address.toLowerCase() &&
          Object.prototype.hasOwnProperty.call(platforms, item.platform) && /^0x[a-f0-9]{64}$/i.test(item.tx));
        setOrder(item);
      }
      setReady(true);
    })().catch(() => { if (live) setError('orderError'); });
    return () => { live = false; task.current?.abort(); };
  }, [key, address]);
  useEffect(() => { setReview(undefined); }, [selection]);
  useEffect(() => {
    const deadline = review?.until ?? (status?.phase === 'active' && status.until ? status.until - 60000 : undefined);
    if (!deadline) return;
    const timer = setTimeout(() => {
      if (review) { setReview(undefined); setError('expired'); }
      else setStatus({ phase: 'expiredOrder', intent: status?.intent });
    }, Math.max(0, deadline - Date.now()));
    return () => clearTimeout(timer);
  }, [review, status]);
  async function run(action: (signal: AbortSignal) => Promise<void>) {
    if (task.current || !ready) return;
    const controller = new AbortController();
    task.current = controller;
    setBusy(true);
    setError('');
    const timer = setTimeout(() => controller.abort(), 90000);
    try { await action(controller.signal); }
    catch (e) {
      setError(e instanceof Error && errors.includes(e.message) ? e.message : 'orderError');
    } finally {
      clearTimeout(timer);
      task.current = null;
      setBusy(false);
    }
  }
  function prepare() {
    if (!choice) return;
    void run(async signal => {
      const next = await prepareOrder(await wallet(), address, choice, signal);
      if (!signal.aborted && current.current === selection) setReview(next);
    });
  }
  async function save(item: Order) {
    setOrder(item);
    await storage.setItem(key, JSON.stringify(item));
  }
  const showReview = review && choice && review.order.platform === choice.platform &&
    review.order.currency === choice.currency && review.order.cents === choice.cents ? review : undefined;
  function confirm() {
    if (!showReview) return;
    void run(async signal => {
      setReview(undefined);
      requireOrder(!await storage.getItem(key), 'existing');
      const signer = await wallet();
      const result = await submitOrder(signer, showReview, signal);
      setStatus({ phase: 'waiting' });
      await save(result);
      await new Promise(resolve => setTimeout(resolve, 3500));
      if (!signal.aborted) setStatus(await inspectOrder(signer, result, signal, false));
    });
  }
  function refresh(reveal = false) {
    if (!order) return;
    void run(async signal => {
      setStatus(undefined);
      const saved = await storage.getItem(key);
      const latest = saved && JSON.parse(saved);
      if (latest) requireOrder(latest.tx === order.tx, 'existing');
      const item = latest?.sent ? { ...order, sent: true } : order;
      await save(item);
      const result = await inspectOrder(await wallet(), item, signal, reveal);
      if (!signal.aborted) setStatus(result);
    });
  }
  function sent() {
    if (!order) return;
    void run(async () => {
      setStatus({ phase: 'sent', intent: status?.intent });
      await save({ ...order, sent: true });
    });
  }
  function done() {
    void run(async () => {
      const saved = await storage.getItem(key);
      requireOrder(!saved || JSON.parse(saved).tx === order?.tx);
      await storage.removeItem(key);
      setStatus(undefined);
      setOrder(undefined);
    });
  }
  return { busy, error, ready, order, review: showReview, prepare, confirm, cancel: () => setReview(undefined),
    status, refresh, sent, done };
}
