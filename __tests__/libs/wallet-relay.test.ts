import { prepareWalletRelay, isWalletRelayPublishError, waitForWalletSignature, whenAppActive } from '../../libs/wallet-relay';

describe('wallet relay readiness', () => {
  afterEach(() => jest.useRealTimers());

  it('waits for a fresh socket before allowing the wallet handoff', async () => {
    let finish!: () => void;
    const relay = { connected: true, restartTransport: jest.fn(() => new Promise<void>(r => { finish = r; })) };
    let ready = false;
    const pending = prepareWalletRelay({ signer: { client: { core: { relayer: relay } } } }).then(() => { ready = true; });
    await Promise.resolve();
    expect(ready).toBe(false);
    expect(relay.restartTransport).toHaveBeenCalledTimes(1);
    finish();
    await pending;
    expect(ready).toBe(true);
  });

  it('waits for an existing connection when restart has not finished it', async () => {
    const relay = { connected: false, restartTransport: jest.fn().mockResolvedValue(undefined), transportOpen: jest.fn(async () => { relay.connected = true; }) };
    await prepareWalletRelay({ client: { core: { relayer: relay } } });
    expect(relay.transportOpen).toHaveBeenCalledTimes(1);
  });

  const working = (request: jest.Mock) => ({
    connected: true, request, subscriber: { topics: ['a'] }, handleBatchMessageEvents: jest.fn().mockResolvedValue(undefined),
    restartTransport: jest.fn().mockResolvedValue(undefined),
  });

  it('keeps a socket that answers, and collects what was waiting', async () => {
    const relay = working(jest.fn().mockResolvedValue({ messages: [{ topic: 'a' }] }));
    await prepareWalletRelay({ client: { core: { relayer: relay } } });
    expect(relay.request).toHaveBeenCalledWith({ method: 'irn_batchFetchMessages', params: { topics: ['a'] } });
    expect(relay.handleBatchMessageEvents).toHaveBeenCalledWith([{ topic: 'a' }]);
    expect(relay.restartTransport).not.toHaveBeenCalled();
  });

  it('replaces a socket that says nothing', async () => {
    jest.useFakeTimers();
    const relay = working(jest.fn(() => new Promise(() => {})));
    const ready = prepareWalletRelay({ client: { core: { relayer: relay } } });
    await jest.advanceTimersByTimeAsync(4_000);
    await ready;
    expect(relay.restartTransport).toHaveBeenCalledTimes(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('leaves injected and local providers alone', async () => {
    const request = jest.fn();
    await prepareWalletRelay({ request });
    expect(request).not.toHaveBeenCalled();
  });

  it('rejects an unavailable relay without sending or repeating a signature', async () => {
    const request = jest.fn();
    const relay = { connected: false, restartTransport: jest.fn().mockRejectedValue(new Error('Offline')) };
    await expect(prepareWalletRelay({ request, signer: { client: { core: { relayer: relay } } } })).rejects.toThrow('Offline');
    expect(request).not.toHaveBeenCalled();
  });

  it('bounds a stuck reconnect so login can be tried again', async () => {
    jest.useFakeTimers();
    const pending = prepareWalletRelay({ client: { core: { relayer: { restartTransport: () => new Promise(() => {}) } } } });
    const check = expect(pending).rejects.toThrow('Wallet connection timed out');
    await jest.advanceTimersByTimeAsync(15_000);
    await check;
    expect(jest.getTimerCount()).toBe(0);
  });

  it('recognizes wrapped publish errors without treating rejection as a reconnect', () => {
    expect(isWalletRelayPublishError({ cause: new Error('Failed to publish payload, please try again. id:1 tag:1108') })).toBe(true);
    expect(isWalletRelayPublishError({ code: 4001, message: 'Failed to publish payload' })).toBe(false);
    expect(isWalletRelayPublishError(new TypeError('Network request failed'))).toBe(false);
  });
});

describe('coming back from the wallet app', () => {
  const { AppState } = require('react-native');
  const listeners = new Set<(state: string) => void>();
  const go = (state: string) => { AppState.currentState = state; [...listeners].forEach(fn => fn(state)); };
  beforeEach(() => {
    listeners.clear();
    AppState.addEventListener.mockImplementation((_: string, fn: (state: string) => void) => {
      listeners.add(fn);
      return { remove: () => listeners.delete(fn) };
    });
  });
  afterEach(() => { AppState.currentState = 'active'; jest.useRealTimers(); });

  it('holds a request until the app is in front', async () => {
    go('background');
    const ready = jest.fn();
    const waiting = whenAppActive().then(ready);
    await Promise.resolve();
    expect(ready).not.toHaveBeenCalled();
    go('active');
    await waiting;
    expect(ready).toHaveBeenCalledTimes(1);
    expect(listeners.size).toBe(0);
  });

  it('reconnects to collect the answer and does not count the time away', async () => {
    jest.useFakeTimers();
    const relay = { connected: true, restartTransport: jest.fn().mockResolvedValue(undefined) };
    let answer!: (value: string) => void;
    const signed = waitForWalletSignature(() => new Promise<string>(resolve => { answer = resolve; }), { client: { core: { relayer: relay } } }, 1000);
    go('background');
    jest.advanceTimersByTime(900);
    go('active');
    await Promise.resolve();
    expect(relay.restartTransport).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(900);
    answer('0xsigned');
    await expect(signed).resolves.toBe('0xsigned');
    expect(listeners.size).toBe(0);
  });
});
