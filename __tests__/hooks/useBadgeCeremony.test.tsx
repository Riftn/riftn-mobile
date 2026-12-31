import AsyncStorage from '@react-native-async-storage/async-storage';
import { act, renderHook } from '@testing-library/react-native';
import { BADGE_ORDER } from '../../libs/misc';
import { useBadgeCeremony } from '../../hooks/useBadgeCeremony';

const [low, high] = [BADGE_ORDER[2], BADGE_ORDER[3]];
const key = (address: string) => `dehub.badgeCeremonySeen.${address}`;
const flush = (ms = 1500) => act(async () => { await jest.advanceTimersByTimeAsync(ms); });

describe('useBadgeCeremony', () => {
  beforeEach(async () => { jest.useFakeTimers(); await AsyncStorage.clear(); });
  afterEach(() => jest.useRealTimers());

  it('marks the tier seen before the showcase opens', async () => {
    await AsyncStorage.setItem(key('0xaaa'), low);
    const { result } = renderHook(() => useBadgeCeremony({ enabled: true, address: '0xaaa', tier: high }));
    await flush();
    expect(result.current.ceremony?.to).toBe(high);
    expect(await AsyncStorage.getItem(key('0xaaa'))).toBe(high);
  });

  it('does not replay when the tier flips down and back up', async () => {
    await AsyncStorage.setItem(key('0xbbb'), high);
    const { result, rerender } = renderHook(
      ({ tier }: { tier: string }) => useBadgeCeremony({ enabled: true, address: '0xbbb', tier }),
      { initialProps: { tier: low } },
    );
    await flush();
    rerender({ tier: high });
    await flush();
    expect(result.current.ceremony).toBeNull();
    expect(await AsyncStorage.getItem(key('0xbbb'))).toBe(high);
  });

  it('plays a tier once per session even if storage is lost', async () => {
    await AsyncStorage.setItem(key('0xccc'), low);
    const first = renderHook(() => useBadgeCeremony({ enabled: true, address: '0xccc', tier: high }));
    await flush();
    expect(first.result.current.ceremony?.to).toBe(high);
    first.unmount();
    await AsyncStorage.setItem(key('0xccc'), low);
    const again = renderHook(() => useBadgeCeremony({ enabled: true, address: '0xccc', tier: high }));
    await flush();
    expect(again.result.current.ceremony).toBeNull();
  });

  it('only notes the badge on a phone that knows nothing yet', async () => {
    const { result } = renderHook(() => useBadgeCeremony({ enabled: true, address: '0xddd', tier: high }));
    await flush();
    expect(await AsyncStorage.getItem(key('0xddd'))).toBe(high);
    expect(result.current.ceremony).toBeNull();
  });

  it('plays for a real first badge', async () => {
    const { result, rerender } = renderHook(
      ({ tier }: { tier?: string }) => useBadgeCeremony({ enabled: true, address: '0xeee', tier, settled: true }),
      { initialProps: {} as { tier?: string } },
    );
    await flush(11_000);
    expect(await AsyncStorage.getItem(key('0xeee'))).toBe('no-badge');
    rerender({ tier: low });
    await flush();
    expect(result.current.ceremony?.to).toBe(low);
  });

  it('stays quiet when another account arrives with the last badge still up', async () => {
    await AsyncStorage.setItem(key('0xfff'), low);
    const { result, rerender } = renderHook(
      ({ tier }: { tier?: string }) => useBadgeCeremony({ enabled: true, address: '0xfff', tier, settled: true }),
      { initialProps: { tier: high } as { tier?: string } },
    );
    await flush(300);
    rerender({ tier: low });
    await flush();
    expect(result.current.ceremony).toBeNull();
    expect(await AsyncStorage.getItem(key('0xfff'))).toBe(low);
  });
});
