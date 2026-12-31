/**
 * Receives what another app shared into Riftn (the phone's share menu, or a
 * "Share to Riftn" button on a website) and asks where it should go: a private chat, a group, Public Chat or a new post.
 * Picked people and groups are sent to from the sheet itself. A new post and
 * Public chat open with everything waiting in their box.
 */
import React, { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import { StackActions, type NavigationContainerRefWithCurrent } from "@react-navigation/native";
import { useTranslation } from "react-i18next";
import ShareToDmSheet, { type SharePick } from "../DM/ShareToDmSheet";
import { useShareTargets } from "./useShareTargets";
import { useAuthState, useUser } from "../../context/AuthContext";
import { ScreenNames } from "../../navigation/ScreenNames";
import { closeProfileSheetForLink } from "../../libs/deeplink.events";
import { personName } from "../../libs/person-name";
import { addShareLinkListener, groupCanTake, handOverShare, readSharedIn, takeShareLink, type SharedIn } from "../../libs/shared-in";
import { toastError, toastInfo } from "../../libs/toast";
import {
  addSharedListener,
  addSharedPhotoListener,
  addSharedVideoListener,
  discardShared,
  takeShared,
  takeSharedPhoto,
  takeSharedVideo,
} from "../../modules/media-bridge";

/** Whatever this build can receive, or "error" when the phone could not hand the file over. */
function receive(): SharedIn | "error" | null {
  const link = takeShareLink();
  if (link) return link;
  const shared = takeShared();
  if (shared) return shared.error ? "error" : readSharedIn(shared);
  const photo = takeSharedPhoto();
  if (photo?.kind === "error") return "error";
  if (photo) return readSharedIn({ id: photo.id, files: [{ uri: photo.uri, mimeType: photo.mimeType || "image/jpeg" }] });
  const video = takeSharedVideo();
  if (video?.kind === "error") return "error";
  if (video) {
    return readSharedIn({
      id: video.id,
      files: [{ uri: video.uri, name: video.fileName, mimeType: video.mimeType || "video/mp4" }],
    });
  }
  return null;
}

/** The composer's params: photos, else one video, else one song, with the words. */
export function postParams(share: SharedIn) {
  const images = share.files.filter((f) => f.kind === "image");
  const video = share.files.find((f) => f.kind === "video");
  const audio = share.files.find((f) => f.kind === "audio");
  const words = share.text ? { initialText: share.text } : {};
  if (images.length || !(video || audio)) {
    return {
      sharedPhotoId: share.id,
      ...words,
      ...(images.length ? { images: images.map((f) => ({ uri: f.uri, mimeType: f.mimeType, width: 0, height: 0 })) } : {}),
    };
  }
  if (video) {
    return {
      sharedVideoId: share.id,
      ...words,
      video: { uri: video.uri, fileName: video.name, mimeType: video.mimeType, width: 0, height: 0 },
    };
  }
  return { sharedPhotoId: share.id, ...words, audio: { uri: audio!.uri, name: audio!.name, mimeType: audio!.mimeType } };
}

export default function SharedInHost({ navigationRef }: { navigationRef: NavigationContainerRefWithCurrent<any> }) {
  const { t } = useTranslation();
  const { isSignedIn, isBootLoading, needsUsername } = useAuthState();
  const user = useUser();
  const account = String(user?.walletAddress || user?.address || "").toLowerCase();
  useShareTargets(isSignedIn && !needsUsername ? account : "", String((user as any)?._id || (user as any)?.id || "") || undefined, isBootLoading);
  const [share, setShare] = useState<SharedIn | null>(null);
  const [open, setOpen] = useState(false);
  const [stackReady, setStackReady] = useState(false);

  const appStackKey = useCallback(() => {
    if (!navigationRef.isReady()) return undefined;
    const root = navigationRef.getRootState();
    const app = root?.routes[root.index];
    return app?.name === ScreenNames.App ? app.state?.key : undefined;
  }, [navigationRef]);

  useEffect(() => {
    const check = () => setStackReady(!!appStackKey());
    check();
    return navigationRef.addListener("state", check);
  }, [navigationRef, appStackKey]);

  useEffect(() => {
    const look = () => {
      if (AppState.currentState !== "active") return;
      const got = receive();
      if (got === "error") toastError(t("reactionInfo.fileError"));
      else if (got) {
        setOpen(false);
        setShare(got);
      }
    };
    const subs = [
      addShareLinkListener(look),
      addSharedListener(look),
      addSharedPhotoListener(look),
      addSharedVideoListener(look),
      AppState.addEventListener("change", look),
    ];
    look();
    return () => subs.forEach((s) => s?.remove());
  }, [t]);

  const go = useCallback(
    (name: string, params: Record<string, unknown>) => {
      const target = appStackKey();
      if (target) navigationRef.dispatch({ ...StackActions.push(name, params), target });
    },
    [navigationRef, appStackKey],
  );

  const deliver = useCallback(
    (item: SharedIn, pick: SharePick) => {
      setOpen(false);
      setShare(null);
      if (pick.to === "post") {
        go(ScreenNames.Upload, postParams(item));
        return;
      }
      const sharedIn = handOverShare(item);
      if (pick.to === "public") go(ScreenNames.LiveChat, { sharedIn, ...(item.text ? { sharedText: item.text } : {}) });
      else if (pick.to === "group") go(ScreenNames.CommunityDetail, { slug: pick.slug, tab: "chat", sharedIn });
      else if (pick.to === "chat") go(ScreenNames.Chat, { conversationId: pick.conversationId, sharedIn });
      else go(ScreenNames.Chat, { targetAddress: pick.address, targetUser: pick.person, title: personName(pick.person), sharedIn });
    },
    [go],
  );

  // A share that arrives signed out waits here until the person has signed in.
  const askedToSignIn = useRef<string | null>(null);
  useEffect(() => {
    if (!share || open || isBootLoading) return;
    if (!isSignedIn || needsUsername) {
      if (askedToSignIn.current !== share.id) {
        askedToSignIn.current = share.id;
        toastInfo(t("shareIn.signInFirst"));
      }
      return;
    }
    if (!stackReady || !account) return;
    closeProfileSheetForLink();
    const to = share.target;
    if (to && to.account.toLowerCase() === account && (to.kind === "dm" || groupCanTake(share))) {
      deliver(share, to.kind === "dm" ? { to: "chat", conversationId: to.id } : { to: "group", slug: to.id });
      return;
    }
    setOpen(true);
  }, [share, open, isBootLoading, isSignedIn, needsUsername, stackReady, account, deliver, t]);

  // Once a send has begun its chats read the copies, also for a later Retry.
  const inUse = useRef<string | null>(null);
  const close = useCallback(() => {
    if (share && inUse.current !== share.id) discardShared(share.id);
    setOpen(false);
    setShare(null);
  }, [share]);

  if (!share || !open) return null;
  return <ShareToDmSheet visible onClose={close} incoming={share} onSending={() => { inUse.current = share.id; }} onPick={(pick) => deliver(share, pick)} />;
}
