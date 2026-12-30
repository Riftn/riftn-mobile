import { sayOne } from '../../i18n/one-count';

const one = (text: string, language = 'en') => sayOne(text, language, { count: 1 });

describe('a count of one', () => {
  it('takes the plural off the words behind it', () => {
    expect(one('1 followers')).toBe('1 follower');
    expect(one('1 replies')).toBe('1 reply');
    expect(one('1 people are in this chat right now')).toBe('1 person is in this chat right now');
    expect(one('Show 1 more replies')).toBe('Show 1 more reply');
    expect(one('1 new messages from Ana')).toBe('1 new message from Ana');
    expect(one('Paid to 1 holders')).toBe('Paid to 1 holder');
    expect(one('+1 likes · +12 views')).toBe('+1 like · +12 views');
    expect(one('1 matches')).toBe('1 match');
  });

  it('leaves right words, other numbers and prices alone', () => {
    expect(one('1 person likes this')).toBe('1 person likes this');
    expect(one('1 of 12 pages')).toBe('1 of 12 pages');
    expect(one('21 followers')).toBe('21 followers');
    expect(one('1.1 tokens')).toBe('1.1 tokens');
    expect(one('$1 credits')).toBe('$1 credits');
    expect(one('1 was sent')).toBe('1 was sent');
    expect(sayOne('Season 1 games', 'en', { count: 4 })).toBe('Season 1 games');
    expect(sayOne('Season 1 games', 'en', undefined)).toBe('Season 1 games');
  });

  it('knows the main languages', () => {
    expect(one('1 abonnés', 'fr')).toBe('1 abonné');
    expect(one('1 nouveaux messages', 'fr')).toBe('1 nouveau message');
    expect(one('1 fois', 'fr')).toBe('1 fois');
    expect(one('1 seguidores', 'es')).toBe('1 seguidor');
    expect(one('1 dagen', 'nl')).toBe('1 dag');
    expect(one('1 Beiträge', 'de')).toBe('1 Beitrag');
    expect(one('1 giorni', 'it')).toBe('1 giorno');
    expect(one('1 visualizações', 'pt')).toBe('1 visualização');
    expect(one('1 gönderi', 'tr')).toBe('1 gönderi');
  });
});
