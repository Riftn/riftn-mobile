/** Anyone who can hear a Stage can also send on its live channels: only known shapes may pass. */
import {
  readCaption, readCaptionReader, readCaptionTranslation, readRadioLabel, readReaction, readSpokenLine, STAGE_REACTIONS,
} from '../../libs/stage-room-messages';

const odd = [undefined, null, 'text', 5, [], {}, { emoji: {} }, { name: { a: 1 } }, { id: {}, wallet: {}, text: {} }];

describe('messages on an open room channel', () => {
  it('drops every shape it does not know', () => {
    for (const read of [readReaction, readRadioLabel, readCaption, readCaptionTranslation, readCaptionReader, readSpokenLine]) {
      for (const payload of odd) expect(read(payload)).toBeNull();
    }
  });

  it('keeps what the room sends today', () => {
    for (const emoji of STAGE_REACTIONS) expect(readReaction({ emoji, wallet: '0xA' })).toEqual({ emoji, wallet: '0xA' });
    expect(readReaction({ emoji: '🔥', wallet: { a: 1 } })).toEqual({ emoji: '🔥', wallet: '' });
    expect(readReaction({ emoji: 'Send me your keys' })).toBeNull();
    expect(readRadioLabel({ id: 's1', name: 'Jazz FM', favicon: 'https://jazz.fm/logo.png', country: 'UK', tags: 'jazz,smooth' }))
      .toEqual({ id: 's1', name: 'Jazz FM', kind: 'station', favicon: 'https://jazz.fm/logo.png', country: 'UK', tags: 'jazz,smooth' });
    expect(readRadioLabel({ name: 'Mine', kind: 'track', favicon: 'file:///x', tags: 5 }))
      .toEqual({ id: '', name: 'Mine', kind: 'track', favicon: undefined, country: '', tags: '' });
    expect(readCaption({ id: 'l1', wallet: '0xAB', name: 'Sam', text: 'Hello', final: true, kind: 'speech', at: 5 }))
      .toEqual({ id: 'l1', wallet: '0xab', name: 'Sam', text: 'Hello', final: true, kind: 'speech' });
    expect(readCaptionTranslation({ id: 'l1', translations: { es: 'Hola', fr: { a: 1 }, de: '' } })).toEqual({ id: 'l1', translations: { es: 'Hola' } });
    expect(readCaptionReader({ lang: 'es', dub: 'pass' })).toEqual({ lang: 'es', dub: 'pass' });
    expect(readCaptionReader({ lang: 'source' })).toBeNull();
    expect(readSpokenLine({ id: 'l1', lang: 'es', audio: 'AAAA' })).toEqual({ id: 'l1', lang: 'es', audio: 'AAAA' });
    expect(readSpokenLine({ id: 'l1', lang: 'es', audio: 'A'.repeat(400_000) })).toBeNull();
  });
});
