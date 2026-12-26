const PRODUCT_ID = 'io.dehub.mobile.rift.tips1000';
const NOTIFICATIONS = 'https://api.dehub.io/api/rift-tip-credits/apple-notifications';
const NAME = '1,000 RIFT Tip Credits';
const REVIEW_NOTE = 'In Wallet, open RIFT tip credits to buy the pack. To use credits, open another account or a post and choose Send tip. Credits are used only for creator tips within the iOS app. Tips are shown to creators as received support. Credits have no cash withdrawal, conversion, or peer transfer.';

export async function configureRiftTipPack({ get, appId, mode, say }) {
  const relation = (type, id) => ({ data: { type, id } });
  const call = async (path, method, body) => {
    const result = await get(path, method, body);
    if (result.error) throw new Error(`${path}: ${result.error}`);
    return result.data;
  };
  const app = await call(`/v1/apps/${appId}?fields[apps]=subscriptionStatusUrl,subscriptionStatusUrlVersion,subscriptionStatusUrlForSandbox,subscriptionStatusUrlVersionForSandbox`);
  const production = app.attributes.subscriptionStatusUrl;
  const sandbox = app.attributes.subscriptionStatusUrlForSandbox;
  say(`- Server notifications: production ${production ? 'configured' : 'unset'}, sandbox ${sandbox ? 'configured' : 'unset'}`);
  if (mode === 'notifications') {
    if ([production, sandbox].some(url => url && url !== NOTIFICATIONS)) {
      throw new Error('An existing App Store Server Notifications URL needs to be preserved');
    }
    const probe = await fetch(NOTIFICATIONS, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}', signal: AbortSignal.timeout(10_000),
    });
    if (probe.status !== 400 || !(await probe.text()).includes('Invalid Apple signed data')) {
      throw new Error('The production notification endpoint is not ready');
    }
    await call(`/v1/apps/${appId}`, 'PATCH', { data: { type: 'apps', id: appId, attributes: {
      subscriptionStatusUrl: NOTIFICATIONS, subscriptionStatusUrlVersion: 'V2',
      subscriptionStatusUrlForSandbox: NOTIFICATIONS, subscriptionStatusUrlVersionForSandbox: 'V2',
    } } });
    say('- Version 2 notifications configured for both environments');
    return;
  }

  const products = await call(`/v1/apps/${appId}/inAppPurchasesV2?limit=200`);
  let product = products.find(item => item.attributes.productId === PRODUCT_ID);
  if (mode === 'inspect') {
    say(product ? `- ${PRODUCT_ID}: ${product.attributes.state} (${product.id})` : `- ${PRODUCT_ID}: missing`);
    return;
  }
  if (!product) {
    product = await call('/v2/inAppPurchases', 'POST', { data: {
      type: 'inAppPurchases',
      attributes: { name: NAME, productId: PRODUCT_ID, inAppPurchaseType: 'CONSUMABLE', reviewNote: REVIEW_NOTE },
      relationships: { app: relation('apps', appId) },
    } });
    say(`- Created consumable ${product.id}`);
  }
  const id = product.id;
  const productRelation = relation('inAppPurchases', id);
  const versions = await call(`/v2/inAppPurchases/${id}/versions`);
  let draft = versions.find(item => item.attributes.state === 'PREPARE_FOR_SUBMISSION');
  if (!draft) {
    if (versions.length) throw new Error('The existing tip pack already has a version outside the editable draft state');
    draft = await call('/v1/inAppPurchaseVersions', 'POST', { data: {
      type: 'inAppPurchaseVersions', relationships: { inAppPurchase: productRelation },
    } });
  }
  const localizations = await call(`/v1/inAppPurchaseVersions/${draft.id}/localizations`);
  if (!localizations.some(item => item.attributes.locale === 'en-US')) {
    await call('/v2/inAppPurchaseLocalizations', 'POST', { data: {
      type: 'inAppPurchaseLocalizations',
      attributes: { locale: 'en-US', name: NAME, description: 'Use 1,000 credits to tip creators in Riftn.' },
      relationships: { version: relation('inAppPurchaseVersions', draft.id) },
    } });
    say('- English product metadata saved');
  }
  const schedule = await get(`/v2/inAppPurchases/${id}/iapPriceSchedule`);
  if (schedule.error && !schedule.error.startsWith('HTTP 404')) throw new Error(schedule.error);
  if (!schedule.data?.id) {
    const pricePoints = await call(`/v2/inAppPurchases/${id}/pricePoints?filter[territory]=USA&limit=200`);
    const pricePoint = pricePoints.find(item => item.attributes.customerPrice === '0.99');
    if (!pricePoint) throw new Error('Could not find the US $0.99 price point');
    const inlineId = '${rift-tip-usd-price}';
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
          inAppPurchasePricePoint: relation('inAppPurchasePricePoints', pricePoint.id),
        },
      }],
    });
    say('- Base price US $0.99 saved');
  }
  const availability = await get(`/v2/inAppPurchases/${id}/inAppPurchaseAvailability`);
  if (availability.error && !availability.error.startsWith('HTTP 404')) throw new Error(availability.error);
  if (!availability.data?.id) {
    const territories = await call('/v1/territories?limit=200');
    if (!territories.length) throw new Error('No App Store territories returned');
    await call('/v1/inAppPurchaseAvailabilities', 'POST', { data: {
      type: 'inAppPurchaseAvailabilities', attributes: { availableInNewTerritories: true },
      relationships: {
        inAppPurchase: productRelation,
        availableTerritories: { data: territories.map(({ id }) => ({ type: 'territories', id })) },
      },
    } });
    say(`- Availability saved for ${territories.length} territories`);
  }
  const result = await call(`/v2/inAppPurchases/${id}`);
  say(`- ${PRODUCT_ID}: ${result.attributes.state} (${id})`);
}
