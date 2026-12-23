import { isSameWording } from '../../libs/same-wording';

describe('a translation that only tidies the original', () => {
  it.each([
    ["Rifters, It's time.", "Rifters, it's time."],
    ['i’m trying to join', 'I’m trying to join.'],
    ['Lets goooo $Rift', 'Let’s goooo $Rift'],
    ['36 bro letsgooo', '36 bro, let’s gooo'],
    ['Merry Christmas Mike and Indi', 'Merry Christmas, Mike and Indi.'],
    ['Bnb was still correct choice', 'Bnb was still the right choice.'],
    ['No need for tg honestly', 'No need for Telegram, honestly.'],
  ])('leaves %s as written for an English reader', (original, translated) => {
    expect(isSameWording(original, translated, 'en')).toBe(true);
  });

  it.each([
    ['bom dia galera, tudo bem?', 'good morning everyone, all good?', 'en'],
    ['Ahmet Kaya - Yorgun Demokrat', 'Ahmet Kaya - Tired Democrat', 'en'],
    ['Riftn çok güzel olmuş', 'Riftn turned out very nice', 'en'],
    ['こんにちは', 'Hello', 'en'],
    // Portuguese and Spanish share most words here; it is still a translation.
    ['la casa grande es muy bonita', 'a casa grande é muito bonita', 'pt'],
  ])('keeps the translation of %s', (original, translated, language) => {
    expect(isSameWording(original, translated, language)).toBe(false);
  });

  it('spots the same words in any language', () => {
    expect(isSameWording('hola a todos', 'Hola a todos.', 'es')).toBe(true);
    expect(isSameWording('🎉🎉', '🎊', 'en')).toBe(false);
  });

  it('turns down an English translation that came back in another language', () => {
    expect(isSameWording('GIF forwarding jumps erratically in same chat', 'GIF iletme aynı sohbette düzensiz şekilde atlıyor', 'en')).toBe(true);
    expect(isSameWording('Merhaba herkese, nasılsınız', 'Hello everyone, how are you', 'en')).toBe(false);
    expect(isSameWording('Bu akşam İstanbul maçı var', 'The Istanbul match is on tonight', 'en')).toBe(false);
  });
});
