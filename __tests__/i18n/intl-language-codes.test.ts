import '../../i18n/intl-language-codes';

const day = new Date('2023-05-14T12:00:00Z');
const month = { month: 'long', year: 'numeric', timeZone: 'UTC' } as const;

describe('dates and numbers accept the app language code zh_tw', () => {
  it('formats the profile joined date', () => {
    expect(day.toLocaleDateString('zh_tw', month)).toBe('2023年5月');
  });

  it('accepts it everywhere a language can be passed', () => {
    expect(() => {
      day.toLocaleString('zh_tw');
      day.toLocaleTimeString('zh_tw');
      (1200).toLocaleString(['zh_tw', 'en']);
      'a'.localeCompare('b', 'zh_tw');
      'a'.toLocaleUpperCase('zh_tw');
      new Intl.NumberFormat('zh_tw').format(1200);
      Intl.DateTimeFormat('zh_tw').format(day);
      new Intl.RelativeTimeFormat('zh_tw').format(-1, 'day');
      new Intl.PluralRules('zh_tw').select(2);
    }).not.toThrow();
  });

  it('leaves other languages and the device default alone', () => {
    expect(day.toLocaleDateString('fr', month)).toBe('mai 2023');
    expect((1234.5).toLocaleString('de')).toBe('1.234,5');
    expect(() => (1).toLocaleString()).not.toThrow();
    expect('a'.localeCompare('b')).toBeLessThan(0);
    expect(new Intl.NumberFormat('en')).toBeInstanceOf(Intl.NumberFormat);
    expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBeTruthy();
  });
});
