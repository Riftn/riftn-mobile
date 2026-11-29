
import { keepPlan, keptPieces, nextKeptTime, splitAt, toggleDropped, videoPieces } from '../../libs/video-pieces';

describe('video pieces', () => {
  it('cuts the kept range at each split inside it', () => {
    expect(videoPieces(0, 10, [4, 7, 12])).toEqual([[0, 4], [4, 7], [7, 10]]);
    expect(videoPieces(2, 8)).toEqual([[2, 8]]);
  });

  it('refuses a split that leaves a piece too short', () => {
    expect(splitAt(0, 10, undefined, 0.1)).toBeNull();
    expect(splitAt(0, 10, [4], 4.1)).toBeNull();
    expect(splitAt(0, 10, [4], 6)).toEqual([4, 6]);
  });

  it('takes a piece out and puts it back, never the last one', () => {
    const pieces = videoPieces(0, 10, [4]);
    const dropped = toggleDropped(pieces, undefined, 0);
    expect(keptPieces(0, 10, [4], dropped)).toEqual([[4, 10]]);
    expect(toggleDropped(pieces, dropped, 1)).toBe(dropped);
    expect(toggleDropped(pieces, dropped, 0)).toBeUndefined();
  });

  it('sends kept pieces only when there is a gap, with the trim around them', () => {
    expect(keepPlan(0, 10, [3, 6], [4.5])).toEqual({ keep: [[0, 3], [6, 10]], trimStart: 0, trimEnd: 10 });
    expect(keepPlan(0, 10, [3], [1.5])).toEqual({ trimStart: 3, trimEnd: 10 });
    expect(keepPlan(1, 9, [3])).toEqual({ trimStart: 1, trimEnd: 9 });
  });

  it('jumps playback over a taken-out piece', () => {
    const kept: [number, number][] = [[0, 3], [6, 10]];
    expect(nextKeptTime(kept, 2)).toBe(2);
    expect(nextKeptTime(kept, 4)).toBe(6);
    expect(nextKeptTime(kept, 10.5)).toBeNull();
  });
});
