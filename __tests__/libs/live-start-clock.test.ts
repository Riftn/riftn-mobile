/**
 * The wait for a live's first picture is reported once per opened room, with
 * the transport that showed it, and never for a room nobody opened. Opens and
 * exits before any picture are counted too, so a live that never starts shows.
 */
jest.mock('react-native', () => ({ Platform: { OS: 'ios' } }));
const mockTrack = jest.fn();
jest.mock('../../libs/analytics', () => ({ track: (...args: unknown[]) => mockTrack(...args) }));

import {
  liveFirstPicture,
  liveViewerClosed,
  liveViewerFellBack,
  liveViewerHandedOver,
  liveViewerOpened,
} from '../../libs/liveStartClock';

const sent = (event: string) => mockTrack.mock.calls.filter(([name]) => name === event).map(([, props]) => props);

describe('live start clock', () => {
  let now = 1_000_000;
  beforeEach(() => {
    now = 1_000_000;
    jest.spyOn(Date, 'now').mockImplementation(() => now);
    liveViewerClosed();
    mockTrack.mockClear();
  });
  afterEach(() => jest.restoreAllMocks());

  it('reports the open, then the wait and the transport once', () => {
    liveViewerOpened();
    now += 1840;
    liveFirstPicture('webrtc');
    liveFirstPicture('hls');
    expect(sent('live_open')).toEqual([{ platform: 'ios' }]);
    expect(sent('live_start')).toEqual([{ ms: 1840, transport: 'webrtc', platform: 'ios', handed_over: false }]);
    expect(sent('live_quit')).toEqual([]);
  });

  it('says when the room took over a player the feed already had running', () => {
    liveViewerOpened();
    liveViewerHandedOver();
    now += 120;
    liveFirstPicture('hls');
    expect(sent('live_start')).toEqual([{ ms: 120, transport: 'hls', platform: 'ios', handed_over: true }]);
  });

  it('says why HLS took over from WebRTC, and the keyframe gap when it was the reason', () => {
    liveViewerOpened();
    liveViewerFellBack('slow keyframes', 4.17);
    liveViewerFellBack('no picture');
    now += 2100;
    liveFirstPicture('hls');
    expect(sent('live_start')).toEqual([
      { ms: 2100, transport: 'hls', platform: 'ios', handed_over: false, fell_back: 'slow keyframes', keyframe_sec: 4.17 },
    ]);
  });

  it('counts a viewer who left before any picture, with how long they waited', () => {
    liveViewerOpened();
    liveViewerFellBack('no answer');
    now += 7300;
    liveViewerClosed();
    expect(sent('live_quit')).toEqual([{ ms: 7300, platform: 'ios', fell_back: 'no answer' }]);
    liveFirstPicture('hls');
    expect(sent('live_start')).toEqual([]);
  });

  it('does not count a room swiped past, or a close after the picture', () => {
    liveViewerOpened();
    now += 400;
    liveViewerClosed();
    liveViewerOpened();
    now += 900;
    liveFirstPicture('hls');
    now += 60_000;
    liveViewerClosed();
    expect(sent('live_quit')).toEqual([]);
  });

  it('stays quiet for a picture outside an opened room', () => {
    liveFirstPicture('hls');
    expect(mockTrack).not.toHaveBeenCalled();
  });

  it('starts over for the next room and drops a wait too long to mean anything', () => {
    liveViewerOpened();
    now += 5000;
    liveViewerOpened();
    now += 900;
    liveFirstPicture('hls');
    expect(sent('live_start')).toEqual([expect.objectContaining({ ms: 900 })]);
    // The first room was left without a picture after five seconds.
    expect(sent('live_quit')).toEqual([{ ms: 5000, platform: 'ios' }]);
    liveViewerOpened();
    now += 130_000;
    liveFirstPicture('hls');
    expect(sent('live_start')).toHaveLength(1);
  });
});
