/**
 * Runs jobs one after the other, in the order they were asked for. A save and
 * a scene switch each send the whole overlay, so one begun while the other is
 * still on its way would put the older overlay back. A job that fails does not
 * hold up the next.
 */
export function inTurns() {
  let last: Promise<unknown> = Promise.resolve();
  return <T>(job: () => Promise<T>): Promise<T> => {
    const mine = last.then(job);
    last = mine.catch(() => undefined);
    return mine;
  };
}
