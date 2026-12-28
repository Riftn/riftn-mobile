import fs from 'fs';
import path from 'path';

/**
 * One text box in the whole app: `rounded-[12px] border border-white/10 bg-white/5`.
 * Grey blocks (`bg-theme-neutrals-800`, `bg-zinc-900`, …) are solid on scenery and
 * come out as a different shade on every screen.
 */
const root = path.join(__dirname, '../..');
const files = (dir: string): string[] => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? files(`${dir}/${entry.name}`) : entry.name.endsWith('.tsx') ? [`${dir}/${entry.name}`] : []);

const GREY = /(?<![\w:-])bg-(?:theme-neutrals-[6-9]00|zinc-[6-9]00|black\/)/;

it('no text box is a grey block of its own', () => {
  const odd = ['components', 'screens'].flatMap(files)
    .filter((file) => !/\/editor\//i.test(file))
    .flatMap((file) => {
      const source = fs.readFileSync(path.join(root, file), 'utf8');
      return [...source.matchAll(/<(?:BottomSheet)?TextInput\b[^<]*?className=("[^"]*"|\{`[^`]*`\})/g)]
        .filter(([, classes]) => GREY.test(classes))
        .map(() => file);
    });
  expect(odd).toEqual([]);
});
