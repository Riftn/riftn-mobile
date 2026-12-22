/**
 * The Moments viewer's page (ScreenNames.StoryViewer). StoriesHost opens and
 * closes it with the Moments store; this draws the open Moments, and holds
 * them where they are while a post opened from one is on top. Back from that
 * post shows the viewer again at once and the Moment carries on.
 */
import React, { useEffect, useRef } from "react";
import { Platform } from "react-native";
import { useIsFocused } from "@react-navigation/native";
import { useSnapshot } from "valtio";
import { closeStoryViewer, storiesState } from "../../store/stories.store";
import type { ShelfEntry } from "../../services/stories.service";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { visualActivity } from "../../libs/visualActivity";
import SentGiftHost from "../Tip/SentGiftHost";
import StoryViewer from "./StoryViewer";

/**
 * iPhone: the profile is a window over the app, which UIKit turns down while
 * the viewer's page is up or still leaving.
 */
const IOS_PROFILE_AFTER_VIEWER_MS = 650;

export default function StoryViewerRoute() {
  const { viewer } = useSnapshot(storiesState);
  const focused = useIsFocused();
  const { showUserProfile } = useUserProfileSheet();
  // Closing fades the page out: the last Moments stay drawn (held) until it has gone.
  const last = useRef(viewer);
  if (viewer) last.current = viewer;
  const shown = viewer ?? last.current;

  // Feed videos wait while the viewer is in front; a post opened from it plays as usual.
  useEffect(() => {
    if (viewer) visualActivity.setStoryViewerOpen(focused);
  }, [viewer, focused]);

  const openProfile = (address: string) => {
    closeStoryViewer();
    const show = () => showUserProfile(address, { source: "moment" });
    if (Platform.OS === "ios") setTimeout(show, IOS_PROFILE_AFTER_VIEWER_MS);
    else show();
  };

  if (!shown) return null;
  return (
    <>
    <StoryViewer
      key={`${shown.entries[shown.index]?.items[0]?.id}-${shown.standalone}-${shown.resumeItem}-${shown.openComments}`}
      entries={shown.entries as ShelfEntry[]}
      index={shown.index}
      resumeItem={shown.resumeItem}
      openComments={shown.openComments}
      covered={!focused || !viewer}
      onOpenProfile={openProfile}
      onClose={closeStoryViewer}
    />
    {focused ? <SentGiftHost /> : null}
    </>
  );
}
