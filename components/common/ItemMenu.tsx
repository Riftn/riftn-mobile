/** The sheet behind ItemMenuHost: the same tiles as a held message or post. */
import React, { useCallback, useEffect, useRef, useState } from "react";
import * as Clipboard from "expo-clipboard";
import { useNavigation, type NavigationProp } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import HoldSheet, { type HoldTile } from "../ui/HoldSheet";
import ConfirmBlockModal from "./ConfirmBlockModal";
import { useAuthActions, useUser } from "../../context/AuthContext";
import { followStatusOptions } from "../../hooks/useSearchFollowState";
import { useWorkProfile } from "../../hooks/useWorkProfiles";
import { getAvatarUrl } from "../../libs/misc";
import { isRawId, personName, personUsername } from "../../libs/person-name";
import { shareWithRef, withShareRef } from "../../libs/shareRef";
import { reportActionError } from "../../libs/error-feedback";
import { toastSuccess, toastWithAction } from "../../libs/toast";
import { haptic } from "../../libs/haptics";
import type { HeldItem, HeldPage, HeldPerson } from "../../libs/item-menu";
import { ScreenNames } from "../../navigation/ScreenNames";
import { ShareLinks } from "../../navigation/linking.config";
import type { RootStackParamList } from "../../navigation/types";
import { blockUser } from "../../services/block.service";
import { muteUser, unmuteUser } from "../../services/mute.service";
import { followUser, unfollowUser, type IsFollowingResult } from "../../services/user.service";

type MenuProps<T> = { item: T; visible: boolean; nested: boolean; onClose: () => void };

/** Runs a tile's action once the sheet has gone, so nothing opens underneath it. */
function useAfterClose(onClose: () => void) {
  const pending = useRef<(() => void) | null>(null);
  const run = (action: () => void) => () => {
    if (pending.current) return;
    pending.current = action;
    onClose();
  };
  const onDismiss = useCallback(() => {
    const action = pending.current;
    pending.current = null;
    action?.();
  }, []);
  return { run, onDismiss };
}

function useLinkTiles(url: string, run: (action: () => void) => () => void): { copy: HoldTile; share: HoldTile } {
  const { t } = useTranslation();
  return {
    copy: {
      key: "copy-link", icon: "Link", label: t("postOptions.copyLink"),
      onPress: run(() => {
        void Clipboard.setStringAsync(withShareRef(url));
        toastSuccess(t("stories.linkCopied"));
      }),
    },
    share: {
      key: "share", icon: "Share2", label: t("postOptions.share"),
      onPress: run(() => { void shareWithRef({ message: url }, undefined, "item").catch(() => {}); }),
    },
  };
}

