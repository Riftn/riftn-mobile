function load(channel: string) {
  jest.resetModules();
  jest.doMock('expo-updates', () => ({ channel }));
  return require('../lib/storefront') as typeof import('../lib/storefront');
}

it('keeps tips, world channels and account ratings on the normal build', () => {
  const store = load('tv-production');
  expect(store.TIPS_ENABLED).toBe(true);
  expect(store.WORLD_CHANNELS_ENABLED).toBe(true);
  expect(store.ratingAllowed({ contentRating: 'mature' })).toBe(true);
});

it('leaves them out of the Amazon build', () => {
  const store = load('tv-amazon');
  expect(store.TIPS_ENABLED).toBe(false);
  expect(store.WORLD_CHANNELS_ENABLED).toBe(false);
  expect(store.ratingAllowed({ contentRating: 'mature' })).toBe(false);
  expect(store.ratingAllowed({ contentRating: 'safe' })).toBe(true);
  expect(store.ratingAllowed({})).toBe(true);
});

it('leaves them out of the Samsung build too', () => {
  process.env.EXPO_PUBLIC_TV_STORE = 'samsung';
  const store = load('');
  delete process.env.EXPO_PUBLIC_TV_STORE;
  expect(store.IS_SAMSUNG_BUILD).toBe(true);
  expect(store.TIPS_ENABLED).toBe(false);
  expect(store.WORLD_CHANNELS_ENABLED).toBe(false);
  expect(store.ratingAllowed({ contentRating: 'mature' })).toBe(false);
});

it('asks Amazon builds for their own update channel', () => {
  const config = require('../app.json').expo;
  const build = require('../app.config.js');
  const channel = () => build({ config }).updates.requestHeaders['expo-channel-name'];
  expect(channel()).toBe('tv-production');
  process.env.RIFTN_STORE = 'amazon';
  expect(channel()).toBe('tv-amazon');
  delete process.env.RIFTN_STORE;
});
