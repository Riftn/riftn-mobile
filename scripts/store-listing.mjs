// Puts the store listing (text and pictures, every language) on the App Store
// as a draft, and on Google Play when asked to publish.
//
//   STORE_LISTING=inspect  read both listings, change nothing
//   STORE_LISTING=apple    fill LISTING_VERSION in App Store Connect
//   STORE_LISTING=play     check the Play listing; LISTING_PUBLISH=true sends it to review
//
// store-listing/listing.json holds the words. LISTING_DIR holds one folder of
// pictures per language (store-listing/draw.cjs makes them): iphone/1-8.jpg, android/1-8.jpg, tablet/1-8.jpg, feature.jpg.
// Store keys come from the Expo project, stay in this process and are never
// printed.
import { createHash, createSign } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';

const APP_ID = '6770382811';
const PROJECT = '@dehubapp/dehubmobile';
const BUNDLE = 'io.dehub.mobile';
const IPHONE = 'APP_IPHONE_67';
const IPAD = 'APP_IPAD_PRO_3GEN_129';
const EDITABLE = ['PREPARE_FOR_SUBMISSION', 'DEVELOPER_REJECTED', 'REJECTED', 'METADATA_REJECTED', 'INVALID_BINARY'];

const mode = process.env.STORE_LISTING;
const dir = process.env.LISTING_DIR ?? '';
const only = (process.env.LISTING_ONLY ?? '').split(/[\s,]+/).filter(Boolean);
const wanted = l => !only.length || only.includes(l);
const listing = JSON.parse(readFileSync(new URL('../store-listing/listing.json', import.meta.url), 'utf8'));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const b64 = v => Buffer.from(JSON.stringify(v)).toString('base64url');
const pictures = (lang, kind) => {
  const from = join(dir, lang, kind);
  return existsSync(from) ? readdirSync(from).filter(f => f.endsWith('.jpg')).sort((a, b) => parseInt(a) - parseInt(b)).map(f => join(from, f)) : [];
};

if (!process.env.EXPO_TOKEN) throw new Error('EXPO_TOKEN is missing');

async function expo(query, variables) {
  const res = await fetch('https://api.expo.dev/graphql', {
    method: 'POST',
    headers: { authorization: `Bearer ${process.env.EXPO_TOKEN}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query, variables }),
    signal: AbortSignal.timeout(30_000),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json.errors || !json.data) throw new Error(`Expo lookup failed (HTTP ${res.status}): ${(json.errors ?? []).map(e => e.message).join('; ')}`);
  return json.data;
}

async function pool(jobs, size) {
  const queue = [...jobs];
  const errors = [];
  await Promise.all(Array.from({ length: size }, async () => {
    while (queue.length) {
      const job = queue.shift();
      try { await job(); } catch (e) { errors.push(e.message); console.log(`! ${e.message}`); }
    }
  }));
  if (errors.length) throw new Error(`${errors.length} step(s) failed: ${errors[0]}`);
}

// ---------------------------------------------------------------- App Store
async function appleKey() {
  const meta = await expo(`query($p: String!) { app { byFullName(fullName: $p) { iosAppCredentials {
    appleAppIdentifier { bundleIdentifier } appStoreConnectApiKeyForSubmissions { id } } } } }`, { p: PROJECT });
  const id = (meta.app?.byFullName?.iosAppCredentials ?? [])
    .filter(r => r.appleAppIdentifier?.bundleIdentifier === BUNDLE)
    .map(r => r.appStoreConnectApiKeyForSubmissions?.id).find(Boolean);
  const data = await expo(`query($id: ID!) { appStoreConnectApiKey { byId(id: $id) { issuerIdentifier keyIdentifier keyP8 } } }`, { id });
  return data.appStoreConnectApiKey.byId;
}

async function appleClient() {
  const key = await appleKey();
  let jwt = '';
  let until = 0;
  const auth = () => {
    if (Date.now() < until) return jwt;
    const now = Math.floor(Date.now() / 1000);
    const body = `${b64({ alg: 'ES256', kid: key.keyIdentifier, typ: 'JWT' })}.${b64({ iss: key.issuerIdentifier, iat: now, exp: now + 900, aud: 'appstoreconnect-v1' })}`;
    jwt = `${body}.${createSign('SHA256').update(body).sign({ key: key.keyP8, dsaEncoding: 'ieee-p1363' }).toString('base64url')}`;
    until = Date.now() + 600_000;
    return jwt;
  };
  return async (path, method = 'GET', data) => {
    for (let tries = 0; ; tries++) {
      let res;
      try {
        res = await fetch(`https://api.appstoreconnect.apple.com${path}`, {
          method,
          headers: { authorization: `Bearer ${auth()}`, 'content-type': 'application/json' },
          body: data ? JSON.stringify({ data }) : undefined,
          signal: AbortSignal.timeout(60_000),
        });
      } catch (e) {
        if (method === 'GET' && tries < 4) { await sleep(3000); continue; }
        throw new Error(`${method} ${path}: ${e.message}`);
      }
      if ((res.status === 429 || (res.status >= 500 && method !== 'POST')) && tries < 8) { await sleep(res.status === 429 ? 60_000 : 4000); continue; }
      const text = await res.text();
      const json = text ? JSON.parse(text) : {};
      if (!res.ok) throw new Error(`${method} ${path}: HTTP ${res.status} ${(json.errors ?? []).map(e => `${e.code} ${e.detail ?? e.title} ${e.source?.pointer ?? ''}`).join('; ')}`);
      return json;
    }
  };
}

