import { externalPlaylist } from '../../libs/external-playlist';

describe('external live playlists', () => {
  it('expands an Owncast server and preserves custom playlists', () => {
    expect(externalPlaylist('https://live.example.org')).toBe('https://live.example.org/hls/stream.m3u8');
    expect(externalPlaylist('https://cdn.example.org/a/index.m3u8')).toBe('https://cdn.example.org/a/index.m3u8');
  });

  it('rejects private hosts, credentials, query strings and non-playlists', () => {
    for (const input of ['http://cast.example.org', 'https://localhost', 'https://127.1',
      'https://user:pass@cast.example.org', 'https://cast.example.org/key.m3u8?secret=x',
      'https://cast.example.org/embed/video', 'https://cast.local', 'https://[::1]']) {
      expect(externalPlaylist(input)).toBeNull();
    }
  });
});
