/**
 * Builds the Samsung TV version: `npm run build:samsung`.
 *
 * dist-samsung/samsung-tv/  the app, to be served at riftn.com/samsung-tv/
 *
 * The app that goes in Samsung's store is only samsung/app, which opens that
 * address. See samsung/README.md.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { transformSync } from 'esbuild';

/** Chromium in a 2022 Samsung TV, the oldest one supported. */
const OLDEST_TV = 'chrome85';
const BASE = '/samsung-tv';

const root = join(import.meta.dirname, '..');
const out = join(root, 'dist-samsung', 'samsung-tv');
const raw = mkdtempSync(join(tmpdir(), 'riftn-samsung-'));

execFileSync('npx', ['expo', 'export', '--platform', 'web', '--output-dir', raw], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, EXPO_TV: '1', RIFTN_STORE: 'samsung', EXPO_PUBLIC_TV_STORE: 'samsung' },
});

rmSync(out, { recursive: true, force: true });
mkdirSync(join(out, 'js'), { recursive: true });

const jsDir = join(raw, '_expo/static/js/web');
const bundles = readdirSync(jsDir).filter((name) => name.endsWith('.js'));
if (bundles.length !== 1) throw new Error(`Expected one bundle, found ${bundles.length}`);

const { code: built } = transformSync(readFileSync(join(jsDir, bundles[0]), 'utf8'), {
  target: OLDEST_TV,
  minify: true,
  legalComments: 'none',
});
// Hosts leave out folders called node_modules, and the fonts are in one.
const code = built.replaceAll('/assets/node_modules/', '/assets/packages/');
const version = createHash('sha256').update(code).digest('hex').slice(0, 12);
const bundle = `js/app-${version}.js`;
writeFileSync(join(out, bundle), code);
cpSync(join(raw, 'assets'), join(out, 'assets'), { recursive: true });
renameSync(join(out, 'assets/node_modules'), join(out, 'assets/packages'));

const page = readFileSync(join(root, 'samsung/page.html'), 'utf8');
writeFileSync(join(out, 'index.html'), page.replace('%BUNDLE%', `${BASE}/${bundle}`));
writeFileSync(join(out, 'version.json'), `${JSON.stringify({ version })}\n`);
rmSync(raw, { recursive: true, force: true });
console.log(`Samsung build ${version} is in dist-samsung/`);
