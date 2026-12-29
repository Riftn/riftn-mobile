import { useEffect, useState } from 'react';

/** Shares of the full distance, one after the other. */
const STEPS = [0.2, 0.45, 0.7, 1];
/** Between two steps, so touches and the page's own slide get in. */
const STEP_MS = 180;

/**
 * How far past the screen a grid of small tiles is drawn, growing to `full` in
 * steps. Every tile out of sight used to be built in the same go right after
 * the ones in view: on a profile that go was the freeze after the tap.
 */
export function useGrowingRunway(full: number, on: boolean, filled: boolean): number {
  const [step, setStep] = useState(0);
  const growing = on && filled && step < STEPS.length - 1;
  useEffect(() => {
    if (!growing) return;
    const timer = setTimeout(() => setStep((now) => now + 1), STEP_MS);
    return () => clearTimeout(timer);
  }, [growing, step]);
  return on ? Math.round(full * STEPS[step]) : full;
}
