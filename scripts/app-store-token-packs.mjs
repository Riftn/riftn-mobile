// Token packs sold in the app (consumables). Tokens are app credits kept in
// our own database: they are not crypto and can't be cashed out.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { basename } from 'node:path';

const PACKS = [
  { id: 'io.dehub.mobile.tokens.1000', tokens: '1,000', price: '0.99' },
  { id: 'io.dehub.mobile.tokens.5000', tokens: '5,000', price: '4.99' },
  { id: 'io.dehub.mobile.tokens.10000', tokens: '10,000', price: '9.99' },
  { id: 'io.dehub.mobile.tokens.25000', tokens: '25,000', price: '24.99' },
  { id: 'io.dehub.mobile.tokens.50000', tokens: '50,000', price: '49.99' },
  { id: 'io.dehub.mobile.tokens.100000', tokens: '100,000', price: '99.99' },
];
const NOTIFICATIONS = 'https://api.dehub.io/api/rift-tip-credits/apple-notifications';
const REVIEW_NOTE = 'Open the side menu, tap Wallet, then Buy to see the Token packs. Tokens are app credits kept in our own database. They are not crypto, cannot be withdrawn as money and are used inside the app for tips, unlocking posts, boosts and badges.';
const SCREENSHOT = new URL('./assets/token-packs-review.png', import.meta.url).pathname;

export async function configureTokenPacks({ get, appId, mode, say }) {
  const relation = (type, id) => ({ data: { type, id } });
  const call = async (path, method, body) => {
    const result = await get(path, method, body);
    if (result.error) throw new Error(`${path}: ${result.error}`);
    return result.data;
  };
  say('## Token packs');
  const app = await call(`/v1/apps/${appId}?fields[apps]=subscriptionStatusUrl,subscriptionStatusUrlForSandbox`);
  say(`- Server notifications: production ${app.attributes.subscriptionStatusUrl === NOTIFICATIONS ? 'ours' : app.attributes.subscriptionStatusUrl ? 'other URL' : 'unset'}, sandbox ${app.attributes.subscriptionStatusUrlForSandbox === NOTIFICATIONS ? 'ours' : app.attributes.subscriptionStatusUrlForSandbox ? 'other URL' : 'unset'}`);
  if (mode === 'notifications') {
    await call(`/v1/apps/${appId}`, 'PATCH', { data: { type: 'apps', id: appId, attributes: {
      subscriptionStatusUrl: NOTIFICATIONS, subscriptionStatusUrlVersion: 'V2',
      subscriptionStatusUrlForSandbox: NOTIFICATIONS, subscriptionStatusUrlVersionForSandbox: 'V2',
    } } });
    say('- Version 2 notifications set for both environments');
    return;
  }

  const products = await call(`/v1/apps/${appId}/inAppPurchasesV2?limit=200`);
  let territories;
  for (const pack of PACKS) {
    const name = `${pack.tokens} Tokens`;
    let product = products.find(item => item.attributes.productId === pack.id);
    if (mode === 'inspect') {
      say(product ? `- ${pack.id}: ${product.attributes.state}` : `- ${pack.id}: missing`);
      continue;
    }
    if (!product) {
      product = await call('/v2/inAppPurchases', 'POST', { data: {
        type: 'inAppPurchases',
        attributes: { name, productId: pack.id, inAppPurchaseType: 'CONSUMABLE', reviewNote: REVIEW_NOTE },
        relationships: { app: relation('apps', appId) },
      } });
      say(`- ${pack.id}: created`);
    }
    const id = product.id;
    const productRelation = relation('inAppPurchases', id);

    const versions = await get(`/v2/inAppPurchases/${id}/versions`);
    let localizationsPath = `/v2/inAppPurchases/${id}/inAppPurchaseLocalizations`;
    let localizationRelation = { inAppPurchaseV2: productRelation };
    if (!versions.error) {
      let draft = versions.data.find(item => item.attributes.state === 'PREPARE_FOR_SUBMISSION');
      if (!draft && !versions.data.length) {
        draft = await call('/v1/inAppPurchaseVersions', 'POST', { data: {
          type: 'inAppPurchaseVersions', relationships: { inAppPurchase: productRelation },
        } });
      }
      if (draft) {
        localizationsPath = `/v1/inAppPurchaseVersions/${draft.id}/localizations`;
        localizationRelation = { version: relation('inAppPurchaseVersions', draft.id) };
      }
    }
    const localizations = await get(localizationsPath);
    if (!localizations.error && !localizations.data.some(item => item.attributes.locale === 'en-US')) {
      await call('/v2/inAppPurchaseLocalizations', 'POST', { data: {
        type: 'inAppPurchaseLocalizations',
        attributes: { locale: 'en-US', name, description: `${pack.tokens} app tokens to tip, unlock and boost.` },
        relationships: localizationRelation,
      } });
      say(`- ${pack.id}: English name saved`);
    }

    const schedule = await get(`/v2/inAppPurchases/${id}/iapPriceSchedule`);
    if (schedule.error && !schedule.error.startsWith('HTTP 404')) throw new Error(schedule.error);
    if (!schedule.data?.id) {
      const points = await call(`/v2/inAppPurchases/${id}/pricePoints?filter[territory]=USA&limit=800`);
      const point = points.find(item => item.attributes.customerPrice === pack.price);
      if (!point) throw new Error(`No US $${pack.price} price point`);
      const inlineId = '${token-pack-usd-price}';
      await call('/v1/inAppPurchasePriceSchedules', 'POST', {
        data: {
          type: 'inAppPurchasePriceSchedules',
          relationships: {
            inAppPurchase: productRelation, baseTerritory: relation('territories', 'USA'),
            manualPrices: { data: [{ type: 'inAppPurchasePrices', id: inlineId }] },
          },
        },
        included: [{
          type: 'inAppPurchasePrices', id: inlineId, attributes: { startDate: null },
          relationships: {
            inAppPurchaseV2: productRelation,
            inAppPurchasePricePoint: relation('inAppPurchasePricePoints', point.id),
          },
        }],
      });
      say(`- ${pack.id}: US $${pack.price}`);
    }

    const availability = await get(`/v2/inAppPurchases/${id}/inAppPurchaseAvailability`);
    if (availability.error && !availability.error.startsWith('HTTP 404')) throw new Error(availability.error);
    if (!availability.data?.id) {
      territories ??= await call('/v1/territories?limit=200');
      // China mainland stays off, like the app itself.
      const open = territories.filter(t => t.id !== 'CHN');
      await call('/v1/inAppPurchaseAvailabilities', 'POST', { data: {
        type: 'inAppPurchaseAvailabilities', attributes: { availableInNewTerritories: true },
        relationships: {
          inAppPurchase: productRelation,
          availableTerritories: { data: open.map(({ id: t }) => ({ type: 'territories', id: t })) },
        },
      } });
      say(`- ${pack.id}: available in ${open.length} territories`);
    }

    const shot = await get(`/v2/inAppPurchases/${id}/appStoreReviewScreenshot`);
    if (!shot.data?.id && existsSync(SCREENSHOT)) {
      const bytes = readFileSync(SCREENSHOT);
      const made = await call('/v1/inAppPurchaseAppStoreReviewScreenshots', 'POST', { data: {
        type: 'inAppPurchaseAppStoreReviewScreenshots',
        attributes: { fileName: basename(SCREENSHOT), fileSize: statSync(SCREENSHOT).size },
        relationships: { inAppPurchaseV2: productRelation },
      } });
      for (const op of made.attributes.uploadOperations ?? []) {
        const headers = Object.fromEntries((op.requestHeaders ?? []).map(h => [h.name, h.value]));
        const put = await fetch(op.url, { method: op.method, headers, body: bytes.subarray(op.offset, op.offset + op.length) });
        if (!put.ok) throw new Error(`review screenshot upload HTTP ${put.status}`);
      }
      await call(`/v1/inAppPurchaseAppStoreReviewScreenshots/${made.id}`, 'PATCH', { data: {
        type: 'inAppPurchaseAppStoreReviewScreenshots', id: made.id,
        attributes: { uploaded: true, sourceFileChecksum: createHash('md5').update(bytes).digest('hex') },
      } });
      say(`- ${pack.id}: review screenshot uploaded`);
    }

    const result = await call(`/v2/inAppPurchases/${id}`);
    say(`- ${pack.id}: ${result.attributes.state}`);
  }
}

