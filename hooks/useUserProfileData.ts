import { haptic } from "../libs/haptics";
import { useTranslation as _useCopy } from 'react-i18next';
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { IS_APP_STORE_BUILD } from "../config/storefront";
import { getAccount, followUser, unfollowUser, removeFollower } from "../services/user.service";
import { blockUser, unblockUser } from "../services/block.service";
import {
  getAvatarUrl,
  persistableAvatar,
  getCoverUrl,
  getBadgeName,
  getBadgeUrl,
  getBadgeUrlFor,
  resolveBadgeBalance,
  resolveBadgeLock,
  resolveBadgeUsername,
  type BadgeLock,
  getDefaultBanner,
  shareProfile,
} from "../libs/misc";
import { truncateAddress } from "../libs/strings.util";
import { formatJoinedDate } from "../libs/date.util";
import { toastError } from "../libs";
import { reportActionError } from "../libs/error-feedback";
import { useUser, useAuthActions } from "../context/AuthContext";
import { useDM } from "./useDM";
import { useNavigation } from "@react-navigation/native";
import { ScreenNames } from "../navigation/ScreenNames";
import { tierForBadgeImage } from "../libs/badgeShowcase";
import { maxStacked } from "../libs/validators.util";
import { resolveCount } from "../libs/numbers.util";
import { parseFollowLists } from "../libs/profile-privacy";
import { WEBSITE_LINK } from "../config";
import { patchTipBadges, subscribeTipBadges } from '../libs/tip-badges';
import { takeWarmRequest, warmRequest } from '../libs/navPrefetch';
import { readProfileFromDisk, writeProfileToDisk } from '../libs/profile-disk-cache';
import { personName, someone } from "../libs/person-name";
import { knownPerson } from "../libs/known-people";

export interface RemoteUser {
  username?: string;
  /**
   * A verified `.eth` name, when the account has proved one. An alias beside
   * the username, never a replacement for it — account_info answers to either.
   */
  ensName?: string | null;
  address?: string;
  displayName?: string;
  aboutMe?: string;
  avatarImageUrl?: string;
  coverImageUrl?: string;
  badgeBalance?: number;
  badgeLock?: BadgeLock | null;
  stakedDHB?: number;
  createdAt?: string;
  followers?: number;
  followings?: number;
  hideFollowers?: boolean;
  isPrivate?: boolean;
  hideBadgeAndBalance?: boolean;
  likes?: any[];
  isFollowing?: boolean;
  followsYou?: boolean;
  isFollowRequestPending?: boolean;
  youBlocked?: boolean;
  blockedYou?: boolean;
  isBlocked?: boolean;
}

/**
 * Why a profile has no data to show. `notFound` is a 404 or an empty 200
 * shell; `failed` is anything else (offline, timeout, 5xx) and can be retried.
 */
export type UserProfileLoadError = "notFound" | "failed";

/**
 * account_info answers 200 with an empty shell for an unknown account. Same
 * check as web's use-dehub-profile: no id, address or username means nobody.
 */
const isEmptyProfileShell = (payload: any) =>
  !payload?._id && !payload?.address && !payload?.wallet_address && !payload?.username;

const PROFILE_CACHE_TTL = 60_000;
const MAX_CACHE_SIZE = 50;
const profileCache = new Map<string, { data: RemoteUser; ts: number }>();

/** Prime every identity key we know from a notification actor snapshot. */
export const seedUserProfileCache = (
  data: RemoteUser,
  ...identifiers: Array<string | null | undefined>
) => {
  const keys = [data.address, data.username, ...identifiers]
    .filter((value): value is string => !!value)
    .map((value) => value.replace(/^@/, '').toLowerCase());
  for (const key of new Set(keys)) {
    profileCache.set(key, { data, ts: Date.now() });
  }
  pruneCache();
};

const pruneCache = () => {
  if (profileCache.size > MAX_CACHE_SIZE) {
    const entries = Array.from(profileCache.entries());
    entries.sort((a, b) => a[1].ts - b[1].ts);
    const toDelete = entries.slice(0, Math.floor(MAX_CACHE_SIZE / 2));
    toDelete.forEach(([key]) => profileCache.delete(key));
  }
};

