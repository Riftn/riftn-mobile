import { awaitPrepared, TranslationCooldown } from '../../libs/translation-cooldown';
describe('translation backpressure', () => {
  let now = 100000;
  beforeEach(() => { now = 100000; jest.spyOn(Date, 'now').mockImplementation(() => now); });
  afterEach(() => jest.restoreAllMocks());
  const failure = (code: string, seconds: string) => ({
    context: { status: 503, headers: { get: () => seconds }, clone: () => ({ json: async () => ({ code }) }) },
  });
  it('pauses uncached requests across cards until the server retry time', async () => {
    const cooldown = new TranslationCooldown();
    await cooldown.observe('one', failure('TRANSLATION_BUDGET_EXHAUSTED', '300'));
    expect(() => cooldown.assertReady('two')).toThrow();
    now += 300001;
    expect(() => cooldown.assertReady('two')).not.toThrow();
  });
  it('limits an in-progress cooldown to that text and language', async () => {
    const cooldown = new TranslationCooldown();
    await cooldown.observe('one', failure('TRANSLATION_IN_PROGRESS', '3'));
    expect(() => cooldown.assertReady('one')).toThrow();
    expect(() => cooldown.assertReady('two')).not.toThrow();
  });
  it('keeps a provider refusal on that text only', async () => {
    const cooldown = new TranslationCooldown();
    await cooldown.observe('one', failure('TRANSLATION_PROVIDER_UNAVAILABLE', '30'));
    expect(() => cooldown.assertReady('one')).toThrow();
    expect(() => cooldown.assertReady('two')).not.toThrow();
  });
});

describe('a line someone else is already translating', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());
  const busy = (code: string) => ({ data: null, error: { context: { status: 503, clone: () => ({ json: async () => ({ code }) }) } } });
  it('waits for that answer', async () => {
    const ask = jest.fn().mockResolvedValueOnce(busy('TRANSLATION_IN_PROGRESS')).mockResolvedValue({ data: 'hola', error: null });
    const answer = awaitPrepared(ask);
    await jest.advanceTimersByTimeAsync(2000);
    expect(await answer).toEqual({ data: 'hola', error: null });
    expect(ask).toHaveBeenCalledTimes(2);
  });
  it('gives any other failure straight back', async () => {
    const ask = jest.fn().mockResolvedValue(busy('TRANSLATION_PROVIDER_UNAVAILABLE'));
    expect((await awaitPrepared(ask)).error).toBeTruthy();
    expect(ask).toHaveBeenCalledTimes(1);
  });
});
