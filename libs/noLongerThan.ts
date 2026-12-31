/**
 * Waits for a step that must not hold up what comes after it. Past the limit it
 * answers undefined and the step finishes, or fails, on its own.
 */
export async function noLongerThan<T>(ms: number, step: Promise<T>): Promise<T | undefined> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([step, new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), ms); })]);
  } finally {
    clearTimeout(timer);
  }
}
