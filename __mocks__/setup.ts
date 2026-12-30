// Global test setup — mock native modules not available in Jest

jest.mock('react-native', () => ({
  Platform: { OS: 'ios', select: (obj: any) => obj.ios ?? obj.default },
  Share: { share: jest.fn().mockResolvedValue({ action: 'sharedAction' }) },
  ToastAndroid: { show: jest.fn() },
  UIManager: { setLayoutAnimationEnabledExperimental: jest.fn() },
  Dimensions: {
    get: jest.fn().mockReturnValue({ width: 390, height: 844 }),
    addEventListener: jest.fn().mockReturnValue({ remove: jest.fn() }),
  },
  StyleSheet: { create: (s: any) => s, flatten: (s: any) => s },
  NativeModules: {},
  NativeEventEmitter: jest.fn().mockImplementation(() => ({
    addListener: jest.fn(),
    removeListeners: jest.fn(),
  })),
  AppState: { currentState: 'active', addEventListener: jest.fn(() => ({ remove: jest.fn() })) },
  Alert: { alert: jest.fn() },
  Linking: { openURL: jest.fn(), addEventListener: jest.fn(() => ({ remove: jest.fn() })), getInitialURL: jest.fn().mockResolvedValue(null) },
  PixelRatio: { get: jest.fn().mockReturnValue(2), roundToNearestPixel: (v: number) => v },
  Appearance: { getColorScheme: jest.fn().mockReturnValue('dark') },
  Image: { getSize: jest.fn(), prefetch: jest.fn() },
}));

// The suite runs as iOS (Platform.OS above), where AI features wait for the
// user's permission to use third-party AI (libs/ai-consent). Tests that are not
// about that permission run as a user who has given it;
// __tests__/libs/ai-consent.test.ts unmocks it to test the real thing.
jest.mock('../libs/ai-consent', () => {
  const actual = jest.requireActual('../libs/ai-consent');
  return {
    ...actual,
    hasAiConsent: jest.fn(() => true),
    ensureAiConsent: jest.fn(() => Promise.resolve(true)),
    requireAiConsent: jest.fn(() => Promise.resolve()),
  };
});

// Its fade is a native mask. A row in a test is just its scroller.
jest.mock('../components/ui/FadeEdgeRow', () => ({ FadeEdgeRow: 'ScrollView', CHIP_FADE: 28 }));

jest.mock('expo-secure-store', () => {
  const store: Record<string, string> = {};
  return {
    getItem: jest.fn((key: string) => store[key] ?? null),
    getItemAsync: jest.fn((key: string) => Promise.resolve(store[key] ?? null)),
    setItemAsync: jest.fn((key: string, value: string) => {
      store[key] = value;
      return Promise.resolve();
    }),
    deleteItemAsync: jest.fn((key: string) => {
      delete store[key];
      return Promise.resolve();
    }),
    __store: store,
    __clear: () => Object.keys(store).forEach((k) => delete store[k]),
  };
});

// AsyncStorage's real module reaches for NativeModules.RNCAsyncStorage, which
// the react-native mock above does not provide. libs/storage pulls it in for
// its one-time MMKV migration, so anything importing libs/* now needs this.
jest.mock('@react-native-async-storage/async-storage', () => {
  const store: Record<string, string> = {};
  return {
    __esModule: true,
    default: {
      getItem: jest.fn((key: string) => Promise.resolve(store[key] ?? null)),
      setItem: jest.fn((key: string, value: string) => {
        store[key] = value;
        return Promise.resolve();
      }),
      removeItem: jest.fn((key: string) => {
        delete store[key];
        return Promise.resolve();
      }),
      multiGet: jest.fn((keys: string[]) =>
        Promise.resolve(keys.map((k) => [k, store[k] ?? null])),
      ),
      multiSet: jest.fn((pairs: [string, string][]) => {
        pairs.forEach(([k, v]) => {
          store[k] = v;
        });
        return Promise.resolve();
      }),
      getAllKeys: jest.fn(() => Promise.resolve(Object.keys(store))),
      multiRemove: jest.fn((keys: string[]) => {
        keys.forEach((k) => delete store[k]);
        return Promise.resolve();
      }),
      clear: jest.fn(() => {
        Object.keys(store).forEach((k) => delete store[k]);
        return Promise.resolve();
      }),
    },
  };
});

