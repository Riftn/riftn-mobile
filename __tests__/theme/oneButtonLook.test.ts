import fs from 'fs';
import path from 'path';

/**
 * One button in the whole app: 10 px corners, 14 px words at weight 600. PrimaryButton
 * and KitButton draw it, and a solid white button made by hand uses the same corner.
 */
const root = path.join(__dirname, '../..');
const read = (file: string) => fs.readFileSync(path.join(root, file), 'utf8');
const files = (dir: string): string[] => fs.readdirSync(path.join(root, dir), { withFileTypes: true }).flatMap((entry) =>
  entry.isDirectory() ? files(`${dir}/${entry.name}`) : entry.name.endsWith('.tsx') ? [`${dir}/${entry.name}`] : []);

it('the two shared buttons have the same corner and letters', () => {
  const primary = read('components/ui/PrimaryButton.tsx');
  expect(primary).toMatch(/fill: \{[^}]*borderRadius: 10,/);
  expect(primary).toMatch(/label: \{\s*fontSize: 14,\s*fontWeight: "600",/);
  const kit = read('components/page/PageKit.tsx');
  expect(kit).toMatch(/button: \{ height: 42, borderRadius: 10,/);
  expect(kit).toContain('buttonLabel: { fontSize: 14, fontWeight: "600" }');
});

it('no solid button made by hand has the corner of a box', () => {
  const odd = ['components', 'screens'].flatMap(files).flatMap((file) =>
    [...read(file).matchAll(/<(?:TouchableOpacity|Pressable)\b[^<]*?className=(?:"([^"]*)"|\{`([^`$]*))/g)]
      .map((match) => match[1] ?? match[2])
      .filter((classes) => /(?<![\w:-])bg-white(?![\w/-])/.test(classes) && /\brounded-(?:xl|2xl)\b/.test(classes)
        // A small square with only an icon keeps the corner of a control.
        && !/\bw-\d+\b/.test(classes))
      .map(() => file));
  expect(odd).toEqual([]);
});
