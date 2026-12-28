import { arcOffset, stemLift } from '../../libs/liveBufferRingLoop';

const RING = 2 * Math.PI * 25;
const ARC = RING * 0.84;

describe('live buffer ring loop', () => {
  it('keeps the stem in the mark at the start and the end of the loop', () => {
    expect(stemLift(0)).toBe(0);
    expect(stemLift(1)).toBeCloseTo(0);
  });

  it('holds the stem up on the ring while the arc runs', () => {
    expect(stemLift(0.16)).toBeCloseTo(1);
    expect(stemLift(0.5)).toBe(1);
    expect(stemLift(0.88)).toBe(1);
  });

  it('grows the arc from the top, then sends the tail round after it', () => {
    expect(arcOffset(0.16)).toBeCloseTo(ARC);
    expect(arcOffset(0.52)).toBeCloseTo(0);
    expect(arcOffset(0.7)).toBeLessThan(0);
    expect(arcOffset(0.89)).toBeCloseTo(-RING);
  });

  it('never jumps: neighbouring moments stay close', () => {
    for (let p = 0.16; p < 0.889; p += 0.001) {
      expect(Math.abs(arcOffset(p + 0.001) - arcOffset(p))).toBeLessThan(RING * 0.012);
    }
  });
});
