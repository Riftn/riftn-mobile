import { readdirSync, readFileSync } from 'fs';
import { join, relative } from 'path';

const ROOT = join(__dirname, '..', '..');

// Home's bar and the feed cards change only with an approved picture.
const HOME = new Set([
  'components/HomeHeader.tsx',
  'components/Home/CategorySelector.tsx',
  'components/Home/CompactVideoCard.tsx',
]);

const sources = ['components', 'screens', 'navigation', 'libs', 'context', 'hooks'].flatMap((folder) =>
  readdirSync(join(ROOT, folder), { recursive: true, encoding: 'utf8' })
    .filter((name) => /\.tsx?$/.test(name))
    .map((name) => join(ROOT, folder, name)),
);

it('draws every icon from components/ui/Icon, never from a second set', () => {
  const strays = sources
    .filter((file) => readFileSync(file, 'utf8').includes('@expo/vector-icons'))
    .map((file) => relative(ROOT, file).replace(/\\/g, '/'))
    .filter((file) => !HOME.has(file));
  expect(strays).toEqual([]);
});
