jest.mock('react-native-webview', () => {
  throw new Error('RNCWebViewModule could not be found');
});
jest.mock('expo-keep-awake', () => ({ useKeepAwake: () => undefined }));

it('a TV app installed before the web view was added still starts', () => {
  expect(() => require('../screens/GameScreen')).not.toThrow();
});