/**
 * One account_info request per account at a time. A press-in prefetch and the
 * profile's own load (a moment later, on release) share the same request, so
 * the profile usually opens with its answer already on the way or in hand.
 */
const inflight = new Map<string, Promise<any>>();
const fetchAccount = (who: string) => {
  const key = who.toLowerCase();
  const pending = inflight.get(key);
  if (pending) return pending;
  const request = getAccount(who).finally(() => inflight.delete(key));
  inflight.set(key, request);
  return request;
};

/**
 * What the tapped card already showed about the person: enough to draw their
 * avatar, name and a working badge on the profile's first frame, while the
 * full account is still on its way. Never stored as profile data, so stats,
 * follow state and privacy still wait for the server.
 */
export interface ProfileIdentitySeed {
  displayName?: string;
  avatarUrl?: string;
  badgeImage?: any;
  handle?: string;
  /** Their wallet, to ask whether the blue tick stands in for the badge. */
  address?: string;
}

const IDENTITY_SEED_LIMIT = 30;
const identitySeeds = new Map<string, ProfileIdentitySeed>();

const identityKey = (who?: string | null) => (who || '').replace(/^@/, '').toLowerCase();

export const getProfileIdentitySeed = (who?: string | null): ProfileIdentitySeed | null => {
  const seed = identitySeeds.get(identityKey(who));
  // Tapped in a list: what that list was drawn from.
  const person = knownPerson(who);
  // A wallet address or an .eth name is not the handle.
  const asked = (who || '').replace(/^@/, '');
  const handle = person?.username || (asked && !asked.startsWith('0x') && !asked.includes('.') ? asked : undefined);
  const address = person?.address || (/^0x[0-9a-f]{40}$/i.test(asked) ? asked : undefined);
  if (seed) return { handle, address, ...seed };
  return person && {
    displayName: personName(person, '') || undefined,
    avatarUrl: persistableAvatar(getAvatarUrl(person.avatarImageUrl ?? person.avatarUrl)) ?? undefined,
    badgeImage: getBadgeUrlFor(person),
    handle,
    address,
  };
};

/**
 * Warm the profile cache on press-in, before the tap is released. Skips a
 * fresh entry; a failure is swallowed here and retried by the profile itself.
 */
export const prefetchUserProfile = (who?: string | null, identity?: ProfileIdentitySeed) => {
  const id = (who || '').replace(/^@/, '');
  if (!id) return;
  const key = id.toLowerCase();
  if (identity && (identity.displayName || identity.avatarUrl || identity.badgeImage)) {
    identitySeeds.delete(key);
    identitySeeds.set(key, { ...identity, avatarUrl: persistableAvatar(identity.avatarUrl) ?? undefined });
    if (identitySeeds.size > IDENTITY_SEED_LIMIT) {
      const oldest = identitySeeds.keys().next().value;
      if (oldest !== undefined) identitySeeds.delete(oldest);
    }
  }
  const cached = profileCache.get(key);
  if (cached && Date.now() - cached.ts < PROFILE_CACHE_TTL) return;
  warmRequest(`profile:${key}`, async () => {
    const res: any = await fetchAccount(id);
    const payload = res?.data?.result || res?.result || res;
    if (payload && !isEmptyProfileShell(payload)) {
      profileCache.set(key, { data: payload, ts: Date.now() });
      pruneCache();
    }
    return res;
  });
};

