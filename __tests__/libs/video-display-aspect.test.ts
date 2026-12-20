import { compactCoverSize, mp4QuarterTurn, replayDisplayAspect, videoQuarterTurn } from '../../libs/video-display-aspect';

function atom(type: string, ...parts: Uint8Array[]): Uint8Array {
  const result = new Uint8Array(8 + parts.reduce((size, part) => size + part.length, 0));
  new DataView(result.buffer).setUint32(0, result.length);
  result.set(Array.from(type, char => char.charCodeAt(0)), 4);
  let offset = 8;
  for (const part of parts) { result.set(part, offset); offset += part.length; }
  return result;
}

function track(rotated: boolean, version = 0, handler = 'vide'): Uint8Array {
  const matrix = version === 1 ? 52 : 40;
  const payload = new Uint8Array(matrix + 44);
  payload[0] = version;
  const data = new DataView(payload.buffer);
  data.setInt32(matrix, rotated ? 0 : 65536);
  data.setInt32(matrix + 4, rotated ? 65536 : 0);
  data.setInt32(matrix + 12, rotated ? -65536 : 0);
  data.setInt32(matrix + 16, rotated ? 0 : 65536);
  data.setUint32(matrix + 36, 1280 * 65536);
  data.setUint32(matrix + 40, 720 * 65536);
  const mediaHandler = new Uint8Array(12);
  mediaHandler.set(Array.from(handler, char => char.charCodeAt(0)), 8);
  return atom('trak', atom('tkhd', payload), atom('mdia', atom('hdlr', mediaHandler)));
}

afterEach(() => jest.restoreAllMocks());

describe('MP4 display orientation', () => {
  it('keeps compact live covers upright within the same long edge', () => {
    expect(compactCoverSize(9 / 16, 150)).toEqual({ width: 84.375, aspectRatio: 9 / 16 });
    expect(compactCoverSize(16 / 9, 150)).toEqual({ width: 150, aspectRatio: 16 / 9 });
    expect(compactCoverSize(1, 150)).toEqual({ width: 150, aspectRatio: 1 });
    expect(compactCoverSize(NaN, 150)).toEqual({ width: 150, aspectRatio: 16 / 9 });
  });

  it('sizes an unplayed replay from its rotated track and shares the player probe', async () => {
    const fetch = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce({ status: 206, arrayBuffer: async () => atom('moov', track(true)).buffer } as Response)
      .mockResolvedValueOnce({ status: 206, arrayBuffer: async () => atom('moov', track(false)).buffer } as Response)
      .mockResolvedValueOnce({ status: 404 } as Response);
    await expect(replayDisplayAspect('portrait-cover')).resolves.toBe(9 / 16);
    await expect(videoQuarterTurn('portrait-cover')).resolves.toBe(true);
    await expect(replayDisplayAspect('landscape-cover')).resolves.toBe(16 / 9);
    await expect(replayDisplayAspect('missing-track')).resolves.toBeNull();
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it.each([0, 1])('reads the quarter-turn display matrix in version %s track headers', version => {
    const file = atom('moov', track(true, version));
    expect(mp4QuarterTurn(file.buffer as ArrayBuffer)).toBe(true);
  });

  it('keeps an unrotated landscape clip landscape even with a portrait cover', () => {
    expect(mp4QuarterTurn(atom('moov', track(false)).buffer as ArrayBuffer)).toBe(false);
  });

  it('ignores audio matrices and finds the video track', () => {
    expect(mp4QuarterTurn(atom('moov', track(false, 0, 'soun'), track(true)).buffer as ArrayBuffer)).toBe(true);
  });

  it('finds metadata in a suffix beginning inside media payload', () => {
    const moov = atom('moov', track(true));
    const suffix = new Uint8Array(25 + moov.length);
    suffix.set(moov, 25);
    expect(mp4QuarterTurn(suffix.buffer)).toBe(true);
  });

  it('returns unknown for missing or truncated metadata', () => {
    expect(mp4QuarterTurn(new ArrayBuffer(4))).toBeNull();
    const file = atom('moov', track(true));
    expect(mp4QuarterTurn(file.buffer.slice(0, 20) as ArrayBuffer)).toBeNull();
  });

  it('deduplicates a bounded header request for the same clip', async () => {
    const fetch = jest.spyOn(global, 'fetch').mockResolvedValue({
      status: 206, arrayBuffer: async () => atom('moov', track(true)).buffer,
    } as Response);
    const values = await Promise.all([videoQuarterTurn('clip-rotated'), videoQuarterTurn('clip-rotated')]);
    expect(values).toEqual([true, true]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith('clip-rotated', { headers: { Range: 'bytes=0-65535' } });
  });

  it('checks one bounded suffix when the header has no track metadata', async () => {
    const fetch = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce({ status: 206, arrayBuffer: async () => new ArrayBuffer(0) } as Response)
      .mockResolvedValueOnce({ status: 206, arrayBuffer: async () => atom('moov', track(true)).buffer } as Response);
    await expect(videoQuarterTurn('clip-suffix')).resolves.toBe(true);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(fetch).toHaveBeenLastCalledWith('clip-suffix', { headers: { Range: 'bytes=-131072' } });
  });

  it('turns a size that still matches the stored file, never one already upright', async () => {
    jest.spyOn(global, 'fetch').mockResolvedValue({
      status: 206, arrayBuffer: async () => atom('moov', track(true)).buffer,
    } as Response);
    // Stored 1280x720 with a quarter turn: a 1280x720 report is the stored size, a 720x1280 one is already upright.
    await expect(videoQuarterTurn('clip-ladder', { width: 1280, height: 720 })).resolves.toBe(true);
    await expect(videoQuarterTurn('clip-ladder', { width: 720, height: 1280 })).resolves.toBe(false);
  });
});
