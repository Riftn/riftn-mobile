jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));
jest.mock('react-native-reanimated', () => ({ __esModule: true, makeMutable: (value: unknown) => ({ value }) }));

import {
  DEFAULT_SETTLE_POWER,
  DEFAULT_SETTLE_SPEED,
  applyScrollTuneLink,
  settleDistance,
  settleOn,
  settlePower,
  settleSpeed,
  settleTime,
} from '../../libs/flingSettle';

describe('fling settle curve', () => {
  it('rests one second after the settle speed, sooner when slower', () => {
    expect(settleTime(1370, 1370, 1.1)).toBeCloseTo(1, 5);
    expect(settleTime(-1370, 1370, 1.1)).toBeCloseTo(1, 5);
    expect(settleTime(400, 1370, 1.1)).toBeLessThan(0.4);
  });

  it('covers less ground the less time is left, and none at rest', () => {
    const whole = settleDistance(1, 1370, 1.1);
    expect(whole).toBeCloseTo(1370 / 2.1, 3);
    expect(settleDistance(0.5, 1370, 1.1)).toBeLessThan(whole / 2);
    expect(settleDistance(0, 1370, 1.1)).toBe(0);
    expect(settleDistance(-0.1, 1370, 1.1)).toBe(0);
  });

  it('starts at the speed it took over at', () => {
    const seconds = settleTime(900, 1370, 1.1);
    const step = 0.001;
    const speed = (settleDistance(seconds, 1370, 1.1) - settleDistance(seconds - step, 1370, 1.1)) / step;
    expect(speed).toBeGreaterThan(890);
    expect(speed).toBeLessThan(901);
  });
});

describe('scroll tune link', () => {
  afterEach(() => applyScrollTuneLink('dehub://scroll-tune/off'));

  it('ignores every other link', () => {
    expect(applyScrollTuneLink('dehub://app/post/1')).toBe(false);
    expect(applyScrollTuneLink(null)).toBe(false);
  });

  it('switches on with the defaults, or with the numbers given', () => {
    expect(applyScrollTuneLink('dehub://scroll-tune/on')).toBe(true);
    expect(settleOn.value).toBe(true);
    expect(settleSpeed.value).toBe(DEFAULT_SETTLE_SPEED);
    expect(settlePower.value).toBe(DEFAULT_SETTLE_POWER);
    applyScrollTuneLink('dehub://scroll-tune/on/1100/1.3');
    expect(settleSpeed.value).toBe(1100);
    expect(settlePower.value).toBe(1.3);
  });

  it('falls back to the defaults on numbers out of range', () => {
    applyScrollTuneLink('dehub://scroll-tune/on/9/99');
    expect(settleSpeed.value).toBe(DEFAULT_SETTLE_SPEED);
    expect(settlePower.value).toBe(DEFAULT_SETTLE_POWER);
  });

  it('switches off', () => {
    applyScrollTuneLink('dehub://scroll-tune/on');
    applyScrollTuneLink('dehub://scroll-tune/off');
    expect(settleOn.value).toBe(false);
  });
});
