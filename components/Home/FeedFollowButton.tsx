import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { Pressable } from "react-native";
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming } from "react-native-reanimated";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuthActions, useUser } from "../../context/AuthContext";
import { followStatusOptions } from "../../hooks/useSearchFollowState";
import { usePostForSale } from "../../hooks/usePostForSale";
import { usePostNftListing } from "../../hooks/usePostNftListing";
import { useProfileFeedSource } from "../../libs/profileFeedOrigin";
import { toastError, toastSuccess } from "../../libs/toast";
import { followUser } from "../../services/user.service";
import Icon from "../ui/Icon";

/** The tick stays this long after a tap, then fades. */
const TICK_MS = 1100;
const FADE_MS = 200;
/** Follows made anywhere in the app update the answer at once, so the feed asks rarely. */
const STATUS_STALE_MS = 5 * 60_000;

interface FeedFollowButtonProps {
  address: string;
  name: string;
  size: number;
  color: string;
  pad: number;
  /** The post, whose trolley may sit between this and the dots. */
  shopTokenId?: string | number | null;
  /** Room to the dots, room to any other icon, and how far the glyph drops to line up with them. */
  dotsSpace: number;
  iconSpace: number;
  boosted?: boolean;
  drop: number;
  /** Keeps the post's menu in step. */
  onFollowChange?: (following: boolean, pending?: boolean) => void;
}

/**
 * Follow from the feed: a quiet icon beside the three dots, only on people the
 * viewer doesn't follow. A tap shows a tick, then it goes away. A profile has
 * its own Follow button.
 */
export const FeedFollowButton = memo(function FeedFollowButton(props: FeedFollowButtonProps) {
  const user = useUser();
  const viewer = (user?.walletAddress || user?.address || "").toLowerCase();
  const onProfile = useProfileFeedSource();
  if (!viewer || onProfile || viewer === props.address.toLowerCase()) return null;
  return <FollowIcon key={props.address} {...props} viewer={viewer} />;
});

function FollowIcon({ address, name, size, color, pad, shopTokenId, dotsSpace, iconSpace, boosted, drop, onFollowChange, viewer }: FeedFollowButtonProps & { viewer: string }) {
  const { t } = useTranslation();
  const { requireAuth } = useAuthActions();
  const { data: status } = useQuery({ ...followStatusOptions(viewer, address), staleTime: STATUS_STALE_MS });
  const inFractions = !!usePostForSale(shopTokenId);
  const forSale = !!usePostNftListing(shopTokenId) || inFractions;
  const endSpace = boosted || forSale ? iconSpace : dotsSpace;
  const [ticked, setTicked] = useState(false);
  const busy = useRef(false);
  const follow = useCallback(() => {
    requireAuth(async () => {
      if (busy.current) return;
      busy.current = true;
      setTicked(true);
      try {
        const { status: result } = await followUser(viewer, address);
        const pending = result === "pending";
        onFollowChange?.(!pending, pending);
        if (pending) toastSuccess(t("postOptions.followRequestSent"));
      } catch {
        setTicked(false);
        toastError(t("postOptions.followUpdateFailed"));
      } finally {
        busy.current = false;
      }
    });
  }, [requireAuth, viewer, address, onFollowChange, t]);
  const done = useCallback(() => setTicked(false), []);

  if (ticked) {
    return (
      <Tick onDone={done} style={{ padding: pad, marginRight: endSpace, top: drop }}>
        <Icon name="Check" size={size} color={color} />
      </Tick>
    );
  }
  if (!status || status.isFollowing || status.isFollowRequestPending) return null;
  return (
    <Pressable
      onPress={follow}
      accessibilityRole="button"
      accessibilityLabel={t("whySeeing.moreCreatorHint", { name })}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 4 }}
      style={{ padding: pad, marginRight: endSpace, top: drop }}
    >
      <Icon name="UserPlus" size={size} color={color} />
    </Pressable>
  );
}

function Tick({ onDone, style, children }: { onDone: () => void; style: object; children: React.ReactNode }) {
  const opacity = useSharedValue(1);
  useEffect(() => {
    opacity.value = withDelay(TICK_MS, withTiming(0, { duration: FADE_MS, easing: Easing.in(Easing.ease) }, (finished) => {
      if (finished) runOnJS(onDone)();
    }));
  }, [opacity, onDone]);
  const fade = useAnimatedStyle(() => ({ opacity: opacity.value }));
  return <Animated.View pointerEvents="none" style={[style, fade]}>{children}</Animated.View>;
}
