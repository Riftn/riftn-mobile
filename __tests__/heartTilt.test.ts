import { nextHeartTilt } from '../libs/tap-reaction-layer';

it('leans the heart a different way on every tap', () => {
  let last = 0;
  for (let i = 0; i < 200; i += 1) {
    const tilt = nextHeartTilt();
    expect([15, 30, 45]).toContain(Math.abs(tilt));
    expect(tilt).not.toBe(last);
    last = tilt;
  }
});
