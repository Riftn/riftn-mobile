import React from "react";
import { useGuestRoom } from "../../libs/guest-room";

/** Being a guest on a live, over the whole app. Nothing loads until there is a room. */
export default function GuestRoomHost() {
  const entry = useGuestRoom();
  if (!entry) return null;
  // Loaded late: opening the app must not load the call engine (see hooks/useCall).
  const Room = (require("./GuestRoom") as typeof import("./GuestRoom")).default;
  return <Room key={entry.roomId} entry={entry} />;
}
