const mockStore = new Map<string, boolean | number>();
jest.mock('../../libs/storage', () => ({
  storage: {
    getBoolean: (k: string) => mockStore.get(k),
    getNumber: (k: string) => mockStore.get(k),
    set: (k: string, v: boolean | number) => { mockStore.set(k, v); },
    delete: (k: string) => { mockStore.delete(k); },
  },
}));

import { AppState } from 'react-native';
import { claimMinimalLaunch, settleMinimalLaunch } from '../../libs/minimalBootGuard';

describe('themed launch guard', () => {
  beforeEach(() => {
    mockStore.clear();
    (AppState as any).currentState = 'active';
  });

  it('lets a launch start in its theme and stays clear once the app is on screen', () => {
    expect(claimMinimalLaunch()).toBe(true);
    settleMinimalLaunch();
    expect(claimMinimalLaunch()).toBe(true);
  });

  it('keeps the theme after one launch that never came up', () => {
    expect(claimMinimalLaunch()).toBe(true);
    // closed from the app switcher while still starting
    expect(claimMinimalLaunch()).toBe(true);
  });

  it('falls back after two launches in a row that never came up, then lets the next one try again', () => {
    expect(claimMinimalLaunch()).toBe(true);
    expect(claimMinimalLaunch()).toBe(true);
    expect(claimMinimalLaunch()).toBe(false);
    expect(claimMinimalLaunch()).toBe(true);
  });

  it('leaves no note for a launch in the background', () => {
    (AppState as any).currentState = 'background';
    expect(claimMinimalLaunch()).toBe(true);
    expect(claimMinimalLaunch()).toBe(true);
    expect(claimMinimalLaunch()).toBe(true);
    expect(mockStore.size).toBe(0);
  });

  it('does not leave an unfinished launch marker when preferences arrive after reveal', () => {
    settleMinimalLaunch();
    expect(claimMinimalLaunch(true)).toBe(true);
    expect(mockStore.size).toBe(0);
  });
});
