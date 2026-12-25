// Which language packs an app update asks riftn.com for, and the strings that
// changed since those packs were made.
//
// Packs are hosted by the website, which only publishes them when its own
// deploy can read this repository. Until then an update that changed any copy
// asked for a pack that was not there: nothing loaded for a new phone, and new
// words stayed in English for everyone else. So each update names packs that
// are live now and carries the difference itself.
import fs from 'node:fs';

const origin = process.env.LOCALE_PACK_ORIGIN || 'https://riftn.com';
const target = 'i18n/pack-updates.json';
const VERSION = /^[a-f0-9]{16}$/;
const isGroup = value => !!value && typeof value === 'object' && !Array.isArray(value);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/** Strings in `next` that `live` lacks or has differently. A missing string that is still English is left out. */
export function changedStrings(live, next, english) {
  const out = {};
  for (const [key, value] of Object.entries(next)) {
    if (isGroup(value)) {
      const inner = changedStrings(isGroup(live?.[key]) ? live[key] : undefined, value, isGroup(english?.[key]) ? english[key] : undefined);
      if (Object.keys(inner).length) out[key] = inner;
    } else if (!same(live?.[key], value) && !(live?.[key] === undefined && same(value, english?.[key]))) {
      out[key] = value;
    }
  }
  return out;
}

async function getJson(url) {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (!response.ok) throw new Error(`HTTP ${response.status} for ${url}`);
      return await response.json();
    } catch (error) { if (attempt === 2) throw error; }
  }
}

async function build() {
  const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
  const manifest = read('i18n/locale-manifest.json');
  const english = read('i18n/locales/en.json');
  const groups = [...new Set(Object.values(manifest.groups))];
  const { versions = [] } = await getJson(`${origin}/locale-packs/mobile/current.json`);
  const live = versions.filter(version => VERSION.test(version));
  if (!live.length) throw new Error('no live packs');
  // Packs made from exactly this copy need nothing on top.
  if (live.includes(manifest.version)) return { base: manifest.version, languages: {} };
  const base = live[0];
  const languages = {};
  const queue = manifest.languages.filter(lang => lang !== 'en');
  await Promise.all(Array.from({ length: 8 }, async () => {
    for (let lang = queue.shift(); lang; lang = queue.shift()) {
      const next = read(`i18n/locales/${lang}.json`);
      const changed = {};
      for (const group of groups) {
        const pack = await getJson(`${origin}/locale-packs/mobile/${base}/${lang}/${group}.json`);
        const own = Object.fromEntries(Object.entries(next).filter(([key]) => manifest.groups[key] === group));
        Object.assign(changed, changedStrings(pack, own, english));
      }
      // Kept as text so the app only reads the one language it shows.
      if (Object.keys(changed).length) languages[lang] = JSON.stringify(changed);
    }
  }));
  return { base, languages: Object.fromEntries(Object.entries(languages).sort(([a], [b]) => (a < b ? -1 : 1))) };
}

if (process.argv[1]?.endsWith('build-pack-updates.mjs') && (process.env.CI || process.env.EAS_BUILD || process.argv.includes('--force'))) {
  try {
    const updates = await build();
    fs.writeFileSync(target, JSON.stringify(updates) + '\n');
    console.log(`language packs: ${updates.base}, ${Object.keys(updates.languages).length} languages with newer strings`);
  } catch (error) {
    // The committed file still names live packs, so the build goes on.
    console.warn(`language packs: keeping ${target} (${error.message})`);
  }
}
