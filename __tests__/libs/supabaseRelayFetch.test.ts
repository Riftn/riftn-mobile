jest.mock('../../config/env', () => ({
  __esModule: true,
  default: { SUPABASE_URL: 'https://aigxuutjaqsywioxjefr.supabase.co', APP_ORIGIN: 'https://dehub.io' },
}));
jest.mock('../../libs/logger', () => ({
  createLogger: () => ({ debug: jest.fn(), info: jest.fn(), warn: jest.fn(), error: jest.fn() }),
}));

const DIRECT = 'https://aigxuutjaqsywioxjefr.supabase.co';
const RELAY = 'https://riftn.com/_sb';
const REST = '/rest/v1/posts?select=*&id=eq.1';
const REFRESH = '/auth/v1/token?grant_type=refresh_token';

const supabaseResponse = (status = 200) =>
  ({ ok: status < 400, status, headers: new Headers({ 'sb-project-ref': 'aigxuutjaqsywioxjefr' }) }) as unknown as Response;
const spaResponse = () => ({ ok: true, status: 200, headers: new Headers({ 'content-type': 'text/html' }) }) as unknown as Response;
const networkError = () => new TypeError('Network request failed');

/** Direct host fails with a transport error; the relay answers as Supabase. */
function blockedDirect() {
  return jest.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
    if (String(input).startsWith(DIRECT + '/')) throw networkError();
    return supabaseResponse();
  });
}

const urls = (base: jest.Mock) => base.mock.calls.map(([u]) => String(u));

function load(): typeof import('../../libs/supabaseRelayFetch') {
  return require('../../libs/supabaseRelayFetch');
}