// MMKV is a JSI native module, so it cannot be constructed under Jest. An
// in-memory map with the same surface covers everything that reads it.
//
// Stores are shared per instance id, as the real thing is: two `new MMKV({ id:
// 'dehub' })` calls open the same file, so a mock that gave each instance its
// own map would let a test pass while the app it stands in for could not work.
// It matters as soon as a test re-imports a module that constructs its own
// handle — the writes went to a map nothing else could see.
jest.mock('react-native-mmkv', () => {
  const stores: Record<string, Record<string, string | number | boolean>> = {};

  class MMKV {
    private store: Record<string, string | number | boolean>;
    private listeners = new Set<(mockChangedKey: string) => void>();
    addOnValueChangedListener(listener: (mockChangedKey: string) => void) {
      this.listeners.add(listener);
      return { remove: () => this.listeners.delete(listener) };
    }

    constructor(config?: { id?: string }) {
      const id = config?.id ?? 'mmkv.default';
      stores[id] = stores[id] ?? {};
      this.store = stores[id];
    }

    getAllKeys() { return Object.keys(this.store); }
    contains(key: string) { return Object.prototype.hasOwnProperty.call(this.store, key); }
    getString(key: string): string | undefined {
      const v = this.store[key];
      return typeof v === 'string' ? v : undefined;
    }
    getBoolean(key: string): boolean | undefined {
      const v = this.store[key];
      return typeof v === 'boolean' ? v : undefined;
    }
    getNumber(key: string): number | undefined {
      const v = this.store[key];
      return typeof v === 'number' ? v : undefined;
    }
    set(key: string, value: string | number | boolean): void {
      this.store[key] = value;
      this.listeners.forEach(listener => listener(key));
    }
    delete(key: string): void {
      delete this.store[key];
      this.listeners.forEach(listener => listener(key));
    }
    clearAll(): void {
      // Emptied in place, not rebound: the map is shared with every other
      // handle on this id, and reassigning would quietly detach this one.
      for (const key of Object.keys(this.store)) delete this.store[key];
    }
  }
  function useMMKVString(key: string, kv: MMKV) {
    const React = require('react');
    const value = React.useSyncExternalStore((notify: () => void) =>
      kv.addOnValueChangedListener(changed => { if (changed === key) notify(); }).remove,
      () => kv.getString(key));
    return [value, (next: string) => kv.set(key, next)];
  }
  return { MMKV, useMMKVString };
});

jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn().mockResolvedValue(undefined),
  selectionAsync: jest.fn().mockResolvedValue(undefined),
  notificationAsync: jest.fn().mockResolvedValue(undefined),
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}), { virtual: true });

jest.mock('expo-clipboard', () => ({
  setString: jest.fn(),
  getStringAsync: jest.fn().mockResolvedValue(''),
  setStringAsync: jest.fn().mockResolvedValue(true),
}));

jest.mock('expo-constants', () => ({
  expoConfig: { version: '1.0.0-test' },
}));

jest.mock('expo-application', () => ({
  nativeApplicationVersion: '0.9.0-native',
  nativeBuildVersion: '44',
}));

// Read by libs/errorReporter for the device context on an error row.
jest.mock('../libs/phoneFacts', () => ({ phoneMemory: () => 4 * 1024 * 1024 * 1024, phoneModel: () => 'Test Device' }));
jest.mock('expo-device', () => ({
  modelName: 'Test Device',
  osVersion: '14.0',
  totalMemory: 4 * 1024 * 1024 * 1024,
}));

jest.mock('@react-native-community/netinfo', () => ({
  addEventListener: jest.fn(() => jest.fn()),
  fetch: jest.fn().mockResolvedValue({ isConnected: true, isInternetReachable: true }),
}));

jest.mock('expo-linear-gradient', () => ({
  LinearGradient: 'LinearGradient',
}));

jest.mock('sonner-native', () => ({
  toast: { custom: jest.fn(), dismiss: jest.fn() },
}));

jest.mock('../libs/logger', () => ({
  createLogger: () => ({
    debug: jest.fn(),
    info: jest.fn(),
    warn: jest.fn(),
    error: jest.fn(),
  }),
}));

jest.mock('../libs/web3.auth.sign', () => ({
  getOrCreateAuthSignature: jest.fn().mockResolvedValue({
    signature: '0xmocksig',
    message: 'mock-message',
    nonce: 'mock-nonce',
  }),
  buildAuthRequestPayload: jest.fn().mockReturnValue({
    signature: '0xmocksig',
    message: 'mock-message',
    nonce: 'mock-nonce',
  }),
}));

jest.mock('../libs/device', () => ({
  getDeviceHeaders: jest.fn().mockResolvedValue({
    'X-Device-Id': 'test-device-id',
    'X-Device-Name': 'test-device',
  }),
}));

jest.mock('../components/ui/GlassToast', () => ({
  __esModule: true,
  default: 'GlassToast',
}));

jest.mock('../libs/toast', () => ({
  showToast: jest.fn(),
  showErrorToast: jest.fn(),
  showSuccessToast: jest.fn(),
  showInfoToast: jest.fn(),
  dismissToast: jest.fn(),
}));

jest.mock('react-native-css-interop/dist/runtime/native/styles', () => ({ opaqueStyles: new WeakMap() }));
jest.mock('react-native-css-interop', () => ({
  cssInterop: jest.fn((comp: any) => comp),
  remapProps: jest.fn((comp: any) => comp),
}));

// Silence console.error/warn in tests unless debugging
if (!process.env.DEBUG_TESTS) {
  jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
}

// The error log is the live one, so a test run that logs an error would file
// it next to the ones real people hit. Tests that check the sending itself
// put their own fetch here.
const realFetch = global.fetch;
if (realFetch) {
  global.fetch = ((input: any, init?: any) => {
    const url = typeof input === 'string' ? input : input?.url ?? String(input);
    if (url.includes('/functions/v1/client-logs')) return Promise.resolve({ ok: true, status: 200, json: async () => ({}) });
    return realFetch(input, init);
  }) as typeof fetch;
}