async function apple(write) {
  const api = await appleClient();
  const app = (await api(`/v1/apps/${APP_ID}`)).data;
  const versions = (await api(`/v1/apps/${APP_ID}/appStoreVersions?filter[platform]=IOS&limit=4`)).data;
  console.log(`App Store: main language ${app.attributes.primaryLocale}; ${versions.map(v => `${v.attributes.versionString} ${v.attributes.appStoreState}`).join(', ')}`);
  let version = versions.find(v => EDITABLE.includes(v.attributes.appStoreState));
  if (!write) {
    const infos = await api(`/v1/apps/${APP_ID}/appInfos?include=appInfoLocalizations`);
    for (const i of infos.included ?? []) console.log(`  info ${i.attributes.locale}: ${JSON.stringify({ name: i.attributes.name, subtitle: i.attributes.subtitle, privacy: i.attributes.privacyPolicyUrl })}`);
    const locs = (await api(`/v1/appStoreVersions/${(version ?? versions[0]).id}/appStoreVersionLocalizations?limit=60`)).data;
    for (const l of locs) {
      const sets = await api(`/v1/appStoreVersionLocalizations/${l.id}/appScreenshotSets?include=appScreenshots&limit=50`);
      const count = sets.data.map(s => {
        const shots = (sets.included ?? []).filter(i => s.relationships.appScreenshots.data.some(d => d.id === i.id));
        return `${s.attributes.screenshotDisplayType} ${shots.length} (${shots.filter(x => x.attributes.assetDeliveryState?.state === 'COMPLETE').length} ready)`;
      }).join(', ');
      console.log(`  ${l.attributes.locale}: text ${l.attributes.description?.length ?? 0}, keywords ${l.attributes.keywords?.length ?? 0}, support ${l.attributes.supportUrl}, site ${l.attributes.marketingUrl}; ${count || 'no pictures'}`);
    }
    return;
  }

  const wantedVersion = process.env.LISTING_VERSION;
  if (version && version.attributes.versionString !== wantedVersion) throw new Error(`${version.attributes.versionString} is already being prepared, not ${wantedVersion}`);
  if (!version) {
    if (!wantedVersion) throw new Error('LISTING_VERSION is missing');
    version = (await api('/v1/appStoreVersions', 'POST', {
      type: 'appStoreVersions',
      attributes: { platform: 'IOS', versionString: wantedVersion, releaseType: 'AFTER_APPROVAL' },
      relationships: { app: { data: { type: 'apps', id: APP_ID } } },
    })).data;
    console.log(`- version ${wantedVersion} made`);
  }
  const main = app.attributes.primaryLocale;
  const languages = Object.keys(listing.apple).filter(wanted);

  // Name and subtitle sit on the app info that belongs to the next version.
  const infos = (await api(`/v1/apps/${APP_ID}/appInfos`)).data;
  const info = infos.find(i => EDITABLE.includes(i.attributes.appStoreState) || i.attributes.state === 'PREPARE_FOR_SUBMISSION');
  if (!info) throw new Error('no editable app info');
  const infoLocs = (await api(`/v1/appInfos/${info.id}/appInfoLocalizations?limit=60`)).data;
  const mainInfo = infoLocs.find(l => l.attributes.locale === main).attributes;
  const verLocs = (await api(`/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations?limit=60`)).data;
  const mainVer = verLocs.find(l => l.attributes.locale === main).attributes;

  const ready = new Map();
  await pool(languages.map(locale => async () => {
    const t = listing.apple[locale];
    // Adding a language to one side can add it to the other, so look again.
    const find = async (path, had) => had.find(l => l.attributes.locale === locale)
      ?? (await api(`${path}?limit=60`)).data.find(l => l.attributes.locale === locale);
    const names = { name: mainInfo.name, subtitle: t.subtitle, ...(mainInfo.privacyPolicyUrl ? { privacyPolicyUrl: mainInfo.privacyPolicyUrl } : {}) };
    const words = { description: t.description, keywords: t.keywords, promotionalText: t.promo, supportUrl: mainVer.supportUrl, marketingUrl: t.site ?? mainVer.marketingUrl };
    const i = await find(`/v1/appInfos/${info.id}/appInfoLocalizations`, infoLocs);
    if (i) await api(`/v1/appInfoLocalizations/${i.id}`, 'PATCH', { type: 'appInfoLocalizations', id: i.id, attributes: names });
    else await api('/v1/appInfoLocalizations', 'POST', { type: 'appInfoLocalizations', attributes: { locale, ...names }, relationships: { appInfo: { data: { type: 'appInfos', id: info.id } } } });
    let v = await find(`/v1/appStoreVersions/${version.id}/appStoreVersionLocalizations`, verLocs);
    if (v) await api(`/v1/appStoreVersionLocalizations/${v.id}`, 'PATCH', { type: 'appStoreVersionLocalizations', id: v.id, attributes: words });
    else v = (await api('/v1/appStoreVersionLocalizations', 'POST', { type: 'appStoreVersionLocalizations', attributes: { locale, ...words }, relationships: { appStoreVersion: { data: { type: 'appStoreVersions', id: version.id } } } })).data;
    ready.set(locale, v.id);
    console.log(`- ${locale}: text in`);
  }), 1);
  if (process.env.LISTING_TEXT_ONLY === 'true') return;

  // A language without its own pictures shows the main language's, so the
  // English variants share one set.
  const withPictures = languages.filter(l => listing.apple[l].lang !== 'en' || l === main);
  // Smaller and older screens scale these two sets down, so a leftover set for
  // one of them would keep showing old pictures.
  for (const locale of withPictures) {
    const sets = (await api(`/v1/appStoreVersionLocalizations/${ready.get(locale)}/appScreenshotSets?limit=50`)).data;
    for (const s of sets.filter(x => ![IPHONE, IPAD].includes(x.attributes.screenshotDisplayType))) {
      await api(`/v1/appScreenshotSets/${s.id}`, 'DELETE').catch(e => console.log(`  kept ${locale} ${s.attributes.screenshotDisplayType}: ${e.message}`));
    }
  }
  await pool(withPictures.flatMap(locale => [[IPHONE, 'iphone'], [IPAD, 'tablet']].map(([type, kind]) => async () => {
    const files = pictures(listing.apple[locale].lang, kind);
    if (!files.length) throw new Error(`${locale}: no ${kind} pictures`);
    const loc = ready.get(locale);
    const sets = await api(`/v1/appStoreVersionLocalizations/${loc}/appScreenshotSets?filter[screenshotDisplayType]=${type}&include=appScreenshots`);
    let set = sets.data[0];
    const sums = files.map(f => createHash('md5').update(readFileSync(f)).digest('hex'));
    const old = set ? set.relationships.appScreenshots.data.map(d => (sets.included ?? []).find(i => i.id === d.id)) : [];
    if (old.length === files.length && old.every((s, i) => s?.attributes.sourceFileChecksum === sums[i] && s.attributes.assetDeliveryState?.state === 'COMPLETE')) return;
    set ??= (await api('/v1/appScreenshotSets', 'POST', {
      type: 'appScreenshotSets', attributes: { screenshotDisplayType: type },
      relationships: { appStoreVersionLocalization: { data: { type: 'appStoreVersionLocalizations', id: loc } } },
    })).data;
    for (const s of old) if (s) await api(`/v1/appScreenshots/${s.id}`, 'DELETE');
    const ids = [];
    for (const [n, f] of files.entries()) {
      const bytes = readFileSync(f);
      const made = (await api('/v1/appScreenshots', 'POST', {
        type: 'appScreenshots', attributes: { fileName: `${kind}-${basename(f)}`, fileSize: bytes.length },
        relationships: { appScreenshotSet: { data: { type: 'appScreenshotSets', id: set.id } } },
      })).data;
      for (const op of made.attributes.uploadOperations ?? []) {
        for (let tries = 0; ; tries++) {
          const put = await fetch(op.url, {
            method: op.method, headers: Object.fromEntries((op.requestHeaders ?? []).map(h => [h.name, h.value])),
            body: bytes.subarray(op.offset, op.offset + op.length), signal: AbortSignal.timeout(120_000),
          }).catch(e => ({ ok: false, status: e.message }));
          if (put.ok) break;
          if (tries > 3) throw new Error(`${locale} ${kind} ${basename(f)}: upload ${put.status}`);
          await sleep(3000);
        }
      }
      await api(`/v1/appScreenshots/${made.id}`, 'PATCH', { type: 'appScreenshots', id: made.id, attributes: { uploaded: true, sourceFileChecksum: sums[n] } });
      ids.push(made.id);
    }
    await api(`/v1/appScreenshotSets/${set.id}/relationships/appScreenshots`, 'PATCH', ids.map(id => ({ type: 'appScreenshots', id })));
    console.log(`- ${locale}: ${ids.length} ${kind} pictures in`);
  })), 5);
}

