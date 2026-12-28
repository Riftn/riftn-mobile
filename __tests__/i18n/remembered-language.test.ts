jest.mock('expo-localization', () => ({
  getLocales: () => [{ languageTag: 'en-US' }],
}));

test('a remembered language does not wait for AsyncStorage at launch', async () => {
  jest.resetModules();
  const { MMKV } = require('react-native-mmkv');
  new MMKV({ id: 'locale-packs' }).set('preferred-language', 'en');
  const storage = require('@react-native-async-storage/async-storage').default;
  const read = jest.spyOn(storage, 'getItem').mockImplementation(() => new Promise(() => {}));

  await require('../../i18n').languageReady;
  expect(read).not.toHaveBeenCalledWith('user-preferred-language');
});
