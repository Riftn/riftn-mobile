import i18n from 'i18next';
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';
import { shortestSpan, spanText } from '../../libs/short-span';

jest.mock('i18next', () => ({ __esModule: true, default: { language: 'en' } }));

const speak = (language: string) => { (i18n as { language: string }).language = language; };

describe('short lengths of time', () => {
  afterEach(() => speak('en'));

  it('keeps the short English form', () => {
    expect(spanText({ day: 2, hour: 4 })).toBe('2d 4h');
    expect(spanText({ hour: 3, minute: 12 })).toBe('3h 12m');
    expect(spanText({ minute: 4, second: 9 }, { pad: true })).toBe('4m 09s');
    expect(spanText({ hour: 1, minute: undefined })).toBe('1h');
    expect(spanText({ minute: 2 }, { roomy: true })).toBe('2 min');
    expect([45, 720, 18000, 259200].map(shortestSpan)).toEqual(['45s', '12m', '5h', '3d']);
  });

  it('writes the units in the picked language', () => {
    speak('fr');
    expect(spanText({ day: 2, hour: 4 })).toBe('2j 4h');
    speak('ko');
    expect(spanText({ hour: 3, minute: 12 })).toBe('3시간 12분');
    speak('pt');
    expect(spanText({ day: 1 })).toBe('1 dia');
    expect(spanText({ day: 3 })).toBe('3 dias');
    speak('gsw');
    expect(spanText({ hour: 3 })).toBe('3 Std.');
    speak('sv');
    expect(spanText({ hour: 3 })).toBe('3h');
  });

  it('is used for every length on screen', () => {
    // "21m 21s" glued together by hand stays English in every other language.
    const glued = /\}(?:d|h|m) \$\{[^}]*\}(?:h|m|s)`/;
    const root = join(__dirname, '..', '..');
    const left = ['components', 'screens', 'libs', 'hooks', 'services'].flatMap((folder) =>
      (readdirSync(join(root, folder), { recursive: true }) as string[])
        .filter((file) => /\.tsx?$/.test(file))
        .map((file) => join(folder, file))
        .filter((file) => glued.test(readFileSync(join(root, file), 'utf8'))));
    expect(left).toEqual([]);
  });
});