export const useUserProfileData = (
  visible: boolean,
  usernameOrAddress?: string | null
) => {
  const { t: _copy } = _useCopy();
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState<RemoteUser | null>(null);
  const [error, setError] = useState<UserProfileLoadError | null>(null);
  const [isFollowing, setIsFollowing] = useState<boolean>(false);
  const [isFollowRequestPending, setIsFollowRequestPending] = useState<boolean>(false);
  const [followsYou, setFollowsYou] = useState<boolean>(false);
  const [followLoading, setFollowLoading] = useState<boolean>(false);
  const followInFlight = useRef(false);
  const [youBlocked, setYouBlocked] = useState<boolean>(false);
  const [blockedYou, setBlockedYou] = useState<boolean>(false);
  const [isBlocked, setIsBlocked] = useState<boolean>(false);
  const [blockLoading, setBlockLoading] = useState<boolean>(false);
  
  const lastRequestedRef = useRef<string | null>(null);
  const isMountedRef = useRef(true);
  
  const authUser = useUser();
  const viewerRef = useRef<string | null | undefined>(authUser?.address);
  viewerRef.current = authUser?.address;
  const { requireAuth, patchUser } = useAuthActions();
  const { conversations } = useDM();
  const navigation = useNavigation<any>();

  useEffect(() => subscribeTipBadges(accounts => {
    for (const [key, entry] of profileCache) {
      const updated = patchTipBadges(entry.data, accounts);
      if (updated !== entry.data) profileCache.set(key, { data: updated, ts: Date.now() });
    }
    setData(previous => patchTipBadges(previous, accounts));
    const own = accounts.find(account => account.address.toLowerCase() === authUser?.address?.toLowerCase());
    if (own) void patchUser({ badgeBalance: own.badgeBalance, stakedDHB: own.badgeBalance, badgeLock: own.badgeLock } as any);
  }), [authUser?.address, patchUser]);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const load = useCallback(
    async (who: string) => {
      if (!who) return;
      const key = (who || "").toLowerCase();
      lastRequestedRef.current = who;
      setError(null);

      let cached = profileCache.get(key);
      if (!cached) {
        // Seen before an app restart: paint the disk copy, refresh below.
        const disk = readProfileFromDisk(viewerRef.current, key);
        if (disk && !isEmptyProfileShell(disk.data)) {
          cached = { data: disk.data as RemoteUser, ts: 0 };
          profileCache.set(key, cached);
        }
      }
      const isCacheFresh = cached && Date.now() - cached.ts < PROFILE_CACHE_TTL;

      // Any cached copy goes on screen straight away, fresh or not, and the
      // request below quietly brings it up to date. Waiting on the network
      // for a profile we have already seen is what made opening one feel slow.
      if (cached) {
        if (isMountedRef.current && lastRequestedRef.current === who) {
          setData(cached.data);
          setLoading(false);

          // Use isFollowing/followsYou from cached response
          if (typeof (cached.data as any)?.isFollowing === 'boolean') {
            setIsFollowing((cached.data as any).isFollowing);
          }
          if (typeof (cached.data as any)?.followsYou === 'boolean') {
            setFollowsYou((cached.data as any).followsYou);
          }
          if (typeof (cached.data as any)?.isFollowRequestPending === 'boolean') {
            setIsFollowRequestPending((cached.data as any).isFollowRequestPending);
          }
          // Block flags from cached response
          if (typeof (cached.data as any)?.youBlocked === 'boolean') {
            setYouBlocked((cached.data as any).youBlocked);
          }
          if (typeof (cached.data as any)?.blockedYou === 'boolean') {
            setBlockedYou((cached.data as any).blockedYou);
          }
          if (typeof (cached.data as any)?.isBlocked === 'boolean') {
            setIsBlocked((cached.data as any).isBlocked);
          }
        }
      } else {
        // Nothing known yet: never leave the previous person on screen.
        setData(null);
        setLoading(true);
      }

      try {
        // Auth token is sent automatically — backend uses it for relationship info
        const res: any = await takeWarmRequest(`profile:${key}`, () => fetchAccount(who));
        const payload = res?.data?.result || res?.result || res;

        if (
          isEmptyProfileShell(payload) &&
          isMountedRef.current &&
          lastRequestedRef.current === who
        ) {
          setLoading(false);
          // A fresh cached profile already on screen stays there; a stale one
          // gives way to the server's answer that nobody is there.
          if (!isCacheFresh) {
            setData(null);
            setError("notFound");
          }
          return;
        }

        if (
          payload &&
          isMountedRef.current &&
          lastRequestedRef.current === who
        ) {
          profileCache.set(key, { data: payload, ts: Date.now() });
          pruneCache();
          writeProfileToDisk(viewerRef.current, key, payload);

          setData(payload);
          setError(null);
          setLoading(false);

          // Use isFollowing/followsYou from API response
          if (typeof payload?.isFollowing === 'boolean') {
            setIsFollowing(payload.isFollowing);
          }
          if (typeof payload?.followsYou === 'boolean') {
            setFollowsYou(payload.followsYou);
          }
          if (typeof payload?.isFollowRequestPending === 'boolean') {
            setIsFollowRequestPending(payload.isFollowRequestPending);
          }
          // Block flags from API response
          if (typeof payload?.youBlocked === 'boolean') {
            setYouBlocked(payload.youBlocked);
          }
          if (typeof payload?.blockedYou === 'boolean') {
            setBlockedYou(payload.blockedYou);
          }
          if (typeof payload?.isBlocked === 'boolean') {
            setIsBlocked(payload.isBlocked);
          }
        }
      } catch (e) {
        console.warn("[useUserProfileData] load error", e);
        if (isMountedRef.current && lastRequestedRef.current === who) {
          setLoading(false);
          // A failed background refresh keeps a cached profile on screen.
          // Otherwise drop whatever was showing (it may be the previous
          // person) so the sheet can say what went wrong.
          if (!cached) {
            setData(null);
            setError((e as any)?.status === 404 ? "notFound" : "failed");
          }
        }
      }
    },
    []
  );

  const retry = useCallback(() => {
    if (usernameOrAddress) load(usernameOrAddress);
  }, [usernameOrAddress, load]);
  // Same as retry, but hands back the request so a pull refresh can wait on it.
  const reload = useCallback(
    () => (usernameOrAddress ? load(usernameOrAddress) : Promise.resolve()),
    [usernameOrAddress, load],
  );

  useEffect(() => {
    if (visible && usernameOrAddress) {
      load(usernameOrAddress);
    }
  }, [visible, usernameOrAddress, load]);

  useEffect(() => {
    if (!visible) {
      setData(null);
      setError(null);
      setLoading(false);
      setIsFollowing(false);
      setIsFollowRequestPending(false);
      setFollowsYou(false);
      setFollowLoading(false);
      setYouBlocked(false);
      setBlockedYou(false);
      setIsBlocked(false);
      setBlockLoading(false);
      lastRequestedRef.current = null;
    }
  }, [visible]);

  const avatarUrl = useMemo(
    () => getAvatarUrl(data?.avatarImageUrl),
    [data?.avatarImageUrl]
  );
  
  const coverUrl = useMemo(
    () => getCoverUrl(data?.coverImageUrl),
    [data?.coverImageUrl]
  );
  // Untouched original, for Copy on the picture's hold menu.
  const avatarFullUrl = useMemo(
    () => getAvatarUrl(data?.avatarImageUrl, 0),
    [data?.avatarImageUrl]
  );
  
  const defaultBanner = useMemo(
    () => getDefaultBanner(data?.address),
    [data?.address]
  );

  const profileData = useMemo(() => {
    if (!data) return null;

    const badgeVal = resolveBadgeBalance(data as any);
    const fromBalances = badgeVal > 0 ? badgeVal : maxStacked((data as any)?.balanceData);
    const stakedDHB = fromBalances > 0 ? fromBalances : ((data as any)?.stakedDHB || 0);
    const badgeContext = {
      username: resolveBadgeUsername(data),
      lock: resolveBadgeLock(data),
    };
    const badgeImage = getBadgeUrl(stakedDHB, badgeContext);
    const badge = getBadgeName(stakedDHB, badgeContext) ?? tierForBadgeImage(badgeImage) ?? undefined;
    const address = data?.address || "";
    const hasUsername = !!data?.username;
    const username = data?.username || address;
    const displayName =
      data?.displayName ||
      (hasUsername ? username : someone());
    const shortAddr = address ? truncateAddress(address, 5, 5) : "";
    const joinedDate = formatJoinedDate(data?.createdAt);
    const disableActions = !hasUsername;

    return {
      stakedDHB,
      badge,
      badgeImage,
      address,
      hasUsername,
      username,
      // Kept separate from `username` on purpose. Everything downstream that
      // identifies this account — follow, block, message, the share URL —
      // must keep using the username; this is only ever displayed.
      ensName: data?.ensName || null,
      displayName,
      shortAddr,
      joinedDate,
      disableActions,
    };
  }, [data]);

  // Keyed on the viewer's address, not the whole user object, which is replaced
  // on every balance or profile patch and would rebuild the stats row each time.
  const viewerAddress = authUser?.walletAddress || authUser?.address;
  const stats = useMemo(() => {
    if (!data) return [] as { label: string; value: number; key: string }[];
    const socialStats = [
      {
        key: "followers",
        label: _copy("copy.a145ab342a4a", { defaultValue: "Followers" }),
        // account_info returns followers/followings as arrays of addresses
        value: resolveCount(data.followers, (data as any).follower_count),
      },
      {
        key: "following",
        label: _copy("copy.344b4271ca01", { defaultValue: "Following" }),
        value: resolveCount(data.followings, (data as any).following_count),
      },
    ];
    const viewingSelf = !!viewerAddress && viewerAddress.toLowerCase() === data.address?.toLowerCase();
    // "Show my follower numbers" off: visitors see neither count.
    if (!viewingSelf && !parseFollowLists((data as any).customs, data.hideFollowers).showCounts) {
      socialStats.length = 0;
    }
    if (data.hideBadgeAndBalance && !viewingSelf) return socialStats;
    // No tipping in the iPhone app (App Store 3.1.1), so no tip totals either.
    if (IS_APP_STORE_BUILD) return socialStats;
    return [
      ...socialStats,
      {
        key: "tipsReceived",
        label: _copy("copy.4819e014c7f9", { defaultValue: "Tips earned" }),
        value: (data as any).receivedTips || 0,
      },
      {
        key: "tipsGiven",
        label: _copy("copy.8b5e86df9155", { defaultValue: "Tips given" }),
        value: (data as any).sentTips || 0,
      },
    ];
  }, [data, viewerAddress, _copy]);

  const handleFollow = useCallback(() => {
    if (followInFlight.current || isFollowing || isFollowRequestPending || !profileData) return;
    const requestedProfile = lastRequestedRef.current;

    requireAuth(async () => {
      const acct = (authUser?.address || "").toLowerCase();
      const target = (data?.address || profileData.address).toLowerCase();
      const isCurrentProfile = () => isMountedRef.current && lastRequestedRef.current === requestedProfile && viewerRef.current?.toLowerCase() === acct;
      if (!acct || !target || followInFlight.current || !isCurrentProfile()) return;

      followInFlight.current = true;
      const isTargetPrivate = data?.isPrivate === true;

      const setAcceptedFollow = (following: boolean) => {
        const delta = following ? 1 : -1;
        if (isCurrentProfile()) {
          setIsFollowing(following);
          setData((prev) => {
            if (!prev) return prev;
            const currentCount = resolveCount(prev.followers, (prev as any).follower_count);
            return { ...prev, followers: Math.max(0, currentCount + delta) };
          });
        }
        if (viewerRef.current?.toLowerCase() === acct) {
          patchUser?.((u: any) => {
            const currentCount = resolveCount(u.followings, u.following_count);
            return { followings: Math.max(0, currentCount + delta) };
          });
        }
      };

      try {
        haptic.tap();
        if (isTargetPrivate) setFollowLoading(true);
        else setAcceptedFollow(true);
        const res = await followUser(acct, target);

        if (res.status === 'pending') {
          if (!isTargetPrivate) setAcceptedFollow(false);
          if (isCurrentProfile()) setIsFollowRequestPending(true);
        } else if (isTargetPrivate) {
          setAcceptedFollow(true);
        }
      } catch (e) {
        if (!isTargetPrivate) setAcceptedFollow(false);
        reportActionError(e, _copy("copy.f5a7643bdaac", { defaultValue: "Couldn't follow user" }));
      } finally {
        followInFlight.current = false;
        if (isTargetPrivate && isMountedRef.current) setFollowLoading(false);
      }
    });
  }, [
    requireAuth,
    isFollowing,
    isFollowRequestPending,
    authUser?.address,
    profileData,
    data,
    patchUser,
    _copy,
  ]);

  const handleUnfollow = useCallback(() => {
    if (followInFlight.current || followLoading || !profileData) return;
    // Allow unfollow if following OR if there's a pending request to cancel
    if (!isFollowing && !isFollowRequestPending) return;

    requireAuth(async () => {
      const acct = (authUser?.address || "").toLowerCase();
      const target = (data?.address || profileData.address).toLowerCase();

      if (!acct || !target || followInFlight.current) return;

      const wasPending = isFollowRequestPending;
      const requestedProfile = lastRequestedRef.current;
      const sameViewer = () => viewerRef.current?.toLowerCase() === acct;
      // Shows at once; a failed save puts it back.
      const show = (following: boolean) => {
        const delta = following ? 1 : -1;
        if (isMountedRef.current && lastRequestedRef.current === requestedProfile && sameViewer()) {
          if (wasPending) {
            setIsFollowRequestPending(following);
            return;
          }
          setIsFollowing(following);
          setData((prev) => {
            if (!prev) return prev;
            const currentCount = resolveCount(prev.followers, (prev as any).follower_count);
            return { ...prev, followers: Math.max(0, currentCount + delta) };
          });
        }
        if (!wasPending && sameViewer()) {
          patchUser?.((u: any) => {
            const currentCount = resolveCount(u.followings, u.following_count);
            return { followings: Math.max(0, currentCount + delta) };
          });
        }
      };

      followInFlight.current = true;
      haptic.tap();
      show(false);
      try {
        await unfollowUser(acct, target);
      } catch (e) {
        show(true);
        toastError(wasPending ? _copy("copy.00b3a926f704", { defaultValue: "Couldn't cancel request" }) : _copy("copy.c8450665a9ad", { defaultValue: "Couldn't unfollow user" }));
      } finally {
        followInFlight.current = false;
      }
    });
  }, [
    requireAuth,
    followLoading,
    isFollowing,
    isFollowRequestPending,
    authUser?.address,
    profileData,
    data,
    patchUser,
    _copy,
  ]);

  const handleRemoveFollower = useCallback(() => {
    if (!profileData || !followsYou) return;

    requireAuth(async () => {
      const target = (data?.address || profileData.address).toLowerCase();
      if (!target) return;

      // Optimistic update
      setFollowsYou(false);
      setData((prev) => {
        if (!prev) return prev;
        const currentCount = resolveCount(prev.followers, (prev as any).follower_count);
        return { ...prev, followers: Math.max(0, currentCount - 1) };
      });

      try {
        await removeFollower(target);
      } catch (e) {
        console.error("[useUserProfileData] removeFollower error", e);
        toastError(_copy("copy.19e72055ad95", { defaultValue: "Couldn't remove follower" }));
        // Revert
        setFollowsYou(true);
        setData((prev) => {
          if (!prev) return prev;
          return { ...prev, followers: resolveCount(prev.followers, (prev as any).follower_count) + 1 };
        });
      }
    });
  }, [requireAuth, profileData, data, followsYou, _copy]);

  // Shown in place rather than pushed as a screen: on Android the profile sits
  // above the navigator and hides it, so a pushed viewer opened out of sight.
  const [viewerImages, setViewerImages] = useState<string[] | null>(null);
  const handleOpenImage = useCallback(
    (type: "avatar" | "cover") => {
      // The sized copy the header already drew: the viewer shows it at once and
      // loads the original behind it.
      const imgUrl = type === "avatar" ? avatarUrl : coverUrl;
      if (!imgUrl || imgUrl.startsWith("default")) return;
      setViewerImages([imgUrl]);
    },
    [avatarUrl, coverUrl]
  );
  const closeImage = useCallback(() => setViewerImages(null), []);
  useEffect(() => {
    if (!visible) setViewerImages(null);
  }, [visible]);

  const handleShare = useCallback(async () => {
    const profileSlug = profileData?.username || profileData?.address;
    if (!profileSlug) return;
    const url = `${WEBSITE_LINK}/@${profileSlug}`;
    const message = _copy("copy.24ccaa3af430", { defaultValue: "Check out this Riftn profile {{value1}}", value1: url });
    await shareProfile(url, message);
  }, [profileData?.username, profileData?.address, _copy]);

  const handleMessage = useCallback(
    (onClose: () => void) => {
      if (!profileData || !data) return;

      requireAuth(() => {
        const addr = (data?.address || profileData.address || "").toLowerCase();
        const selfAddr = ((authUser as any)?.walletAddress || authUser?.address || "").toLowerCase();

        if (!addr) return;
        if (addr === selfAddr) {
          onClose?.();
          (navigation as any).navigate(ScreenNames.Root, {
            screen: ScreenNames.DM, params: { savedTarget: { owner: addr } },
          });
          return;
        }

        const title =
          data?.displayName || data?.username || profileData.displayName;
        const existing = (conversations as any[])?.find(
          (c: any) =>
            Array.isArray(c?.participants) &&
            c.participants.some(
              (p: any) => (p?.participant?.address || "").toLowerCase() === addr
            )
        );
        if (existing) {
          (navigation as any).navigate?.(
            ScreenNames.Chat as never,
            {
              conversationId: existing._id,
              title,
            } as never
          );
        } else {
          const targetUser = {
            username: data?.username,
            displayName: data?.displayName,
            address: addr,
            avatarImageUrl: data?.avatarImageUrl,
          } as any;
          (navigation as any).navigate?.(
            ScreenNames.Chat as never,
            {
              targetAddress: addr,
              title,
              targetUser,
            } as never
          );
        }
        onClose?.();
      });
    },
    [
      requireAuth,
      profileData,
      data,
      authUser,
      conversations,
      navigation,
    ]
  );

  const isOwnProfile = useMemo(() => {
    if (!authUser?.address || !data?.address) return false;
    return authUser.address.toLowerCase() === data.address.toLowerCase();
  }, [authUser?.address, data?.address]);

  const handleBlock = useCallback(() => {
    if (blockLoading || !data?.address) return;

    requireAuth(async () => {
      const target = (data.address || "").toLowerCase();
      if (!target) return;

      setBlockLoading(true);
      try {
        await blockUser(target);
        setYouBlocked(true);
        setIsBlocked(true);

        // Invalidate cache so next open re-fetches block flags
        profileCache.delete(target);
      } catch (e) {
        console.error("[useUserProfileData] block error", e);
        toastError(_copy("copy.d2b91e7b896f", { defaultValue: "Couldn't block user" }));
      } finally {
        setBlockLoading(false);
      }
    });
  }, [requireAuth, blockLoading, data?.address, _copy]);

  const handleUnblock = useCallback(() => {
    if (blockLoading || !data?.address) return;

    requireAuth(async () => {
      const target = (data.address || "").toLowerCase();
      if (!target) return;

      setBlockLoading(true);
      try {
        await unblockUser(target);
        setYouBlocked(false);
        // isBlocked may still be true if they blocked us
        setIsBlocked(blockedYou);

        // Invalidate cache
        profileCache.delete(target);
      } catch (e) {
        console.error("[useUserProfileData] unblock error", e);
        toastError(_copy("copy.91509428edaa", { defaultValue: "Couldn't unblock user" }));
      } finally {
        setBlockLoading(false);
      }
    });
  }, [requireAuth, blockLoading, data?.address, blockedYou, _copy]);

  // Only while nothing real is on screen yet: the skeleton draws it.
  const identitySeed = useMemo(
    () => (!data && visible ? getProfileIdentitySeed(usernameOrAddress) : null),
    [data, visible, usernameOrAddress],
  );

  return {
    loading,
    data,
    identitySeed,
    error,
    retry,
    reload,
    profileData,
    isFollowing,
    isFollowRequestPending,
    followsYou,
    followLoading,
    isPrivate: data?.isPrivate ?? false,
    canViewContent: !data?.isPrivate || isFollowing || isOwnProfile,
    isOwnProfile,
    youBlocked,
    blockedYou,
    isBlocked,
    blockLoading,
    avatarUrl,
    avatarFullUrl,
    coverUrl,
    defaultBanner,
    stats,
    handleFollow,
    handleUnfollow,
    handleRemoveFollower,
    handleBlock,
    handleUnblock,
    handleOpenImage,
    viewerImages,
    closeImage,
    handleShare,
    handleMessage,
  };
};