// -------------------------------------------------------------- Google Play
async function playClient() {
  const meta = await expo(`query($p: String!) { app { byFullName(fullName: $p) { androidAppCredentials {
    applicationIdentifier googleServiceAccountKeyForSubmissions { id } } } } }`, { p: PROJECT });
  const id = (meta.app?.byFullName?.androidAppCredentials ?? [])
    .filter(r => r.applicationIdentifier === BUNDLE).map(r => r.googleServiceAccountKeyForSubmissions?.id).find(Boolean);
  if (!id) throw new Error('no Google Play key on the Expo project');
  const data = await expo(`query($id: ID!) { googleServiceAccountKey { byId(id: $id) { id keyJson } } }`, { id });
  const key = JSON.parse(data.googleServiceAccountKey.byId.keyJson);
  let access = '';
  let until = 0;
  const auth = async () => {
    if (Date.now() < until) return access;
    const now = Math.floor(Date.now() / 1000);
    const body = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ iss: key.client_email, scope: 'https://www.googleapis.com/auth/androidpublisher', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 })}`;
    const assertion = `${body}.${createSign('RSA-SHA256').update(body).sign(key.private_key).toString('base64url')}`;
    const res = await fetch('https://oauth2.googleapis.com/token', { method: 'POST', body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }) });
    const json = await res.json();
    if (!json.access_token) throw new Error(`Google sign-in failed (HTTP ${res.status})`);
    access = json.access_token;
    until = Date.now() + 2_700_000;
    return access;
  };
  return async (path, method = 'GET', body, type = 'application/json') => {
    const upload = Buffer.isBuffer(body);
    for (let tries = 0; ; tries++) {
      let res;
      try {
        res = await fetch(`https://androidpublisher.googleapis.com/${upload ? 'upload/' : ''}androidpublisher/v3/applications/${BUNDLE}${path}`, {
          method, headers: { authorization: `Bearer ${await auth()}`, ...(body ? { 'content-type': type } : {}) },
          body: body ? (upload ? body : JSON.stringify(body)) : undefined, signal: AbortSignal.timeout(120_000),
        });
      } catch (e) {
        if (tries < 4) { await sleep(3000); continue; }
        throw e;
      }
      if ((res.status === 429 || res.status >= 500) && tries < 6) { await sleep(5000 * (tries + 1)); continue; }
      const text = await res.text();
      const json = text ? JSON.parse(text) : {};
      if (!res.ok) throw new Error(`${method} ${path.replace(/edits\/[^/:?]+/, 'edits/…')}: HTTP ${res.status} ${json.error?.message ?? ''}`);
      return json;
    }
  };
}