function PageMenu({ item, visible, onClose }: MenuProps<HeldPage>) {
  const { t } = useTranslation();
  const { run, onDismiss } = useAfterClose(onClose);
  const link = useLinkTiles(item.url, run);
  return (
    <HoldSheet
      visible={visible}
      layout={null}
      reactions={null}
      preview={{ sender: item.title, text: item.sub || item.url.replace(/^https?:\/\//, ""), image: item.image || undefined }}
      tiles={[{ key: "open", icon: "ArrowUpRight", label: t("downloads.open"), onPress: run(item.open) }, link.copy, link.share]}
      onClose={onClose}
      onDismiss={onDismiss}
    />
  );
}

function PersonMenu({ item, visible, nested, onClose }: MenuProps<HeldPerson>) {
  const { t } = useTranslation();
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const queryClient = useQueryClient();
  const { requireAuth } = useAuthActions();
  const viewer = useUser();
  const { run, onDismiss } = useAfterClose(onClose);
  const [blocking, setBlocking] = useState(false);
  const [blockBusy, setBlockBusy] = useState(false);

  const address = item.address || (isRawId(item.username) ? item.username : "") || "";
  // Some lists only know the wallet; the name and the readable link follow.
  const known = !!personUsername(item);
  const looked = useWorkProfile(known ? undefined : address);
  const person = { ...item, ...(known ? null : looked), address };
  const username = personUsername(person);
  const name = personName(person);
  const me = (viewer?.walletAddress || viewer?.address || "").toLowerCase();
  const mine = !!me && me === address.toLowerCase();
  const followStatus = followStatusOptions(me, mine ? "" : address);
  const follow = useQuery(followStatus).data;
  const followed = !!follow?.isFollowing || !!follow?.isFollowRequestPending;
  const link = useLinkTiles(ShareLinks.profile(username || address), run);
  const failed = (error: unknown) => reportActionError(error, t("network.actionFailed"));

  const toggleFollow = async () => {
    try {
      // Tapped before the status arrived: the tile said Follow, so never unfollow.
      const now = follow ?? await queryClient.fetchQuery(followStatus);
      if (!follow && now?.isFollowing) {
        toastSuccess(t("postOptions.nowFollowing", { name }));
        return;
      }
      const { status } = await (followed ? unfollowUser(me, address) : followUser(me, address));
      const next = { isFollowing: status === "following", isFollowRequestPending: status === "pending" };
      queryClient.setQueryData<IsFollowingResult>(followStatus.queryKey, next);
      haptic.success();
      toastSuccess(followed ? t("network.unfollowed", { name }) : next.isFollowRequestPending ? t("follow.requested") : t("postOptions.nowFollowing", { name }));
    } catch (error) { failed(error); }
  };
  const mute = async () => {
    try {
      await muteUser(address);
      void queryClient.invalidateQueries({ queryKey: ["mute-list"] });
      toastWithAction("success", t("network.muted", { name }), t("common.undo"), () => { unmuteUser(address).catch(failed); });
    } catch (error) { failed(error); }
  };
  const block = async () => {
    setBlockBusy(true);
    try {
      await blockUser(address);
      toastSuccess(t("network.blocked", { name }));
      setBlocking(false);
    } catch (error) { failed(error); }
    setBlockBusy(false);
  };

  const tiles: HoldTile[] = [{ key: "profile", icon: "User", label: t("network.viewProfile"), onPress: run(item.open) }];
  if (address && !mine) {
    // From inside another sheet the chat would open behind it.
    if (!nested) tiles.push({
      key: "message", icon: "MessageCircle", label: t("profileOptions.message"),
      onPress: run(() => requireAuth(() => navigation.navigate(ScreenNames.App, {
        screen: ScreenNames.Chat,
        params: { targetAddress: address, title: name, targetUser: { address, username: username || undefined, displayName: person.displayName || undefined, avatarImageUrl: person.avatarImageUrl || undefined } },
      }))),
    });
    tiles.push({
      key: "follow", icon: followed ? "UserMinus" : "UserPlus",
      label: follow?.isFollowRequestPending ? t("follow.requested") : followed ? t("network.unfollow") : t("follow.follow"),
      onPress: run(() => requireAuth(() => { if (me) void toggleFollow(); })),
    });
  }
  tiles.push(link.copy);
  if (username) tiles.push({
    key: "copy-username", icon: "AtSign", label: t("profileOptions.copyUsername"), secondary: true,
    onPress: run(() => {
      void Clipboard.setStringAsync(`@${username}`);
      toastSuccess(t("toasts.username_copied"));
    }),
  });
  tiles.push({ ...link.share, secondary: true });
  if (address && !mine) {
    tiles.push({ key: "mute", icon: "VolumeX", label: t("network.mute"), secondary: true, onPress: run(() => requireAuth(() => { if (me) void mute(); })) });
    tiles.push({ key: "block", icon: "Ban", label: t("network.block"), secondary: true, destructive: true, onPress: run(() => requireAuth(() => { if (me) setBlocking(true); })) });
  }

  const avatar = getAvatarUrl(person.avatarImageUrl, 44);
  return (
    <>
      <HoldSheet
        visible={visible}
        layout={null}
        reactions={null}
        preview={{ sender: name, text: username ? `@${username}` : t("nav.profile"), image: avatar === "default-avatar" ? undefined : avatar }}
        tiles={tiles}
        onClose={onClose}
        onDismiss={onDismiss}
      />
      <ConfirmBlockModal
        visible={blocking}
        mode="block"
        targetLabel={name}
        loading={blockBusy}
        onConfirm={() => void block()}
        onCancel={() => setBlocking(false)}
      />
    </>
  );
}

export default function ItemMenu({ item, ...props }: MenuProps<HeldItem>) {
  const { visible } = props;
  useEffect(() => { if (visible) haptic.press(); }, [visible]);
  return item.kind === "person" ? <PersonMenu item={item} {...props} /> : <PageMenu item={item} {...props} />;
}
