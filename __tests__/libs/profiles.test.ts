import { resilientAsyncStorage } from '../../libs/storage-full';
import { storage } from '../../libs/storage';
import * as SecureStore from 'expo-secure-store';
import AsyncStorage from '@react-native-async-storage/async-storage';

const mockStore = SecureStore as jest.Mocked<typeof SecureStore> & {
  __store: Record<string, string>;
  __clear: () => void;
};

/** Signing out wipes the live session keys; saved profiles (ps_*) stay. */
function clearLiveSession(): void {
  for (const key of Object.keys(mockStore.__store)) {
    if (!key.startsWith('ps_')) delete mockStore.__store[key];
  }
}

jest.mock('../../config/queryClient', () => ({
  queryClient: { clear: jest.fn() },
}));

import { getProfileAllowance, MAX_PROFILES_CEILING } from "../../libs/profileLimits";
import {
  PROFILES_STORAGE_KEY,
  adoptCurrentProfile,
  stageIncomingIdentity,
  listProfiles,
  getProfile,
  currentProfileId,
  clearProfiles,
  removeProfile,
  removeSavedProfile,
  removeProfilesForAddress,
  snapshotCurrentSession,
  beginProfileSwitch,
  completeProfileSwitch,
  abortProfileSwitch,
  mergeTokensIntoStoredProfile,
  preserveOutgoingProfile,
  consumeAddProfileAttempt,
  stageTeamProfile,
  readLiveTeamSession,
  teamProfileId,
} from '../../libs/profiles';
import {
  setAuthToken,
  setRefreshToken,
  setTokenExpiresAt,
  setAuthMethod,
  setStoredSupabaseUserId,
} from '../../libs/auth.utils';

const ADDR_A = '0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const ADDR_B = '0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';

async function seedAccountA(): Promise<void> {
  await setAuthToken('tok-a');
  await setRefreshToken('rtok-a');
  await setTokenExpiresAt(Date.now() + 900_000);
  await setAuthMethod('local', ADDR_A);
  await SecureStore.setItemAsync(
    'auth_user',
    JSON.stringify({ displayName: 'Alice', username: 'alice', address: ADDR_A })
  );
  await setStoredSupabaseUserId('uid-a');
}

async function seedAccountB(): Promise<void> {
  // Session teardown only — the profiles registry must survive it, exactly as
  // a real switch never clears @dehub_profiles_v1.
  const keys = await AsyncStorage.getAllKeys();
  const doomed = keys.filter((k) => k !== PROFILES_STORAGE_KEY && !k.startsWith('@local_wallet'));
  if (doomed.length) await AsyncStorage.multiRemove(doomed);
  clearLiveSession();
  await setAuthToken('tok-b');
  await setRefreshToken('rtok-b');
  await setTokenExpiresAt(Date.now() + 900_000);
  await setAuthMethod('local', ADDR_B);
  await SecureStore.setItemAsync('auth_user', JSON.stringify({ address: ADDR_B }));
}

