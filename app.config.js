/**
 * `RIFTN_STORE=amazon` builds the Amazon Appstore version. Its only native
 * difference is the update channel, which lib/storefront.ts reads back.
 */
module.exports = ({ config }) => {
  if (process.env.RIFTN_STORE !== 'amazon') return config;
  return {
    ...config,
    updates: {
      ...config.updates,
      requestHeaders: { ...config.updates.requestHeaders, 'expo-channel-name': 'tv-amazon' },
    },
  };
};
