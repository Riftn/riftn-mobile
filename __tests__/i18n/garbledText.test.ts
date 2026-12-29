import { readFileSync, readdirSync } from 'fs';
import { join } from 'path';

const DIR = join(__dirname, '../../i18n/locales');
// A lost letter, or a dash or ellipsis that was saved as two or three stray signs.
const GARBLED = /\ufffd|[\u00c2\u00c3\u0106\u0100]\s?[\u0080-\u00bf]|(?<![\d.])\u00a2/;

const texts = (node: unknown, path = ''): [string, string][] =>
  typeof node === 'string'
    ? [[path, node]]
    : node && typeof node === 'object'
      ? Object.entries(node).flatMap(([key, value]) => texts(value, path ? `${path}.${key}` : key))
      : [];

describe('texts in every language', () => {
  it('have no garbled characters', () => {
    const found = readdirSync(DIR)
      .filter((file) => file.endsWith('.json'))
      .flatMap((file) =>
        texts(JSON.parse(readFileSync(join(DIR, file), 'utf8')))
          .filter(([, value]) => GARBLED.test(value))
          .map(([path, value]) => `${file} ${path}: ${value.slice(0, 60)}`),
      );
    expect(found).toEqual([]);
  });
});
