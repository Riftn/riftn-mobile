import React, { useCallback, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useAuthActions, useUser } from "../../context/AuthContext";
import { setActivityBarHidden, setActivityItemsHidden, setActivityTagsHidden, setActivityView, useActivityShelfPreferences } from "../../libs/activity-shelf-preferences";
import { toastError, toastSuccess } from "../../libs/toast";
import { blockUser } from "../../services/block.service";
import HidePersonSheet from "../Hide/HidePersonSheet";
import HoldSheet, { type HoldTile } from "../ui/HoldSheet";

export type ActivityTarget = {
  kind: "story" | "stage" | "stream" | "status" | "activity";
  ids: string[];
  open: () => void;
  /** Your own story: one tap already plays it, so the menu offers a new one. */
  add?: () => void;
  creator?: string;
};

export function ActivityShelfMenu({ visible, target, onClose, bar = "activity", compact = false, onModerated }: {
  visible: boolean;
  target?: ActivityTarget;
  onClose: () => void;
  bar?: "activity" | "status";
  /** The row is showing faces only right now. */
  compact?: boolean;
  onModerated?: () => void;
}) {
  const { t } = useTranslation();
  const { statusesHidden, tagsHidden } = useActivityShelfPreferences();
  const restoring = bar === "status" && statusesHidden;
  const { requireAuth } = useAuthActions();
  const user = useUser();
  const queryClient = useQueryClient();
  const me = (user?.walletAddress || user?.address || "").toLowerCase();
  const [hiding, setHiding] = useState<string | null>(null);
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
  const tiles: HoldTile[] = [{
    key: "hide-bar", icon: restoring ? "Eye" : "EyeOff",
    label: restoring ? t("notes.showStatusBar", { defaultValue: "Show status bar" }) : bar === "status" ? t("notes.hideStatusBar", { defaultValue: "Hide status bar" }) : t("stories.activity.hideBar", { defaultValue: "Hide activity bar" }),
    onPress: run(() => setActivityBarHidden(!restoring, bar)), secondary: true,
  }];
  // Always offers the look the row does not have right now.
  if (bar === "activity") tiles.push({
    key: "expand", icon: compact ? "Maximize2" : "Minimize2", secondary: true,
    label: compact ? t("stories.activity.expand", { defaultValue: "Expand activity info" }) : t("stories.activity.compact", { defaultValue: "Compact activity bar" }),
    onPress: run(() => setActivityView(compact ? "full" : "faces")),
  });
  // Only faces wear their tag on the picture; full pills say it in words.
  if (bar === "activity" && compact) tiles.push({
    key: "tags", icon: "Tag", secondary: true,
    label: tagsHidden ? t("stories.activity.showTags", { defaultValue: "Show tags" }) : t("stories.activity.hideTags", { defaultValue: "Hide tags" }),
    onPress: run(() => setActivityTagsHidden(!tagsHidden)),
  });

  if (target) {
    const other = target.kind === "activity";
    const story = target.kind === "story";
    const stage = target.kind === "stage";
    const status = target.kind === "status";
    tiles.push({
      key: "hide-item", icon: "EyeOff", secondary: true,
      label: other ? t("notes.hide", { defaultValue: "Hide" }) : status ? t("notes.hideStatus", { defaultValue: "Hide status" }) : story ? t("stories.activity.hideStory", { defaultValue: "Hide story" }) : t("stories.activity.hideLive", { defaultValue: "Hide live" }),
      onPress: run(() => {
        setActivityItemsHidden(target.ids, true);
        toastSuccess(other ? t("leaderboard.hidden", { defaultValue: "Hidden" }) : status ? t("notes.statusHidden", { defaultValue: "Status hidden" }) : story ? t("stories.activity.storyHidden", { defaultValue: "Story hidden" }) : t("stories.activity.liveHidden", { defaultValue: "Live hidden" }), {
          actionLabel: t("common.undo", { defaultValue: "Undo" }), onActionPress: () => setActivityItemsHidden(target.ids, false),
        });
      }),
    }, target.add ? {
      key: "add", icon: "Plus", secondary: true,
      label: t("stories.addMoment", { defaultValue: "Add a story" }),
      onPress: run(target.add),
    } : {
      key: "open", icon: status ? "MessageCircle" : stage ? "Mic" : "Play", secondary: true,
      label: other ? t("moderationPage.open", { defaultValue: "Open" }) : status ? t("notes.viewStatus", { defaultValue: "View status" }) : stage ? t("stories.activity.join", { defaultValue: "Join" }) : story ? t("stories.activity.watchStory", { defaultValue: "Watch story" }) : t("stories.activity.watchLive", { defaultValue: "Watch live" }),
      onPress: run(target.open),
    });
  }

  const creator = target?.creator;
  if (creator && creator.toLowerCase() !== me) {
    const block = run(() => {
      requireAuth(() => {
        void blockUser(creator).then(result => {
          if (!result.status) throw new Error();
          void queryClient.invalidateQueries({ queryKey: ["story-shelf"] });
          onModerated?.();
          toastSuccess(t("stories.activity.creatorBlocked", { defaultValue: "Creator blocked" }));
        }).catch(() => toastError(t("common.tryAgain", { defaultValue: "Try again" })));
      });
    });
    tiles.push({
      key: "mute", icon: "VolumeX", secondary: true,
      label: t("hidePerson.menu"),
      onPress: run(() => requireAuth(() => setHiding(creator))),
    }, {
      key: "block", icon: "Ban", secondary: true, destructive: true,
      label: t("postOptions.blockCreator", { defaultValue: "Block creator" }),
      onPress: block,
    });
  }

  return (
    <>
      <HoldSheet visible={visible} onClose={onClose} onDismiss={onDismiss} layout={null} reactions={null} tiles={tiles} />
      <HidePersonSheet person={hiding ? { address: hiding } : null} onClose={() => setHiding(null)}
        onChange={change => { if (change.theirStories === false || change.theirPosts === false) onModerated?.(); }} />
    </>
  );
}
