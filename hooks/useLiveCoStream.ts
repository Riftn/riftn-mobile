import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { toastError, toastInfo, toastSuccess } from "../libs/toast";
import { openGuestRoom } from "../libs/guest-room";
import { changeLiveCoStreamRequest, getLiveCoStreamAction, type LiveCoStreamAction } from "../services/live-costream";

type Join = Extract<LiveCoStreamAction, { kind: "join" }>;

/** Rooms this phone has already been told about, so moving in and out of a live says it once. */
const announced = new Set<string>();
/** Seats already offered. The hand button still opens the room after "Not now". */
const offered = new Set<string>();

export function useLiveCoStream({
  streamId, owner, wallet, username, enabled, onSignIn,
}: {
  streamId: string | null;
  owner?: string | null;
  wallet: string;
  username?: string | null;
  enabled: boolean;
  onSignIn: () => void;
}) {
  const { t } = useTranslation();
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  const host = owner?.toLowerCase();
  const active = enabled && !!streamId && !!host && host !== wallet;
  const query = useQuery({
    queryKey: ["live-costream-action", streamId, host, wallet],
    queryFn: ({ signal }) => getLiveCoStreamAction(streamId!, host!, wallet, signal),
    enabled: active,
    staleTime: 2000,
    retry: false,
    refetchInterval: (current) => current.state.data?.kind === "cancel" ? 3000 : 15_000,
    refetchIntervalInBackground: false,
  });
  const action = active ? query.data : null;

  const enter = (join: Join) => {
    offered.add(join.seatId);
    openGuestRoom({ roomId: join.roomId, host: join.host, seatId: join.seatId, wallet, username, invited: join.invited });
  };

  // The host said yes, or asked first: the room opens here by itself. Nothing
  // is sent until the guest taps Go on screen.
  const asked = useRef<string | null>(null);
  useEffect(() => {
    if (action?.kind === "cancel") {
      asked.current = action.seatId;
      offered.delete(action.seatId);
    } else if (action?.kind === "join" && (action.invited || asked.current === action.seatId) && !offered.has(action.seatId)) {
      enter(action);
    } else if (action?.kind === "ask" && !announced.has(action.roomId)) {
      announced.add(action.roomId);
      if (!action.seat) toastInfo(t("liveViewer.guestSeatsOpen"), { description: t("liveViewer.guestSeatsOpenHint") });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [action]);

  if (!action) return null;

  const onPress = async () => {
    if (inFlight.current) return;
    if (!wallet) {
      onSignIn();
      return;
    }
    if (action.kind === "join") {
      enter(action);
      return;
    }
    inFlight.current = true;
    setBusy(true);
    try {
      const changed = await changeLiveCoStreamRequest(wallet, action, username);
      if (changed && action.kind === "ask") toastSuccess(t("liveViewer.coStreamRequested"));
    } catch {
      toastError(t("liveViewer.guestRequestFailed"));
    } finally {
      await query.refetch();
      inFlight.current = false;
      setBusy(false);
    }
  };

  const label = action.kind === "ask" ? t("liveViewer.coStreamAsk")
    : action.kind === "cancel" ? t("liveViewer.coStreamCancel") : t("liveViewer.guestGoOnScreen");
  const icon = action.kind === "ask" ? "Hand" : action.kind === "cancel" ? "X" : "Video";
  return { label, icon, busy, onPress } as const;
}