// The first in-app purchases must reach App Review together with an app
// version, so every pack goes into that version's review submission as its own
// item. Packs already in the submission are left alone, which makes a second
// run safe. Returns the reason when a pack can't go in.
export async function addTokenPacksToSubmission({ get, appId, submissionId, items, say }) {
  const products = await get(`/v1/apps/${appId}/inAppPurchasesV2?limit=200`);
  if (products.error) return { error: `Token packs: ${products.error}` };
  const added = new Set(items.map(i => i.relationships?.inAppPurchaseVersion?.data?.id).filter(Boolean));
  const drafts = [];
  for (const pack of PACKS) {
    const product = products.data.find(p => p.attributes.productId === pack.id);
    if (!product) return { error: `${pack.id} is missing` };
    if (product.attributes.state === 'APPROVED') {
      say(`- ${pack.id}: already approved`);
      continue;
    }
    const versions = await get(`/v2/inAppPurchases/${product.id}/versions`);
    if (versions.error) return { error: `${pack.id}: ${versions.error}` };
    if (versions.data.some(v => added.has(v.id))) {
      say(`- ${pack.id}: already in this submission`);
      continue;
    }
    const draft = versions.data.find(v => v.attributes.state === 'PREPARE_FOR_SUBMISSION');
    if (product.attributes.state !== 'READY_TO_SUBMIT' || !draft) {
      return { error: `${pack.id} is ${product.attributes.state}, no draft to send` };
    }
    drafts.push({ pack, draft });
  }
  for (const { pack, draft } of drafts) {
    const item = await get('/v1/reviewSubmissionItems', 'POST', { data: {
      type: 'reviewSubmissionItems',
      relationships: {
        reviewSubmission: { data: { type: 'reviewSubmissions', id: submissionId } },
        inAppPurchaseVersion: { data: { type: 'inAppPurchaseVersions', id: draft.id } },
      },
    } });
    if (item.error) return { error: `${pack.id}: ${item.error}` };
    say(`- ${pack.id}: added to the submission`);
  }
  return {};
}
