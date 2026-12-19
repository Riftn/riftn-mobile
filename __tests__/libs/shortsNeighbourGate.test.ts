jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
}));
jest.mock('react-native', () => ({ Platform: { OS: 'android' } }));

import {
  neighboursMayLoad, noteActiveShort, noteActiveShortStarted, noteActiveShortStuck, releasedShortKey,
  isLeanShortsPhone, resetShortsNeighbourGateForTests,
} from '../../libs/shortsNeighbourGate';

describe('shortsNeighbourGate', () => {
  beforeEach(() => { jest.useFakeTimers(); resetShortsNeighbourGateForTests(); });
  afterEach(() => jest.useRealTimers());

  it('lets neighbours load at once on a normal phone', () => {
    noteActiveShort(1);
    expect(neighboursMayLoad()).toBe(true);
  });

  it('goes lean after two stuck Shorts and then waits for the one on screen', () => {
    noteActiveShortStuck();
    expect(isLeanShortsPhone()).toBe(false);
    noteActiveShortStuck();
    expect(isLeanShortsPhone()).toBe(true);
    noteActiveShort(2);
    expect(neighboursMayLoad()).toBe(false);
    noteActiveShortStarted(99);
    expect(neighboursMayLoad()).toBe(false);
    noteActiveShortStarted(2);
    expect(neighboursMayLoad()).toBe(true);
  });

  it('never holds neighbours back for long', () => {
    noteActiveShortStuck(); noteActiveShortStuck();
    noteActiveShort(3);
    expect(neighboursMayLoad()).toBe(false);
    jest.advanceTimersByTime(8000);
    expect(neighboursMayLoad()).toBe(true);
  });

  it('releases the neighbours of the Short on screen only once it has started', () => {
    noteActiveShort(5);
    expect(releasedShortKey()).toBeNull();
    noteActiveShortStarted(4);
    expect(releasedShortKey()).toBeNull();
    noteActiveShortStarted(5);
    expect(releasedShortKey()).toBe(5);
    noteActiveShort(6);
    expect(releasedShortKey()).toBeNull();
  });
});
