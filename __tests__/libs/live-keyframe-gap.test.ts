/**
 * A live whose keyframes are seconds apart goes to HLS first on an iPhone:
 * the gap is asked of the server once per room and only a real, long gap
 * counts.
 */
const mockGet = jest.fn();
jest.mock('../../libs/api.client', () => ({ apiClient: { get: (...args: unknown[]) => mockGet(...args) } }));

import { isSlowKeyframeGap, liveKeyframeGap, SLOW_KEYFRAME_GAP_SEC } from '../../libs/liveKeyframeGap';

describe('live keyframe gap', () => {
  beforeEach(() => mockGet.mockReset());

  it('calls only a gap above the limit slow', () => {
    expect(isSlowKeyframeGap(2)).toBe(false);
    expect(isSlowKeyframeGap(SLOW_KEYFRAME_GAP_SEC)).toBe(false);
    expect(isSlowKeyframeGap(4.17)).toBe(true);
    expect(isSlowKeyframeGap(null)).toBe(false);
    expect(isSlowKeyframeGap(undefined)).toBe(false);
    expect(isSlowKeyframeGap(Number.NaN)).toBe(false);
  });

  it('asks the public ingest status once per room and remembers the answer', async () => {
    mockGet.mockResolvedValue({ isActive: true, keyframeSec: 4.17 });
    const id = 'a'.repeat(24);
    const [first, second] = await Promise.all([liveKeyframeGap(id), liveKeyframeGap(id)]);
    expect(first).toBe(4.17);
    expect(second).toBe(4.17);
    expect(await liveKeyframeGap(id)).toBe(4.17);
    expect(mockGet).toHaveBeenCalledTimes(1);
    expect(mockGet).toHaveBeenCalledWith(`/live/${id}/ingest-status`, { isAuthRequired: false });
  });

  it('reads a wrapped answer, and says nothing when the server has no gap or fails', async () => {
    mockGet.mockResolvedValueOnce({ result: { keyframeSec: 8 } });
    expect(await liveKeyframeGap('b'.repeat(24))).toBe(8);
    mockGet.mockResolvedValueOnce({ isActive: true });
    expect(await liveKeyframeGap('c'.repeat(24))).toBeNull();
    mockGet.mockRejectedValueOnce(new Error('offline'));
    expect(await liveKeyframeGap('d'.repeat(24))).toBeNull();
  });
});
