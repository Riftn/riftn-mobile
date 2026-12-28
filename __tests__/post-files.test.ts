import { cleanFilePrice, filePart, MAX_FILE_PRICE, postFileKey, shownAs } from '../services/post-files.service';

jest.mock('../libs/api.client', () => ({ apiClient: { fetch: jest.fn() } }));
jest.mock('../libs/auth.utils', () => ({ getAuthToken: jest.fn(async () => null) }));
jest.mock('../services/drive.service', () => ({}));

const file = { fileId: 'b'.repeat(24), name: 'pack.zip', size: 10, mime: 'application/zip', kind: 'archive', price: '25' };

test('a price is whole tokens, empty is free and it stops at the ceiling', () => {
  expect(cleanFilePrice('1,250 ')).toBe('1250');
  expect(cleanFilePrice('0')).toBe('');
  expect(cleanFilePrice('007')).toBe('7');
  expect(cleanFilePrice('9999999')).toBe(String(MAX_FILE_PRICE));
});

test('only a text or photo post sends the file', () => {
  expect(JSON.parse(filePart(file, 'feed-images')!)).toEqual({ fileId: file.fileId, price: 25 });
  expect(JSON.parse(filePart({ ...file, price: '' }, 'feed-simple')!)).toEqual({ fileId: file.fileId, price: 0 });
  expect(filePart(file, 'video')).toBeUndefined();
  expect(filePart(null, 'feed-simple')).toBeUndefined();
});

test('what one account owns stays apart from the next', () => {
  expect(postFileKey('9', '0xAB')).toEqual(postFileKey('9', '0xab'));
  expect(postFileKey('9', '0xab')).not.toEqual(postFileKey('9', null));
});

describe('shownAs', () => {
  it('knows pictures and videos by type, or by name when the type is missing', () => {
    expect(shownAs('a.png', 'image/png')).toBe('image/png');
    expect(shownAs('clip.MOV', '')).toBe('video/quicktime');
    expect(shownAs('photo.jpg', 'application/octet-stream')).toBe('image/jpeg');
  });
  it('leaves everything else a file', () => {
    expect(shownAs('book.pdf', 'application/pdf')).toBeNull();
    expect(shownAs('art.psd', 'image/vnd.adobe.photoshop')).toBeNull();
    expect(shownAs('noending')).toBeNull();
  });
});
