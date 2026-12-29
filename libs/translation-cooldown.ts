/** Local backpressure only; the server owns the durable budget. */
export class TranslationCooldown {
  private globalUntil = 0;
  private keys = new Map<string, number>();
  assertReady(key: string) {
    const now = Date.now();
    if (now < Math.max(this.globalUntil, this.keys.get(key) ?? 0)) throw new Error('Translation temporarily unavailable');
    this.keys.delete(key);
  }
  async observe(key: string, error: unknown) {
    const response = (error as { context?: Response })?.context;
    if (!response || ![429, 503].includes(response.status)) return;
    const body = await response.clone().json().catch(() => ({}));
    const raw = response.headers.get('retry-after');
    const seconds = raw && Number.isFinite(Number(raw)) ? Number(raw) : raw ? (Date.parse(raw) - Date.now()) / 1000 : 30;
    const until = Date.now() + Math.min(86400, Math.max(1, Number.isFinite(seconds) ? seconds : 30)) * 1000;
    // Only a spent budget pauses every text. A line no provider could translate,
    // or one already being prepared, must not block Translate on the others.
    if (body.code === 'TRANSLATION_IN_PROGRESS' || body.code === 'TRANSLATION_PROVIDER_UNAVAILABLE') {
      if (this.keys.size >= 200) this.keys.delete(this.keys.keys().next().value!);
      this.keys.set(key, until);
    } else this.globalUntil = Math.max(this.globalUntil, until);
  }
}

/** Another reader asked for the same line a moment earlier: wait for that answer instead of failing. */
const PREPARING_WAITS = [2000, 3000, 5000, 8000];
export async function awaitPrepared<T extends { error: unknown }>(ask: () => Promise<T>): Promise<T> {
  let answer = await ask();
  for (const wait of PREPARING_WAITS) {
    const response = (answer.error as { context?: Response } | null)?.context;
    if (response?.status !== 503) break;
    const body = await response.clone().json().catch(() => null);
    if (body?.code !== 'TRANSLATION_IN_PROGRESS') break;
    await new Promise(resolve => setTimeout(resolve, wait));
    answer = await ask();
  }
  return answer;
}
