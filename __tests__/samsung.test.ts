import { closeApp, holdScreen, isFireTv } from '../lib/samsung';

const page = globalThis as any;

afterEach(() => {
  delete page.window.ReactNativeWebView;
});

it('asks the Fire TV package through its web view', () => {
  const postMessage = jest.fn();
  page.window.ReactNativeWebView = { postMessage };
  expect(isFireTv()).toBe(true);
  closeApp();
  holdScreen(true);
  expect(postMessage.mock.calls.map(([data]) => JSON.parse(data))).toEqual([
    { riftnTv: 'exit' },
    { riftnTv: 'holdScreen', on: true },
  ]);
});

it('is not a Fire TV without that web view', () => {
  expect(isFireTv()).toBe(false);
});
