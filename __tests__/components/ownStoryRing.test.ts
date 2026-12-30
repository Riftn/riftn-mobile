import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const src = readFileSync(resolve(__dirname, '../../components/Stories/StoryShelf.tsx'), 'utf8');

it('your own watched story keeps a faint ring, everyone else loses theirs', () => {
  expect(src).toContain('const seen = viewed && !own;');
  expect(src).toContain('viewed && own ? c.ringSeen');
  expect(src.match(/<PillFace[^>]* own[ >]/g)).toHaveLength(1);
});