describe('libs/profiles', () => {
  beforeEach(async () => {
    mockStore.__clear();
    storage.delete('identity-index:sb-example-auth-token');
    await AsyncStorage.clear();
    jest.clearAllMocks();
  });

  afterEach(async () => {
    // Un-stage any switch the test left behind.
    await abortProfileSwitch(null);
    // …and any displacement marker, which is module-scoped and would otherwise
    // leak into the next test.
    consumeAddProfileAttempt();
  });

  it('forgets legacy duplicates without a concurrent refresh restoring them', async () => {
    await seedAccountA();
    await adoptCurrentProfile();
    const account = await getProfile('uid-a');
    await seedAccountB();
    await adoptCurrentProfile();
    const registry = JSON.parse((await AsyncStorage.getItem(PROFILES_STORAGE_KEY)) ?? '[]');
    registry.push({ ...account, id: `addr:${ADDR_A}`, addedAt: 0 });
    await AsyncStorage.setItem(PROFILES_STORAGE_KEY, JSON.stringify(registry));

    await expect(removeSavedProfile(ADDR_B)).rejects.toThrow();
    await setAuthToken('tok-b-rotated');
    await Promise.all([
      removeSavedProfile(ADDR_A.toUpperCase()),
      snapshotCurrentSession(),
      mergeTokensIntoStoredProfile({ address: ADDR_A, uid: 'uid-a' }, { auth_token: 'tok-a-rotated' }),
    ]);

    expect(await getProfile('uid-a')).toBeNull();
    expect(await getProfile(`addr:${ADDR_A}`)).toBeNull();
    expect((await listProfiles()).map((profile) => profile.address)).toEqual([ADDR_B]);
    expect((await getProfile(`addr:${ADDR_B}`))?.session?.tokens.auth_token).toBe('tok-b-rotated');
    expect(mockStore.__store['ps_uid-a_auth_token']).toBeUndefined();
  });

  it('keeps the verified Google session when correcting its profile address', async () => {
    await seedAccountA();
    const key = 'sb-example-auth-token';
    const session = JSON.stringify({ user: { id: 'uid-a' }, access_token: 'identity-token', refresh_token: 'identity-refresh' });
    await AsyncStorage.setItem(key, session);
    await stageIncomingIdentity('uid-a');
    expect(await resilientAsyncStorage.getItem(key)).toBe(session);
    expect(await AsyncStorage.getItem(key)).toBeNull();
    expect(await SecureStore.getItemAsync('auth_token')).toBeNull();
  });

  it.each([undefined, 'uid-b'])('clears another identity session when preserving %s', async (uid) => {
    await seedAccountA();
    const key = 'sb-example-auth-token';
    await AsyncStorage.setItem(key, JSON.stringify({ user: { id: 'uid-a' }, access_token: 'old-token', refresh_token: 'old-refresh' }));
    await stageIncomingIdentity(uid);
    expect(await AsyncStorage.getItem(key)).toBeNull();
  });

  it("never files the incoming Google session under the account it displaces", async () => {
    await seedAccountA();
    const key = 'sb-example-auth-token';
    await AsyncStorage.setItem(key, JSON.stringify({ user: { id: 'uid-a' }, access_token: 'a-access', refresh_token: 'a-refresh' }));
    await adoptCurrentProfile();
    // Google lands the next account's session before A's keys are cleared.
    await resilientAsyncStorage.setItem(key, JSON.stringify({ user: { id: 'uid-b' }, access_token: 'b-access', refresh_token: 'b-refresh' }));
    await stageIncomingIdentity('uid-b');
    const saved = await getProfile('uid-a');
    expect(saved?.session?.supabase?.refresh_token).toBe('a-refresh');
    expect(saved?.session?.supabase?.access_token).toBe('a-access');
  });

  describe('preserveOutgoingProfile', () => {
    it('saves an account that was never explicitly added, so a second login cannot lose it', async () => {
      await seedAccountA();
      // Deliberately NOT adopted: an ordinary session that has never been
      // through Add profile.
      expect(await listProfiles()).toHaveLength(0);

      expect(await preserveOutgoingProfile()).toBe(true);
      await stageIncomingIdentity();

      const saved = await getProfile('uid-a');
      expect(saved?.session?.tokens['auth_token']).toBe('tok-a');
      // Staging arms the displacement marker, which is what makes the
      // completed login adopt the incoming account too.
      expect(consumeAddProfileAttempt()).toBe('uid-a');
    });

    it('records the displacement even when the device is at its allowance', async () => {
      await seedAccountA();
      await adoptCurrentProfile();
      await seedAccountB();
      await adoptCurrentProfile();

      // Two profiles is the no-badge allowance. A third displacement is
      // refused, but refusing must never throw into a login that is already
      // under way, and must never evict one of the saved accounts.
      const keys = await AsyncStorage.getAllKeys();
      const doomed = keys.filter((k) => k !== PROFILES_STORAGE_KEY && !k.startsWith('@local_wallet'));
      if (doomed.length) await AsyncStorage.multiRemove(doomed);
      clearLiveSession();
      await setAuthToken('tok-c');
      await setAuthMethod('local', '0xcccccccccccccccccccccccccccccccccccccccc');

      expect(await preserveOutgoingProfile()).toBe(false);
      expect((await listProfiles()).map((p) => p.id).sort()).toEqual(
        [`addr:${ADDR_B}`, 'uid-a'].sort(),
      );
    });
  });

  describe('snapshotCurrentSession', () => {
    it('records an explicitly adopted account with its session keys', async () => {
      await seedAccountA();
      await adoptCurrentProfile();

      const profiles = await listProfiles();
      expect(profiles).toHaveLength(1);
      expect(profiles[0].id).toBe('uid-a');
      expect(profiles[0].address.toLowerCase()).toBe(ADDR_A.toLowerCase());
      expect(profiles[0].name).toBe('Alice');
      expect(profiles[0].username).toBe('alice');
      expect(profiles[0].session?.tokens['auth_token']).toBe('tok-a');
      // The saved copy lives in SecureStore, never in the AsyncStorage registry.
      const registry = (await AsyncStorage.getItem(PROFILES_STORAGE_KEY)) ?? '';
      expect(registry).not.toContain('tok-a');
      expect(registry).not.toContain('rtok-a');
    });

    it('never adds an uninvited account — tracking refreshes, adoption creates', async () => {
      await seedAccountA();
      await snapshotCurrentSession();
      expect(await listProfiles()).toHaveLength(0);

      await setAuthToken('tok-a-rotated');
      await snapshotCurrentSession();
      expect(await listProfiles()).toHaveLength(0);

      // The moment the user says "save this one", it lands — and later
      // tracking keeps its session fresh.
      await adoptCurrentProfile();
      await setAuthToken('tok-a-rotated-again');
      await snapshotCurrentSession();
      const profiles = await listProfiles();
      expect(profiles).toHaveLength(1);
      expect(profiles[0].session?.tokens['auth_token']).toBe('tok-a-rotated-again');
    });

    it('keys wallet-only accounts by address when there is no Supabase uid', async () => {
      await seedAccountB();
      await adoptCurrentProfile();

      expect(await currentProfileId()).toBe(`addr:${ADDR_B.toLowerCase()}`);
      expect((await getProfile(`addr:${ADDR_B.toLowerCase()}`))?.session?.tokens['auth_token']).toBe(
        'tok-b'
      );
    });

    it("never files another account's cached profile under this one", async () => {
      await seedAccountB();
      await adoptCurrentProfile();
      // A profile fetch for A lands after the switch to B.
      await SecureStore.setItemAsync('auth_user', JSON.stringify({ address: ADDR_A, username: 'alice', displayName: 'Alice' }));
      await snapshotCurrentSession();
      const saved = await getProfile(`addr:${ADDR_B.toLowerCase()}`);
      expect(saved?.username).not.toBe('alice');
      expect(saved?.name).not.toBe('Alice');
      expect(JSON.parse(saved?.session?.tokens['auth_user'] ?? '{}').address).toBe(ADDR_B);
    });

    it('ignores a half-established flow with no token', async () => {
      await setAuthMethod('local', ADDR_A);
      await adoptCurrentProfile();
      expect(await listProfiles()).toHaveLength(0);
    });
  });

  describe('switching', () => {
    it('restores the target account and leaves the registry intact', async () => {
      await seedAccountA();
      await adoptCurrentProfile();
      await seedAccountB();
      await adoptCurrentProfile();
      expect(await listProfiles()).toHaveLength(2);

      const plan = await beginProfileSwitch('uid-a');
      expect(plan).not.toBeNull();
      expect(plan!.id).toBe('uid-a');
      expect(plan!.address.toLowerCase()).toBe(ADDR_A.toLowerCase());

      // Target's session keys are on disk…
      expect(await SecureStore.getItemAsync('auth_token')).toBe('tok-a');
      expect(await SecureStore.getItemAsync('auth_supabase_uid')).toBe('uid-a');
      expect(await SecureStore.getItemAsync('auth_method_address')).toBe(ADDR_A);
      // …and the outgoing account's user blob did not survive the swap.
      expect(await SecureStore.getItemAsync('auth_user')).toContain('Alice');

      await setRefreshToken('rtok-a-rotated');
      await completeProfileSwitch('uid-a');
      expect(await listProfiles()).toHaveLength(2);
      expect((await getProfile('uid-a'))?.session?.tokens.auth_refresh_token).toBe('rtok-a-rotated');
    });

    it('preserves both sessions when one account takes a handle cached by another', async () => {
      await seedAccountA();
      await adoptCurrentProfile();
      await seedAccountB();
      await SecureStore.setItemAsync('auth_user', JSON.stringify({ username: 'alice', address: ADDR_B }));
      await adoptCurrentProfile();

      expect(await listProfiles()).toHaveLength(2);
      expect((await beginProfileSwitch('uid-a'))?.address).toBe(ADDR_A);
    });

    it('returns null for an unknown or session-less profile without touching disk', async () => {
      await seedAccountB();
      await adoptCurrentProfile();

      expect(await beginProfileSwitch('uid-a')).toBeNull();
      expect(await SecureStore.getItemAsync('auth_token')).toBe('tok-b');
    });

    it('abort puts the previous account back on disk', async () => {
      await seedAccountA();
      await adoptCurrentProfile();
      await seedAccountB();
      await adoptCurrentProfile();

      const prevId = await currentProfileId();
      expect(prevId).toBe(`addr:${ADDR_B.toLowerCase()}`);

      await beginProfileSwitch('uid-a');
      expect(await SecureStore.getItemAsync('auth_token')).toBe('tok-a');
      await abortProfileSwitch(prevId!);
      expect(await SecureStore.getItemAsync('auth_token')).toBe('tok-b');
      expect(await SecureStore.getItemAsync('auth_method_address')).toBe(ADDR_B);
    });
  });

  describe('mergeTokensIntoStoredProfile', () => {
    it('files a late rotation into the old stash without touching live keys', async () => {
      await seedAccountA();
      await adoptCurrentProfile();
      await seedAccountB(); // B takes over the live keys

      await mergeTokensIntoStoredProfile(
        { address: ADDR_A, uid: 'uid-a' },
        { auth_refresh_token: 'rt-A-LATE' }
      );

      expect(await SecureStore.getItemAsync('auth_refresh_token')).toBe('rtok-b');
      const a = (await getProfile('uid-a'))!;
      expect(a.session!.tokens['auth_refresh_token']).toBe('rt-A-LATE');
    });
  });

  describe('removal', () => {
    it('clears every saved session even when a refresh is updating a profile', async () => {
      await seedAccountA();
      await adoptCurrentProfile();
      await seedAccountB();
      await adoptCurrentProfile();
      expect(await listProfiles()).toHaveLength(2);

      const refresh = mergeTokensIntoStoredProfile(
        { address: ADDR_A, uid: 'uid-a' },
        { auth_refresh_token: 'rotated-a' },
      );
      await Promise.all([refresh, clearProfiles()]);

      expect(await listProfiles()).toEqual([]);
      expect(Object.keys(mockStore.__store).filter(key => key.startsWith('ps_'))).toEqual([]);
      expect(await beginProfileSwitch('uid-a')).toBeNull();
    });

    it('forgets one profile and keeps the rest', async () => {
      await seedAccountA();
      await adoptCurrentProfile();
      await seedAccountB();
      await adoptCurrentProfile();

      await removeProfile('uid-a');
      const profiles = await listProfiles();
      expect(profiles).toHaveLength(1);
      expect(profiles[0].id).toBe(`addr:${ADDR_B.toLowerCase()}`);
    });

    it('forgets the address a wallet reset rotated away from', async () => {
      await seedAccountA();
      await adoptCurrentProfile();
      await seedAccountB();
      await adoptCurrentProfile();

      await removeProfilesForAddress(ADDR_A.toUpperCase().replace('0X', '0x'), `addr:${ADDR_B.toLowerCase()}`);
      const profiles = await listProfiles();
      expect(profiles.map((p) => p.address)).toEqual([ADDR_B]);
    });

    it('shows the most recently added row for the same wallet address', async () => {
      const row = (id: string, address: string, addedAt: number) => ({
        id, uid: null, address, name: 'Clips', username: 'clips', avatarUrl: null,
        addedAt, lastActiveAt: 10_000 - addedAt, badgeBalance: null, session: null,
      });
      await AsyncStorage.setItem(
        PROFILES_STORAGE_KEY,
        JSON.stringify([row(`addr:${ADDR_A}`, ADDR_A, 1), { ...row('uid-a', ADDR_A, 2), uid: 'uid-a' }])
      );

      const profiles = await listProfiles();
      expect(profiles.map((p) => p.id)).toEqual(['uid-a']);
    });
  });

  describe('team sessions', () => {
    const team = () => ({
      owner: ADDR_B,
      actor: ADDR_A,
      actorUsername: 'alice',
      accessToken: 'team-tok',
      refreshToken: 'team-rtok',
      expiresIn: 900,
      perms: { post: true, money: false },
      account: { username: 'brand', displayName: 'Brand', avatarImageUrl: null },
    });

    it("opens as its own row and switches back to the member's own account", async () => {
      await seedAccountA();
      const id = await stageTeamProfile(team());
      expect(id).toBe(teamProfileId(ADDR_B, ADDR_A));

      const rows = await listProfiles();
      expect(rows.map((p) => p.id).sort()).toEqual([id, 'uid-a'].sort());
      expect(rows.find((p) => p.id === id)?.team).toEqual({ owner: ADDR_B, actor: ADDR_A, actorUsername: 'alice' });

      const plan = await beginProfileSwitch(id);
      expect(plan?.address).toBe(ADDR_B);
      await completeProfileSwitch(id);
      expect(await currentProfileId()).toBe(id);
      expect(await SecureStore.getItemAsync('auth_token')).toBe('team-tok');
      expect((await readLiveTeamSession())?.ownerUsername).toBe('brand');

      // A refresh inside the team session stays on the team row.
      await setAuthToken('team-tok-2');
      await snapshotCurrentSession();
      const stored = await getProfile(id);
      expect(stored?.session?.tokens.auth_token).toBe('team-tok-2');
      expect(stored?.team?.owner).toBe(ADDR_B);
      expect((await getProfile('uid-a'))?.session?.tokens.auth_token).toBe('tok-a');

      await beginProfileSwitch('uid-a');
      await completeProfileSwitch('uid-a');
      expect(await currentProfileId()).toBe('uid-a');
      expect(await readLiveTeamSession()).toBeNull();
      expect(await SecureStore.getItemAsync('auth_token')).toBe('tok-a');
    });

    it('never takes a slot from the device profile allowance', async () => {
      await seedAccountA();
      await adoptCurrentProfile();
      await stageTeamProfile(team());
      await stageTeamProfile({ ...team(), owner: '0xcccccccccccccccccccccccccccccccccccccccc' });
      // A second own account still fits on a device with two slots.
      await stageIncomingIdentity();
      await seedAccountB();
      await expect(adoptCurrentProfile()).resolves.toBeUndefined();
      expect((await listProfiles()).filter((p) => !p.team)).toHaveLength(2);
    });
  });
});

