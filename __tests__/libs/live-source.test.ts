import { pendingLiveSource, setLiveSourceSuspended } from '../../libs/live-source';
import { replaceVideoSource } from '../../libs/video-source';

const master = 'https://example.com/room/index.m3u8';

function nativePlayer() {
  return {
    pause: jest.fn(),
    replaceAsync: jest.fn(async (_source: unknown) => {}),
  };
}

describe('shared live source during publisher disconnects', () => {
  it('detaches once across holders and reopens the master only on resume', async () => {
    const player = nativePlayer();
    setLiveSourceSuspended(player, master, false);
    expect(player.replaceAsync).not.toHaveBeenCalled();
    setLiveSourceSuspended(player, master, true);
    setLiveSourceSuspended(player, master, true);
    expect(player.pause).toHaveBeenCalledTimes(1);
    expect(player.replaceAsync.mock.calls).toEqual([[null]]);
    setLiveSourceSuspended(player, master, false);
    const ready = pendingLiveSource(player);
    setLiveSourceSuspended(player, master, false);
    expect(pendingLiveSource(player)).toBe(ready);
    await ready;
    expect(player.replaceAsync.mock.calls).toEqual([[null], [master]]);
    expect(pendingLiveSource(player)).toBeUndefined();
  });

  it('clears a pending recovery before loading the new session', async () => {
    const player = nativePlayer();
    let finish!: () => void;
    player.replaceAsync.mockImplementationOnce(() => new Promise<void>(resolve => { finish = resolve; }));
    const retry = replaceVideoSource(player, master);
    setLiveSourceSuspended(player, master, true);
    const source = { uri: master, metadata: { title: 'Live' } };
    setLiveSourceSuspended(player, source, false);
    expect(player.replaceAsync).toHaveBeenCalledTimes(1);
    finish();
    await retry;
    await pendingLiveSource(player);
    expect(player.replaceAsync.mock.calls).toEqual([[master], [null], [source]]);
  });
});
