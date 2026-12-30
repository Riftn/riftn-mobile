import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

import { LIGHT_PAGE_FILL } from '../../theme/colors';
import { minimalPage } from '../../theme/minimal';

it('paints the page white in light mode and black in dark mode', () => {
  expect(minimalPage(true)).toBe(LIGHT_PAGE_FILL);
  expect(minimalPage(false)).toBe('#000');
});

it('gives class colours the light values in light mode', () => {
  const context = readFileSync('context/ThemeContext.tsx', 'utf8');
  expect(context).toContain('if (isMinimal) return isLight ? MINIMAL_LIGHT_ROOT_VARS : MINIMAL_ROOT_VARS;');
});

it('no screen picks plain black for Minimal without asking about light mode', () => {
  const files = execSync("git ls-files -- App.tsx components screens navigation context theme", { encoding: 'utf8' })
    .split('\n').filter((file) => /\.tsx?$/.test(file));
  const plain = /isMinimal\s*(?:&&|\?)\s*(?:\{\s*backgroundColor:\s*)?["']#0{3}(?:0{3})?["']/;
  const offenders = files.flatMap((file) => readFileSync(file, 'utf8').split('\n')
    .filter((line) => plain.test(line) && !/isLight \? \w+ : isMinimal/.test(line))
    .map((line) => `${file}: ${line.trim()}`));
  expect(offenders).toEqual([]);
});
