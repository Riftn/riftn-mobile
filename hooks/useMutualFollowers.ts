import { getContactsByAddress } from "../services/dm/dm.api";
import { rankMutuals, recentScores } from "../libs/rank-mutuals";
import { useState, useEffect, useRef } from "react";
import { getLikedPosts, getFollowList, getMutualFollowers, type FollowListItem } from "../services/user.service";
import { useAuthState, useUser } from "../context/AuthContext";

interface UseMutualFollowersOptions {
  profileAddress: string | undefined;
  enabled?: boolean;
}

export function useMutualFollowers({ profileAddress, enabled = true }: UseMutualFollowersOptions) {
  const { isSignedIn } = useAuthState();
  const user = useUser();
  const walletAddress = (user as any)?.walletAddress || (user as any)?.address;
  const [mutuals, setMutuals] = useState<FollowListItem[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const fetchIdRef = useRef(0);

  const isOwnProfile = !!(
    walletAddress &&
    profileAddress &&
    walletAddress.toLowerCase() === profileAddress.toLowerCase()
  );

  const shouldFetch = enabled && isSignedIn && !!walletAddress && !!profileAddress && !isOwnProfile;

  useEffect(() => {
    if (!shouldFetch) {
      // Keep the same empty list: a fresh [] is a new value and re-renders the
      // profile sheet for nothing (own profile, signed out).
      setMutuals((prev) => (prev.length ? [] : prev));
      setTotalCount(0);
      setIsLoading(false);
      return;
    }

    const fetchId = ++fetchIdRef.current;
    setIsLoading(true);

    (async () => {
      try {
        // The server intersects the full lists. The first-100-of-each check
        // only runs while an older API without the endpoint is still live.
        let result: { items: FollowListItem[]; totalCount: number };
        try {
          result = await getMutualFollowers(profileAddress!, 20);
        } catch {
          const [myFollowing, theirFollowers] = await Promise.all([
            getFollowList({ address: walletAddress, type: "following", limit: 100 }),
            getFollowList({ address: profileAddress!, type: "followers", limit: 100 }),
          ]);
          const myFollowingSet = new Set(
            (myFollowing.result?.items || []).map((item) => item.user.address.toLowerCase()),
          );
          const items = (theirFollowers.result?.items || []).filter((item) =>
            myFollowingSet.has(item.user.address.toLowerCase()),
          );
          result = { items, totalCount: items.length };
        }

        if (fetchId !== fetchIdRef.current) return;
        const faces = (scores: Map<string, number>) => rankMutuals(result.items, item => item.user, scores);
        setMutuals(faces(new Map()));
        if (result.items.length > 1) {
          const viewer = walletAddress.toLowerCase();
          void recentScores(viewer,
            async () => (await getContactsByAddress(viewer))
              .filter(c => c.conversationType === "dm" && !c.isRequest && !c.blockList?.length &&
                (c.lastMessageAt || c.messages?.length))
              .slice(0, 50)
              .map(c => c.participants.find(p => p.participant?.address &&
                p.participant.address.toLowerCase() !== viewer)?.participant.address),
            async () => (await getLikedPosts({ page: 0, unit: 50 })).result.map(post => post.minter),
          ).then(scores => {
            if (fetchId === fetchIdRef.current) setMutuals(faces(scores));
          });
        }
        setTotalCount(result.totalCount);
      } catch {
        if (fetchId === fetchIdRef.current) { setMutuals([]); setTotalCount(0); }
      } finally {
        if (fetchId === fetchIdRef.current) setIsLoading(false);
      }
    })();

    return () => {
      fetchIdRef.current++;
    };
  }, [shouldFetch, walletAddress, profileAddress]);

  return { mutuals, totalCount, isLoading: shouldFetch ? isLoading : false };
}
