/** Runs wallet chain switches one after the other. Asking again for the chain
    already on its way joins that switch instead of starting a second one. */
export function oneChainSwitch() {
  let running: { chainId: number; done: Promise<void> } | null = null;
  return async (chainId: number, start: () => Promise<void>, onWait?: () => void): Promise<void> => {
    while (running) {
      const { chainId: runningTo, done } = running;
      onWait?.();
      if (runningTo === chainId) return done;
      await done.catch(() => {});
    }
    const mine = { chainId, done: start() };
    running = mine;
    try {
      await mine.done;
    } finally {
      if (running === mine) running = null;
    }
  };
}
