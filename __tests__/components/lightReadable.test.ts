import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

const root = join(__dirname, '../..');
const files = (dir: string): string[] => readdirSync(join(root, dir), { withFileTypes: true })
  .flatMap((entry) => entry.isDirectory() ? files(`${dir}/${entry.name}`) : /\.tsx$/.test(entry.name) ? [`${dir}/${entry.name}`] : []);

/**
 * System Light turns the greys written in the code around. A field filled with
 * black at some strength is left alone (it is how scrims are written), and its
 * dark words then stand on dark grey.
 */
it('fills no typing box with see-through black', () => {
  const bad = [...files('components'), ...files('screens')].filter((file) => {
    const code = readFileSync(join(root, file), 'utf8');
    return /\b(input|field|textInput)\w*: \{[^}]*backgroundColor: ["']rgba\(0, ?0, ?0/i.test(code);
  });
  expect(bad).toEqual([]);
});

it('keeps the slider patch: without it every slider opens at the far left', () => {
  expect(readFileSync(join(root, 'patches/@react-native-community+slider+5.1.2.patch'), 'utf8')).toContain("width || '100%'");
});
