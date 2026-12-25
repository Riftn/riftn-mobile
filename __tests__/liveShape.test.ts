import { fitBox, liveRatio } from '../lib/liveShape';

const at = (ms: number, w = 1280, h = 720) => ({
  frameSize: { w, h },
  thumbnail: `live/thumbnails/6b2d41425d2868e2fee3db7c-${ms}.jpg`,
});
const T = 1798135167971;

describe('the shape of a live', () => {
  it('follows the latest picture, not the shape the stream announced', () => {
    expect(liveRatio(at(T), 0)).toBeCloseTo(16 / 9);
    expect(liveRatio(at(T, 788, 1042), 0)).toBeCloseTo(0.756, 2);
  });
  it('waits for a new picture after the player saw a change', () => {
    expect(liveRatio(at(T), T + 1)).toBeNull();
    expect(liveRatio(at(T + 5000), T + 1)).toBeCloseTo(16 / 9);
  });
  it('leaves the player alone when the size is unknown', () => {
    expect(liveRatio(null, 0)).toBeNull();
    expect(liveRatio({ thumbnail: null }, 0)).toBeNull();
    expect(liveRatio(at(T, 0, 720), 0)).toBeNull();
  });
  it('fits a box whole and centred', () => {
    expect(fitBox({ width: 1920, height: 1080 }, 16 / 9)).toEqual({ left: 0, top: 0, width: 1920, height: 1080 });
    expect(fitBox({ width: 1920, height: 1080 }, 0.5)).toEqual({ left: 690, top: 0, width: 540, height: 1080 });
    expect(fitBox({ width: 1000, height: 1000 }, 2)).toEqual({ left: 0, top: 250, width: 1000, height: 500 });
  });
});