describe('supabase relay fetch', () => {
  beforeEach(() => jest.resetModules());
  afterEach(() => jest.useRealTimers());

  it('goes direct and never touches the relay when direct answers', async () => {
    const base = jest.fn(async () => supabaseResponse(404));
    const f = load().createSupabaseRelayFetch(base);
    const res = await f(DIRECT + REST, { method: 'GET' });
    expect(res.status).toBe(404);
    expect(urls(base)).toEqual([DIRECT + REST]);
  });

  it('replays a read once through the relay after a transport failure', async () => {
    const base = blockedDirect();
    const f = load().createSupabaseRelayFetch(base);
    const headers = { apikey: 'anon' };
    const res = await f(DIRECT + REST, { method: 'GET', headers });
    expect(res.status).toBe(200);
    expect(urls(base)).toEqual([DIRECT + REST, RELAY + REST]);
    expect(base.mock.calls[1][1]).toMatchObject({ method: 'GET', headers });
  });

  it('does not replay a REST write, but sends the next request through the relay', async () => {
    const base = blockedDirect();
    const f = load().createSupabaseRelayFetch(base);
    await expect(f(DIRECT + '/rest/v1/posts', { method: 'POST', body: '{"a":1}' })).rejects.toThrow('Network request failed');
    expect(urls(base)).toEqual([DIRECT + '/rest/v1/posts']);

    await f(DIRECT + '/rest/v1/posts', { method: 'PATCH', body: '{"a":2}' });
    expect(urls(base)).toEqual([DIRECT + '/rest/v1/posts', RELAY + '/rest/v1/posts']);
  });

  it('replays a refresh-token grant but not other auth posts', async () => {
    const base = blockedDirect();
    const f = load().createSupabaseRelayFetch(base);
    const body = JSON.stringify({ refresh_token: 'r1' });
    await f(DIRECT + REFRESH, { method: 'POST', body });
    expect(urls(base)).toEqual([DIRECT + REFRESH, RELAY + REFRESH]);
    expect(base.mock.calls[1][1]?.body).toBe(body);

    jest.resetModules();
    const base2 = blockedDirect();
    const f2 = load().createSupabaseRelayFetch(base2);
    await expect(f2(DIRECT + '/auth/v1/token?grant_type=password', { method: 'POST', body })).rejects.toThrow();
    expect(base2).toHaveBeenCalledTimes(1);
  });

  it('leaves URLs outside the project origin alone, even while relaying', async () => {
    const base = blockedDirect();
    const f = load().createSupabaseRelayFetch(base);
    await f(DIRECT + REST);
    base.mockClear();
    await f('https://api.dehub.io/api/feed');
    await f('https://aigxuutjaqsywioxjefr.supabase.co.evil.test/rest/v1/x');
    expect(urls(base)).toEqual(['https://api.dehub.io/api/feed', 'https://aigxuutjaqsywioxjefr.supabase.co.evil.test/rest/v1/x']);
  });

  it('probes direct again once the ten-minute window has passed', async () => {
    jest.useFakeTimers({ now: new Date('2026-09-29T10:00:00Z') });
    const base = blockedDirect();
    const f = load().createSupabaseRelayFetch(base);
    await f(DIRECT + REST);
    base.mockClear();

    jest.setSystemTime(Date.now() + load().RELAY_WINDOW_MS - 1000);
    await f(DIRECT + REST);
    expect(urls(base)).toEqual([RELAY + REST]);
    base.mockClear();

    jest.setSystemTime(Date.now() + 2000);
    base.mockImplementation(async () => supabaseResponse());
    await f(DIRECT + REST);
    expect(urls(base)).toEqual([DIRECT + REST]);
  });

  it('treats a relay that does not answer as Supabase as absent', async () => {
    const base = jest.fn(async (input: RequestInfo | URL) => {
      if (String(input).startsWith(DIRECT + '/')) throw networkError();
      return spaResponse();
    });
    const f = load().createSupabaseRelayFetch(base);
    await expect(f(DIRECT + REST)).rejects.toThrow('Network request failed');
    base.mockClear();
    await expect(f(DIRECT + REST)).rejects.toThrow('Network request failed');
    expect(urls(base)).toEqual([DIRECT + REST]);
  });

  it('does not reroute a request the caller cancelled', async () => {
    const controller = new AbortController();
    const base = jest.fn(async (): Promise<Response> => {
      controller.abort();
      throw Object.assign(new Error('Aborted'), { name: 'AbortError' });
    });
    const f = load().createSupabaseRelayFetch(base);
    await expect(f(DIRECT + REST, { signal: controller.signal })).rejects.toThrow('Aborted');
    base.mockClear();
    base.mockImplementation(async () => supabaseResponse());
    await f(DIRECT + REST);
    expect(urls(base)).toEqual([DIRECT + REST]);
  });

  it('gives up on a hung direct read and replays it through the relay', async () => {
    jest.useFakeTimers();
    const base = jest.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (!String(input).startsWith(DIRECT)) return Promise.resolve(supabaseResponse());
      return new Promise<Response>((_, reject) => {
        init?.signal?.addEventListener('abort', () => reject(Object.assign(new Error('Aborted'), { name: 'AbortError' })));
      });
    });
    const f = load().createSupabaseRelayFetch(base);
    const pending = f(DIRECT + REST);
    await jest.advanceTimersByTimeAsync(15_000);
    await expect(pending).resolves.toMatchObject({ status: 200 });
    expect(urls(base)).toEqual([DIRECT + REST, RELAY + REST]);
  });

  it('replays a translation through the relay but not other edge functions', async () => {
    const base = blockedDirect();
    const f = load().createSupabaseRelayFetch(base);
    const body = JSON.stringify({ text: 'hola', targetLang: 'en' });
    const res = await f(DIRECT + '/functions/v1/translate-text', { method: 'POST', body });
    expect(res.status).toBe(200);
    expect(urls(base)).toEqual([DIRECT + '/functions/v1/translate-text', RELAY + '/functions/v1/translate-text']);

    jest.resetModules();
    const base2 = blockedDirect();
    const f2 = load().createSupabaseRelayFetch(base2);
    await expect(f2(DIRECT + '/functions/v1/tip-record', { method: 'POST', body })).rejects.toThrow('Network request failed');
    expect(urls(base2)).toEqual([DIRECT + '/functions/v1/tip-record']);
  });

  it('gives a stuck translation a deadline so it can move to the relay', async () => {
    jest.useFakeTimers();
    const base = jest.fn((input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input).startsWith(DIRECT + '/')) {
        return new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))));
      }
      return Promise.resolve(supabaseResponse());
    });
    const f = load().createSupabaseRelayFetch(base as unknown as typeof fetch);
    const pending = f(DIRECT + '/functions/v1/translate-caption', { method: 'POST', body: '{}' });
    await jest.advanceTimersByTimeAsync(15_001);
    const res = await pending;
    expect(res.status).toBe(200);
    expect(urls(base as unknown as jest.Mock)[1]).toBe(RELAY + '/functions/v1/translate-caption');
  });

  describe('when nothing ever answers', () => {
    const start = (path: string, init?: RequestInit) => {
      jest.useFakeTimers();
      const base = jest.fn((_input: RequestInfo | URL, init2?: RequestInit) =>
        new Promise<Response>((_, reject) => init2?.signal?.addEventListener('abort', () => reject(new Error('aborted')))));
      const f = load().createSupabaseRelayFetch(base as unknown as typeof fetch);
      const ended = jest.fn();
      void f(DIRECT + path, init).catch(ended);
      return { base, ended };
    };

    it('fails a save after 30 seconds, without sending it twice', async () => {
      const { base, ended } = start('/rest/v1/posts', { method: 'POST', body: '{}' });
      await jest.advanceTimersByTimeAsync(29_000);
      expect(ended).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(1_000);
      expect(ended).toHaveBeenCalledWith(expect.any(TypeError));
      expect(base).toHaveBeenCalledTimes(1);
    });

    it('lets go of a sign-out after 5 seconds', async () => {
      const { ended } = start('/auth/v1/logout?scope=local', { method: 'POST' });
      await jest.advanceTimersByTimeAsync(5_000);
      expect(ended).toHaveBeenCalledTimes(1);
    });

    it('fails a sign-in refresh after 30 seconds and leaves the retry to the client', async () => {
      const { base, ended } = start(REFRESH, { method: 'POST', body: '{}' });
      await jest.advanceTimersByTimeAsync(30_000);
      expect(ended).toHaveBeenCalledTimes(1);
      expect(base).toHaveBeenCalledTimes(1);
    });

    it('fails a read once both routes have had their time', async () => {
      const { base, ended } = start(REST);
      await jest.advanceTimersByTimeAsync(45_000);
      expect(ended).toHaveBeenCalledTimes(1);
      expect(base).toHaveBeenCalledTimes(2);
    });

    it('gives a function longer than the platform does', async () => {
      const { ended } = start('/functions/v1/tip-record', { method: 'POST', body: '{}' });
      await jest.advanceTimersByTimeAsync(151_000);
      expect(ended).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(30_000);
      expect(ended).toHaveBeenCalledTimes(1);
    });

    it('never cuts off a file upload', async () => {
      const { ended } = start('/storage/v1/object/b/f', { method: 'POST', body: new ArrayBuffer(8) });
      await jest.advanceTimersByTimeAsync(600_000);
      expect(ended).not.toHaveBeenCalled();
    });
  });
});
