import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

// A line of equals signs between two JSX tags still compiles: it is drawn as
// text. One sat in the community chat for a day.
const FOLDERS = ['components', 'screens', 'navigation', 'context', 'hooks', 'libs', 'services', 'theme'];

function sources(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(tsx?|js)$/.test(name) ? [path] : [];
  });
}

test('no line of a merge is left in the code', () => {
  const left = FOLDERS.flatMap(sources).filter((path) => /^(<{7} |={7}$|>{7} )/m.test(readFileSync(path, 'utf8')));
  expect(left).toEqual([]);
});
