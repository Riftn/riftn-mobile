import { audioThumbnail } from '../../libs/audioThumbnail';
import { readArtwork, tagLength } from '../../libs/mp3Artwork';

const jpeg = [255, 216, 255, 224, 1, 255, 217];
const png = [137, 80, 78, 71, 13, 10, 26, 10, 1];
function header(version: number, length: number) {
  return Uint8Array.of(73, 68, 51, version, 0, 0, 0, 0, length >> 7, length & 127);
}
function frame(kind: number, bytes: number[], version = 3) {
  const payload = [1, ...Array.from('image/jpeg', c => c.charCodeAt(0)), 0, kind, 255, 254, 65, 0, 0, 0, ...bytes];
  const base = version === 4 ? 128 : 256;
  return [65, 80, 73, 67, 0, 0, Math.floor(payload.length / base), payload.length % base, 0, 0, ...payload];
}

it.each([3, 4])('prefers front art after a long ID3v2.%i frame with a UTF-16 description', version => {
  const body = Uint8Array.of(...frame(4, [...jpeg, ...Array(150).fill(0)], version), ...frame(3, png, version));
  const result = readArtwork(header(version, body.length), body);
  expect(result?.type).toBe('image/png');
  expect(Array.from(result!.bytes)).toEqual(png);
});

it('supports ID3v2.2 PIC and falls back to non-front artwork', () => {
  const body = Uint8Array.of(80, 73, 67, 0, 0, 6 + jpeg.length, 0, 74, 80, 71, 4, 0, ...jpeg);
  expect(readArtwork(header(2, body.length), body)?.bytes).toEqual(Uint8Array.from(jpeg));
});

it('ignores malformed, oversized, truncated and non-image tags', () => {
  expect(tagLength(new Uint8Array(10))).toBe(0);
  const large = header(3, 1);
  large[6] = 5;
  expect(tagLength(large)).toBe(0);
  const body = Uint8Array.from(frame(3, [1, 2, 3]));
  expect(readArtwork(header(3, body.length), body)).toBeUndefined();
  expect(readArtwork(header(3, body.length), body.slice(0, -1))).toBeUndefined();
});

jest.mock('expo-crypto', () => ({ randomUUID: () => 'test' }));
jest.mock('expo-file-system', () => ({
  Paths: { cache: 'file:///cache' },
  File: jest.fn(),
}));

it('reads only the declared tag, closes the input and writes just the selected image', () => {
  const { File } = jest.requireMock('expo-file-system');
  const body = Uint8Array.from(frame(3, jpeg));
  const readBytes = jest.fn().mockReturnValueOnce(header(3, body.length)).mockReturnValueOnce(body);
  const close = jest.fn();
  const write = jest.fn();
  File.mockImplementationOnce(() => ({ size: 2 ** 30, open: () => ({ readBytes, close }) }))
    .mockImplementationOnce(() => ({ uri: 'file:///cache/audio-cover-test.jpg', create: jest.fn(), write }));
  expect(audioThumbnail({ uri: 'file:///song.mp3' })).toBe('file:///cache/audio-cover-test.jpg');
  expect(readBytes.mock.calls).toEqual([[10], [body.length]]);
  expect(write).toHaveBeenCalledWith(Uint8Array.from(jpeg));
  expect(close).toHaveBeenCalledTimes(1);
});
