import AsyncStorage from '@react-native-async-storage/async-storage';

const load = () => {
  let mod!: typeof import('../../libs/onboarding-choices');
  jest.isolateModules(() => { mod = require('../../libs/onboarding-choices'); });
  return mod;
};

beforeEach(() => AsyncStorage.clear());

it('asks for the look and language after sign-in until setup answered them', async () => {
  const first = load();
  await first.onboardingChoicesReady;
  expect(first.hasAnsweredSetup()).toBe(false);
  await first.markSetupAnswered();
  expect(first.hasAnsweredSetup()).toBe(true);
});
