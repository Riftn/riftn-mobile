import { useEffect, useRef, useState } from 'react';

const RETRY_AFTER_MS = 3000;
/** After this many in a row it waits for the reader to scroll again. */
const MOST_RETRIES = 5;

/**
 * Older messages that failed to load are asked for again after a pause.
 *
 * A list asks by itself the moment its spinner goes, because that changes its
 * height: with no signal that was one request after another without end.
 */
export function useOlderRetry(again: () => unknown) {
  const latest = useRef(again);
  latest.current = again;
  const [retry] = useState(() => {
    let quietUntil = 0;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    return {
      waiting: () => Date.now() < quietUntil,
      failed() {
        failures += 1;
        quietUntil = Date.now() + RETRY_AFTER_MS;
        clearTimeout(timer);
        if (failures < MOST_RETRIES) timer = setTimeout(() => latest.current(), RETRY_AFTER_MS);
        else failures = 0;
      },
      loaded() { failures = 0; quietUntil = 0; },
      stop() { clearTimeout(timer); },
    };
  });
  useEffect(() => retry.stop, [retry]);
  return retry;
}
