import { loginClipLanes, loginTileRange } from '../libs/login-clip-lanes';

describe('loginTileRange', () => {
  it('only plays tiles with visible pixels', () => {
    expect(loginTileRange(0, 100, 100, 8)).toEqual({ first: 0, end: 1 });
    expect(loginTileRange(92, 8, 100, 8)).toEqual({ first: 1, end: 1 });
    expect(loginTileRange(91, 10, 100, 8)).toEqual({ first: 0, end: 2 });
  });

  it('keeps the same visible clips across an offset loop on a tall screen', () => {
    const start = loginTileRange(40, 295, 100, 8);
    const end = loginTileRange(440, 295, 100, 8);
    expect(start).toEqual({ first: 0, end: 4 });
    expect(end).toEqual({ first: start.first + 4, end: start.end + 4 });
  });
});

describe('loginClipLanes', () => {
  it('keeps every clip exactly once across the two lanes', () => {
    const clips = ['a', 'b', 'c', 'd', 'e'];
    const lanes = loginClipLanes(clips, () => 0);
    expect([...lanes.first, ...lanes.second].sort()).toEqual(clips);
    expect(lanes.first).toHaveLength(3);
    expect(lanes.second).toHaveLength(2);
    expect(clips).toEqual(['a', 'b', 'c', 'd', 'e']);
  });
  it('changes the first visible clips when the shuffle changes', () => {
    const clips = ['a', 'b', 'c', 'd'];
    expect(loginClipLanes(clips, () => 0).first).not.toEqual(
      loginClipLanes(clips, () => 0.999).first,
    );
  });
  it('handles an empty catalogue', () => {
    expect(loginClipLanes([])).toEqual({ first: [], second: [] });
  });
  it('limits each visit to eight distinct clips from a larger catalogue', () => {
    const catalogue = Array.from({ length: 18 }, (_, i) => String(i));
    const lanes = loginClipLanes(catalogue, () => 0.25);
    const selected = [...lanes.first, ...lanes.second];
    expect(lanes.first).toHaveLength(4);
    expect(lanes.second).toHaveLength(4);
    expect(new Set(selected).size).toBe(8);
    expect(selected.every(clip => catalogue.includes(clip))).toBe(true);
  });
});

