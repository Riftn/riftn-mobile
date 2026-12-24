import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { closeGuestRoom, holdGuestLink, type GuestRoomEntry } from "../libs/guest-room";
import { joinGuestLink, type GuestLink, type GuestLinkState } from "../libs/guest-link";
import { createLogger } from "../libs/logger";
import { toastError, toastInfo } from "../libs/toast";
import { visualActivity } from "../libs/visualActivity";
import { answerGuestSeat, readGuestRoom, type GuestRoom } from "../services/live-costream";

const log = createLogger("GuestRoom");
const SEAT_POLL_MS = 3000;

/** The seat, the room around it, and the camera and microphone once on screen. */
export function useGuestRoomLink(entry: GuestRoomEntry) {
  const { t } = useTranslation();
  const queries = useQueryClient();
  const [room, setRoom] = useState<GuestRoom | null>(null);
  const [phase, setPhase] = useState<"lobby" | "joining" | "on">("lobby");
  const [wants, setWants] = useState({ mic: false, camera: false });
  const [link, setLink] = useState<GuestLinkState | null>(null);
  const [problem, setProblem] = useState<"microphone" | "camera" | null>(null);
  const linkRef = useRef<GuestLink | null>(null);
  const done = useRef(false);
  // Read through a ref: a language change must not restart anything.
  const tRef = useRef(t);
  tRef.current = t;

  /** Off the screen, once, whoever decided it. `seat` is what the guest's own row should say. */
  const finish = useCallback((seat: "left" | "declined" | null) => {
    if (done.current) return;
    done.current = true;
    linkRef.current?.leave();
    linkRef.current = null;
    // The live's own button must not go on offering a seat that is gone.
    const reread = () => queries.invalidateQueries({ queryKey: ["live-costream-action"] });
    if (seat) {
      answerGuestSeat(entry.wallet, entry.seatId, seat)
        .catch((error) => log.warn("Seat was not given back", error))
        .finally(reread);
    } else void reread();
    closeGuestRoom();
  }, [entry, queries]);

  // An invite stays an invite until it is taken; an approved seat is already ours.
  const taken = useRef(!entry.invited);
  const leave = useCallback(() => finish(taken.current ? "left" : "declined"), [finish]);

  useEffect(() => holdGuestLink(leave), [leave]);
  // Signed out, or the app tore the screen down.
  useEffect(() => () => leave(), [leave]);
  // The feed, the live underneath and other sound stay quiet meanwhile.
  useEffect(() => visualActivity.holdLivePublisher(), []);

  // Muted, removed, or the live is over.
  useEffect(() => {
    let checking = false;
    const check = async () => {
      if (checking || done.current) return;
      checking = true;
      let next: GuestRoom | null;
      try {
        next = await readGuestRoom(entry.roomId);
      } catch (error) {
        // Not an answer, so nothing changes. The next check asks again.
        log.warn("Seat check failed", error);
        return;
      } finally {
        checking = false;
      }
      if (done.current) return;
      if (!next?.active) {
        toastInfo(tRef.current("liveViewer.guestLiveEnded"));
        finish(null);
        return;
      }
      const seat = next.seats.find((other) => other.id === entry.seatId);
      if (!seat || (seat.status !== "accepted" && seat.status !== "invited")) {
        toastInfo(tRef.current("liveViewer.guestRemoved"));
        finish(null);
        return;
      }
      linkRef.current?.setHostMuted(seat.muted);
      setRoom(next);
    };
    void check();
    const timer = setInterval(() => void check(), SEAT_POLL_MS);
    return () => clearInterval(timer);
  }, [entry, finish]);

  const goOnScreen = async () => {
    if (phase !== "lobby") return;
    setPhase("joining");
    try {
      if (!taken.current) {
        // The seat comes first: the room only lets in people who hold one.
        await answerGuestSeat(entry.wallet, entry.seatId, "accepted", entry.username);
        taken.current = true;
        if (done.current) { answerGuestSeat(entry.wallet, entry.seatId, "left").catch(() => undefined); return; }
      }
      const joined = await joinGuestLink({
        roomId: entry.roomId, wallet: entry.wallet, mic: wants.mic, camera: wants.camera,
        onChange: setLink,
        onProblem: setProblem,
        onLost: () => { toastError(tRef.current("liveViewer.guestLost")); leave(); },
      }, () => done.current);
      if (!joined) return;
      if (done.current) { joined.leave(); return; }
      linkRef.current = joined;
      joined.setHostMuted(!!room?.seats.find((seat) => seat.id === entry.seatId)?.muted);
      setPhase("on");
    } catch (error) {
      log.warn("Could not go on screen", error);
      if (done.current) return;
      setPhase("lobby");
      toastError(tRef.current("liveViewer.guestJoinFailed"));
    }
  };

  const toggle = (kind: "mic" | "camera") => {
    setProblem(null);
    const on = !(link ?? wants)[kind];
    setWants((previous) => ({ ...previous, [kind]: on }));
    const current = linkRef.current;
    if (current) void (kind === "mic" ? current.setMic(on) : current.setCamera(on));
  };

  return {
    room, phase, link, problem,
    mic: (link ?? wants).mic,
    camera: (link ?? wants).camera,
    hostMuted: !!room?.seats.find((seat) => seat.id === entry.seatId)?.muted,
    goOnScreen, leave,
    toggleMic: () => toggle("mic"),
    toggleCamera: () => toggle("camera"),
    flip: () => linkRef.current?.flip(),
  };
}
