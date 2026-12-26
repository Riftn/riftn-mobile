/**
 * `RIFTN_STORE=amazon` builds the Amazon Appstore version. Its only native
 * difference is the update channel, which lib/storefront.ts reads back.
 *
 * `RIFTN_STORE=samsung` is the web build for Samsung TVs, made by
 * scripts/build-samsung.mjs and served from riftn.com/samsung-tv.
 */
module.exports = ({ config }) => {
  if (process.env.RIFTN_STORE === 'samsung') {
    return { ...config, experiments: { ...config.experiments, baseUrl: '/samsung-tv' } };
  }
  if (process.env.RIFTN_STORE !== 'amazon') return config;
  return {
    ...config,
    updates: {
      ...config.updates,
      requestHeaders: { ...config.updates.requestHeaders, 'expo-channel-name': 'tv-amazon' },
    },
  };
};