describe("device profile limit", () => {
  // Mobile used to keep a flat 8 and, past that, SILENTLY delete the
  // least-recently-active saved profile — taking its stored session with it.
  // On an app where a lost wallet is a lost account, that is data loss, not a
  // cache eviction. Web prices the same list 2..15 by badge tier and refuses
  // to add rather than making room; these pin the app to that.
  it("gives a device with no badge two slots", () => {
    expect(getProfileAllowance([]).maxProfiles).toBe(2);
    expect(getProfileAllowance([{ badgeBalance: 0 }]).maxProfiles).toBe(2);
    expect(getProfileAllowance([{ badgeBalance: 9999 }]).isBaseline).toBe(true);
  });

  it("adds a slot per badge tier", () => {
    expect(getProfileAllowance([{ badgeBalance: 10_000 }]).maxProfiles).toBe(3); // Crab
    expect(getProfileAllowance([{ badgeBalance: 50_000_000 }]).maxProfiles).toBe(15); // Megalodon
  });

  it("prices the device off the BEST tier saved, not the newest", () => {
    // Switching to a fresh alt must not drop the limit below what is already
    // saved — that would read as the app losing accounts.
    const holders = [{ badgeBalance: 50_000_000 }, { badgeBalance: 0 }];
    expect(getProfileAllowance(holders).maxProfiles).toBe(15);
  });

  it("names the tier that would lift the limit", () => {
    const allowance = getProfileAllowance([{ badgeBalance: 10_000 }]);
    expect(allowance.tierName).toBe("Crab");
    expect(allowance.nextTierName).toBe("Ghost Lobster");
    expect(allowance.nextTierProfiles).toBe(4);
  });

  it("has no next tier at the top", () => {
    expect(getProfileAllowance([{ badgeBalance: 50_000_000 }]).nextTierName).toBeNull();
  });

  it("honours the username overrides web applies", () => {
    expect(getProfileAllowance([{ username: "maldoteth" }]).maxProfiles).toBe(15);
    expect(getProfileAllowance([{ username: "@mal" }]).tierName).toBe("Starter");
  });

  it("never exceeds the storage ceiling", () => {
    expect(getProfileAllowance([{ badgeBalance: 50_000_000 }]).maxProfiles).toBeLessThanOrEqual(
      MAX_PROFILES_CEILING,
    );
  });
});
