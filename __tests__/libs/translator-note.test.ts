import { stripTranslatorNote } from '../../libs/translator-note';

describe('stripTranslatorNote', () => {
  it('drops a note set under a rule line', () => {
    const out = 'Şu anda 8:34 akşam saatleri... Sizin ülkenizde ne saat?\n\n—\n*(Eğer sadece saat veya zamanla ilgili bir soruysen, bu şekilde çevrilir.)*';
    expect(stripTranslatorNote("It's 8:34pm here .. how about your country", out))
      .toBe('Şu anda 8:34 akşam saatleri... Sizin ülkenizde ne saat?');
  });

  it('drops a trailing bracketed note with no rule line', () => {
    expect(stripTranslatorNote('see you soon', 'yakında görüşürüz\n\n(Bu gayri resmi bir veda ifadesidir.)'))
      .toBe('yakında görüşürüz');
  });

  it('drops a labelled note', () => {
    expect(stripTranslatorNote('ok bro', 'tamam kanka\n\nNot: "bro" samimi bir hitaptır.')).toBe('tamam kanka');
  });

  it('keeps brackets and rules the author wrote', () => {
    const src = 'Rules\n---\n(be kind)';
    const out = 'Kurallar\n---\n(nazik ol)';
    expect(stripTranslatorNote(src, out)).toBe(out);
  });

  it('keeps a one-line translation and inline brackets', () => {
    expect(stripTranslatorNote('hello (friend)', 'merhaba (arkadaş)')).toBe('merhaba (arkadaş)');
    expect(stripTranslatorNote('a\nb', 'x\ny (z) w')).toBe('x\ny (z) w');
  });

  it('never empties a translation', () => {
    expect(stripTranslatorNote('(hi)', '(merhaba)')).toBe('(merhaba)');
  });
});
describe('stripTranslatorNote, notes seen in the cache', () => {
  it('cuts everything after the first rule line', () => {
    const out = 'Tepki simgesi üst üste bindirme için ikon\n\n---\n*(Eğer sadece bu metin ise, orijinalini döndürürüm.)*\n\n**Orijinal metin:**\nReaction icon\n\n---\n*(x)*';
    expect(stripTranslatorNote('Reaction icon overlay for sent reactions', out)).toBe('Tepki simgesi üst üste bindirme için ikon');
  });
});
