import { mediaHandoffThumb } from '../../libs/mediaHandoffThumb';

describe('mediaHandoffThumb', () => {
  it('uses the video poster, the tapped photo, or the first item picture', () => {
    expect(mediaHandoffThumb({ initialThumbnail: 'poster.jpg' })).toBe('poster.jpg');
    expect(mediaHandoffThumb({ images: ['a.jpg', 'b.jpg'], initialIndex: 1 })).toBe('b.jpg');
    expect(mediaHandoffThumb({ initialItems: [{ imageUrls: ['c.jpg'] }], initialIndex: 0 })).toBe('c.jpg');
    expect(mediaHandoffThumb(undefined)).toBeNull();
  });
});
