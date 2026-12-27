import { buildSoundtrackTag, closeCutSoundtrackTag, parseSoundtrack, stripSoundtrackTag } from '../../libs/parseSoundtrack';

describe('soundtrack metadata', () => {
  it('reads legacy tags and relative audio paths', () => {
    expect(parseSoundtrack('[soundtrack:42:Song:Artist]')?.url).toBe('https://dehubcdn.ams3.cdn.digitaloceanspaces.com/feed-audio/42-audio.mp3');
    expect(parseSoundtrack('[soundtrack:42:Song:Artist:uploads/song.m4a]')?.url).toContain('/uploads/song.m4a');
  });
  it('preserves a full audio URL', () => {
    expect(parseSoundtrack('[soundtrack:42:Song:Artist:https://example.com/song.mp3?x=1]')?.url).toBe('https://example.com/song.mp3?x=1');
  });
  it('round trips punctuation, brackets, Unicode, and percent signs', () => {
    const sound = { tokenId: '42', title: 'Night: [live] 100% 🎵', creator: 'A:B', url: 'https://example.com/song.mp3' };
    expect(parseSoundtrack(buildSoundtrackTag(sound))).toEqual(sound);
    expect(stripSoundtrackTag(`Caption\n${buildSoundtrackTag(sound)}`)).toBe('Caption');
  });
  it('rejects non-media schemes and tolerates legacy percent signs', () => {
    expect(parseSoundtrack('[soundtrack:42:Song:Artist:javascript:alert(1)]')).toBeNull();
    expect(parseSoundtrack('[soundtrack:42:100%:Artist]')?.title).toBe('100%');
  });
  it('hides and still reads a song tag the API cut short', () => {
    const cut = 'Hard work pays off\n[soundtrack:0:Str8%20MissiLLz%20Mix:%40iLLPeTiLL:https://api.audius.co/v1/tracks/Zp6ZvE7/stream?app_name=Riftn#t=257&page=https%3A%2F%2Faudius.co%2FiLLP';
    expect(stripSoundtrackTag(cut)).toBe('Hard work pays off');
    expect(parseSoundtrack(closeCutSoundtrackTag(cut))?.title).toBe('Str8 MissiLLz Mix');
    expect(closeCutSoundtrackTag('[soundtrack:1:A:B]')).toBe('[soundtrack:1:A:B]');
  });
});
