/**
 * The wait for a live's first picture is reported once per opened room, with
 * the transport that showed it, and never for a room nobody opened.
 */
jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
const mockTrack = jest.fn();
jest.mock('../../libs/analytics', () => ({ track: (...args: unknown[]) => mockTrack(...args) }));

import { liveFirstPicture, liveViewerClosed, liveViewerHandedOver, liveViewerOpened } from '../../libs/liveStartClock';

describe('live start clock', () => {
  let now = 1_000_000;
  beforeEach(() => {
    mockTrack.mockClear();
    now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    liveViewerClosed();
  });
  afterEach(() => jest.restoreAllMocks());

  it('reports the wait and the transport once', () => {
    liveViewerOpened();
    now += 1840;
    liveFirstPicture('webrtc');
    liveFirstPicture('hls');
    expect(mockTrack).toHaveBeenCalledTimes(1);
    expect(mockTrack).toHaveBeenCalledWith('live_start', { ms: 1840, transport: 'webrtc', platform: 'ios', handed_over: false });
  });

  it('says when the room took over a player the feed already had running', () => {
    liveViewerOpened();
    liveViewerHandedOver();
    now += 120;
    liveFirstPicture('hls');
    expect(mockTrack).toHaveBeenCalledWith('live_start', { ms: 120, transport: 'hls', platform: 'ios', handed_over: true });
  });

  it('stays quiet for a picture outside an opened room', () => {
    liveFirstPicture('hls');
    liveViewerOpened();
    liveViewerClosed();
    liveFirstPicture('hls');
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it('starts over for the next room and drops a wait too long to mean anything', () => {
    liveViewerOpened();
    now += 5000;
    liveViewerOpened();
    now += 900;
    liveFirstPicture('hls');
    expect(mockTrack).toHaveBeenLastCalledWith('live_start', expect.objectContaining({ ms: 900 }));
    liveViewerOpened();
    now += 130_000;
    liveFirstPicture('hls');
    expect(mockTrack).toHaveBeenCalledTimes(1);
  });
});
