import { xboxBridge, onXboxCommand, tellXbox } from '../lib/xbox';
import { closeApp, holdScreen } from '../lib/samsung';
import { getDeviceName, getDeviceId } from '../lib/device';
import AsyncStorage from '@react-native-async-storage/async-storage';

jest.mock('expo-crypto', () => ({ randomUUID: jest.fn(() => 'one-device') }));

const host = 'https://riftn.com/samsung-tv/?host=xbox-v1';
const postMessage = jest.fn();
const addEventListener = jest.fn();
const removeEventListener = jest.fn();
const webview = { postMessage, addEventListener, removeEventListener };
const page = globalThis as any;
const original = page.window;

function browser(href: string) {
  const win = { location: { href }, chrome: { webview }, top: null as unknown };
  win.top = win;
  return win;
}

afterEach(() => {
  page.window = original;
  jest.clearAllMocks();
});

it('requires the exact top-level production page and a real host transport', () => {
  expect(xboxBridge(browser(host))).toBe(webview);
  expect(xboxBridge(browser('https://riftn.com/samsung-tv/'))).toBeUndefined();
  expect(xboxBridge(browser(host.replace('https:', 'http:')))).toBeUndefined();
  expect(xboxBridge(browser(host.replace('riftn.com', 'other.example')))).toBeUndefined();
  expect(xboxBridge({ ...browser(host), top: browser(host) })).toBeUndefined();
  const win = browser(host);
  Reflect.deleteProperty(win, 'chrome');
  expect(xboxBridge(win)).toBeUndefined();
});

it('identifies the console during pairing and sends only package events', () => {
  page.window = browser(host);
  expect(getDeviceName()).toBe('Riftn TV (Xbox)');
  tellXbox('ready');
  holdScreen(true);
  holdScreen(false);
  closeApp();
  expect(postMessage.mock.calls).toEqual([['ready'], ['hold'], ['release'], ['exit']]);
});

it('forwards only recognized commands and releases the same listener', () => {
  page.window = browser(host);
  const receive = jest.fn();
  const stop = onXboxCommand(receive);
  const handler = addEventListener.mock.calls[0][1];
  ['play', 'exit', 'back', { action: 'play' }, 'pause', 'hide', 'show'].forEach((data) => handler({ data }));
  expect(receive.mock.calls).toEqual([['play'], ['back'], ['pause'], ['hide'], ['show']]);
  stop();
  expect(removeEventListener).toHaveBeenCalledWith('message', handler);
});

it('shares the first device ID between pairing and concurrent requests', async () => {
  await AsyncStorage.removeItem('dehub_tv_device_id');
  const ids = await Promise.all([getDeviceId(), getDeviceId(), getDeviceId()]);
  expect(ids).toEqual(['one-device', 'one-device', 'one-device']);
  expect(AsyncStorage.getItem).toHaveBeenCalledTimes(1);
  expect(AsyncStorage.setItem).toHaveBeenCalledTimes(1);
});
