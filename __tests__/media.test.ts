import { cdnImage } from '../lib/media';

describe('cdnImage', () => {
  it.each(['https://media.riftn.com/images/1.jpg', 'https://dehubcdn.ams3.cdn.digitaloceanspaces.com/images/1.jpg'])('sizes %s', (url) => {
    expect(cdnImage(url, { width: 100 })).toMatch(/\/cdn-cgi\/image\/[^/]+\/https:\/\//);
    expect(cdnImage(url)).toBe(url);
  });

  it('leaves other hosts alone', () => {
    const url = 'https://media.riftn.com.example.org/images/1.jpg';
    expect(cdnImage(url, { width: 100 })).toBe(url);
  });
});