const PLAY_PICTURES = [['phoneScreenshots', 'android'], ['sevenInchScreenshots', 'tablet'], ['tenInchScreenshots', 'tablet']];

async function play(write) {
  const api = await playClient();
  const { id } = await api('/edits', 'POST', {});
  const edit = `/edits/${id}`;
  const details = await api(`${edit}/details`);
  const now = (await api(`${edit}/listings`)).listings ?? [];
  console.log(`Google Play: main language ${details.defaultLanguage}; ${now.length} language(s): ${now.map(l => l.language).join(', ')}`);
  if (!write) {
    for (const l of now) {
      const n = await Promise.all(['featureGraphic', 'icon', ...PLAY_PICTURES.map(p => p[0])].map(async t => `${t} ${((await api(`${edit}/listings/${l.language}/${t}`)).images ?? []).length}`));
      console.log(`  ${l.language}: ${JSON.stringify({ title: l.title, short: l.shortDescription, text: l.fullDescription?.length, video: l.video })}; ${n.join(', ')}`);
    }
    await api(edit, 'DELETE');
    return;
  }

  await api(edit, 'DELETE');
  const main = now.find(l => l.language === details.defaultLanguage);
  const sets = lang => [...PLAY_PICTURES.map(([type, kind]) => [type, pictures(lang, kind)]), ['featureGraphic', [join(dir, lang, 'feature.jpg')]]];
  const sha = file => createHash('sha256').update(readFileSync(file)).digest('hex');
  const same = (images, files) => images.length === files.length && files.every((f, i) => images[i].sha256 === sha(f));
  const languages = Object.keys(listing.play).filter(wanted);
  for (const language of languages) {
    for (const [type, files] of sets(listing.play[language].lang)) if (!files.length) throw new Error(`${language}: no ${type}`);
  }
  // Google drops an open edit as soon as the same account opens another one, a
  // release build included, so start over when that happens.
  for (let tries = 0; ; tries++) {
    try { await fill(); break; } catch (e) {
      if (tries > 2 || !/Edit has been deleted|edit.*(expired|conflict)/i.test(e.message)) throw e;
      console.log('  another edit took over, starting again');
      await sleep(60_000);
    }
  }

  async function fill() {
    const e = `/edits/${(await api('/edits', 'POST', {})).id}`;
    for (const language of languages) {
      const t = listing.play[language];
      await api(`${e}/listings/${language}`, 'PUT', { language, title: main.title, shortDescription: t.short, fullDescription: t.full, ...(main.video ? { video: main.video } : {}) });
    }
    // One picture at a time per set keeps the order.
    await pool(languages.flatMap(language => sets(listing.play[language].lang).map(([type, files]) => async () => {
      const path = `${e}/listings/${language}/${type}`;
      const read = async () => (await api(path)).images ?? [];
      if (same(await read(), files)) return;
      await api(path, 'DELETE');
      for (const f of files) await api(`${path}?uploadType=media`, 'POST', readFileSync(f), 'image/jpeg');
    })), 4);
    for (const language of languages) {
      for (const [type, files] of sets(listing.play[language].lang)) {
        const count = ((await api(`${e}/listings/${language}/${type}`)).images ?? []).length;
        if (count !== files.length) throw new Error(`${language} ${type}: ${count} of ${files.length} pictures`);
      }
    }
    await api(`${e}:validate`, 'POST');
    // Google sends saved changes to review by itself for this app, so nothing
    // is saved unless the run was asked to publish.
    if (process.env.LISTING_PUBLISH !== 'true') {
      await api(e, 'DELETE');
      console.log(`- ${languages.length} languages pass Google's checks, nothing saved`);
      return;
    }
    await api(`${e}:commit`, 'POST');
    console.log(`- ${languages.length} languages sent to Google for review`);
  }
}

if (mode === 'inspect') {
  for (const [name, read] of [['App Store', apple], ['Google Play', play]]) {
    try { await read(false); } catch (e) { console.log(`${name}: ${e.message}`); process.exitCode = 1; }
  }
} else if (mode === 'apple') await apple(true);
else if (mode === 'play') await play(true);
else throw new Error('STORE_LISTING must be inspect, apple or play');
