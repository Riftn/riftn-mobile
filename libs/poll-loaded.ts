/**
 * Ask again on a timer only once there is something on screen. A first load
 * that failed keeps saying so until Retry, instead of flipping back to loading
 * rows every few seconds.
 */
export const pollLoaded = (ms: number | false) =>
  // `any`, or the list's own type is lost at every place that uses this.
  (query: any): number | false => (query.state.data === undefined ? false : ms);
