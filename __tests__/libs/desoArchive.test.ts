import { archiveImage, archiveOriginal, archiveVideo } from '../../libs/deso-archive';
describe('DeSo archive source-only playback', () => {
  const uid = 'a'.repeat(32);
  it('accepts exact public DeSo image and Cloudflare Stream player URLs', () => {
    expect(archiveImage('https://images.deso.org/photo.png')).toBe('https://images.deso.org/photo.png');
    expect(archiveVideo('https://iframe.videodelivery.net/' + uid, 'stream')).toBe('https://iframe.videodelivery.net/' + uid);
    expect(archiveVideo('https://customer-example.cloudflarestream.com/' + uid + '/iframe', 'stream')).toBe('https://customer-example.cloudflarestream.com/' + uid + '/iframe');
    expect(archiveOriginal('b'.repeat(64))).toBe('https://diamondapp.com/posts/'+'b'.repeat(64));
  });
  it('never embeds arbitrary hosts, private tokens, userinfo, or insecure links', () => {
    expect(archiveImage('https://images.deso.org.evil.example/a.png')).toBeUndefined();
    expect(archiveImage('http://images.deso.org/a.png')).toBeUndefined();
    expect(archiveImage('https://images.deso.org/a.png?token=private')).toBeUndefined();
    expect(archiveVideo('https://iframe.videodelivery.net/' + uid + '?token=private', 'stream')).toBeUndefined();
    expect(archiveVideo('https://iframe.videodelivery.net/eyJprivateToken', 'stream')).toBeUndefined();
    expect(archiveVideo('https://other.example/file.mp4','direct')).toBeUndefined();
    expect(archiveOriginal('https://evil.example')).toBeUndefined();
  });
});
