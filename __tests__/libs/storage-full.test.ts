import * as SecureStore from 'expo-secure-store';
import { storage } from '../../libs/storage';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { resilientAsyncStorage, isStorageFullError } from '../../libs/storage-full';

const full = new Error('database or disk is full (code 13 SQLITE_FULL)');

beforeEach(async () => { await AsyncStorage.clear(); jest.restoreAllMocks(); });

it('recognises the Android full-store error', () => {
  expect(isStorageFullError(full)).toBe(true);
  expect(isStorageFullError(new Error('Invalid code'))).toBe(false);
});

it('migrates the freshest legacy copy and clears both plaintext stores', async () => {
  const key = 'sb-migrate-auth-token';
  await AsyncStorage.setItem(key, 'old');
  storage.set('asfallback:' + key, 'new');
  expect(await resilientAsyncStorage.getItem(key)).toBe('new');
  expect(await SecureStore.getItemAsync('identity.' + key)).toBe('new');
  expect(await AsyncStorage.getItem(key)).toBeNull();
  expect(storage.getString('asfallback:' + key)).toBeUndefined();
});

it('retains the legacy value when secure migration fails', async () => {
  const key = 'sb-retry-auth-token';
  await AsyncStorage.setItem(key, 'original');
  jest.spyOn(SecureStore, 'setItemAsync').mockRejectedValueOnce(full);
  await expect(resilientAsyncStorage.getItem(key)).rejects.toThrow();
  expect(await AsyncStorage.getItem(key)).toBe('original');
  expect(await resilientAsyncStorage.getItem(key)).toBe('original');
});

it('prevents a failed legacy deletion from reviving a signed-out identity', async () => {
  const key = 'sb-logout-auth-token';
  await AsyncStorage.setItem(key, 'old');
  jest.spyOn(AsyncStorage, 'removeItem').mockRejectedValueOnce(full);
  await expect(resilientAsyncStorage.removeItem(key)).rejects.toThrow();
  expect(await resilientAsyncStorage.getItem(key)).toBeNull();
});

it('serializes migration, refresh and logout in call order', async () => {
  const key = 'sb-race-auth-token';
  await AsyncStorage.setItem(key, 'old');
  await Promise.all([
    resilientAsyncStorage.getItem(key),
    resilientAsyncStorage.setItem(key, 'new'),
    resilientAsyncStorage.removeItem(key),
  ]);
  expect(await resilientAsyncStorage.getItem(key)).toBeNull();
});
