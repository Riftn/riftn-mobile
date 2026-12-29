import { RTCPeerConnection, type MediaStream, type MediaStreamTrack } from "react-native-webrtc";
import { fetchAgoraToken } from "../../services/supabase";
import { guestUid } from "../../libs/guest-link";
import { approvedGuests, MixedUplink, type MixEvent, type SendMix } from "../../services/liveMix";
import type { GuestOutput, HostIdentity } from "../../services/hostedLiveRoom";

export interface MixInputs {
  stream: MediaStream;
  video?: MediaStreamTrack;
  camera: boolean;
  mic: boolean;
}

export type LiveMix = {
  source: RTCPeerConnection;
  open: () => MixedUplink;
  stop: () => void;
};

async function offerSource(pc: RTCPeerConnection) {
  const offer = await pc.createOffer();
  await pc.setLocalDescription(offer);
  if (pc.iceGatheringState !== "complete") {
    await new Promise<void>(resolve => {
      // The native module defines this event property on the peer prototype.
      const events: RTCPeerConnection & { onicegatheringstatechange?: (() => void) | null } = pc;
      const finish = () => {
        clearTimeout(timer);
        events.onicegatheringstatechange = null;
        resolve();
      };
      const check = () => { if (pc.iceGatheringState === "complete") finish(); };
      const timer = setTimeout(finish, 4000);
      events.onicegatheringstatechange = check;
      check();
    });
  }
  const sdp = pc.localDescription?.sdp;
  if (!sdp?.includes("a=candidate:")) throw new Error("No local media route");
  return sdp;
}

// The input peer connects the phone's existing capture to the mixer on the
// same device. Never ask a relay for a route or open the microphone twice.
export function phoneMixController(
  host: HostIdentity,
  input: () => MixInputs,
  post: SendMix,
  select: (mix: LiveMix | null) => void,
  fail: () => void,
) {
  const uid = guestUid(host.wallet);
  let generation = 0;
  let active: LiveMix | null = null;
  let selected = false;
  let room: string | null = null;
  let uplink: MixedUplink | null = null;
  let number = 0;
  let stopped = false;
  let fingerprint = "";
  let pulse: ReturnType<typeof setTimeout> | null = null;
  let deadline: ReturnType<typeof setTimeout> | null = null;
  let latest: ReturnType<typeof approvedGuests> = [];

  const reset = () => {
    if (pulse) clearTimeout(pulse);
    if (deadline) clearTimeout(deadline);
    const previous = active;
    const wasSelected = selected;
    active = null;
    selected = false;
    room = null;
    fingerprint = "";
    uplink?.close();
    uplink = null;
    if (previous) post({ kind: "stop", generation });
    generation++;
    previous?.source.close();
    if (wasSelected) select(null);
  };
  const lost = () => {
    if (stopped || !room) return;
    reset();
    fail();
  };
  const watch = () => {
    if (pulse) clearTimeout(pulse);
    pulse = setTimeout(lost, 12000);
  };
  const grant = (id: string) => fetchAgoraToken("costream-" + id, "publisher", uid, host.wallet);
  const devices = () => {
    const { camera, mic } = input();
    return { camera, mic };
  };
  const start = async (id: string, version: number) => {
    const source = new RTCPeerConnection({ iceServers: [] });
    const send = (body: object) => { if (generation === version) post({ ...body, generation: version }); };
    active = {
      source,
      open() {
        uplink?.close();
        uplink = new MixedUplink(++number, send);
        return uplink;
      },
      stop: () => { if (version === generation) lost(); },
    };
    const { stream, video } = input();
    source.addTransceiver(video ?? stream.getVideoTracks()[0] ?? "video", { direction: "sendonly" });
    source.addTransceiver(stream.getAudioTracks()[0] ?? "audio", { direction: "sendonly" });
    deadline = setTimeout(lost, 30000);
    const [sdp, auth] = await Promise.all([offerSource(source), grant(id)]);
    if (stopped || version !== generation) return;
    send({
      kind: "start", uid, label: host.username ? "@" + host.username.replace(/^@/, "") : "",
      channel: "costream-" + id, token: auth.token, appId: auth.appId, sdp, seats: latest, ...devices(),
    });
    watch();
  };
  const output: GuestOutput = {
    wallet: host.wallet, streamId: host.streamId,
    setGuests(id, seats) {
      if (stopped) return;
      latest = approvedGuests(seats, guestUid, uid);
      if (!id || !latest.length) { if (active) reset(); return; }
      const next = JSON.stringify(latest);
      if (id === room && active) {
        if (next !== fingerprint) post({ kind: "seats", generation, seats: latest });
        fingerprint = next;
        return;
      }
      reset();
      room = id;
      fingerprint = next;
      const version = generation;
      void start(id, version).catch(() => { if (generation === version) lost(); });
    },
  };
  return {
    output,
    receive(event: MixEvent) {
      const version = generation;
      if (stopped || !active || event.generation !== version) return;
      switch (event.kind) {
        case "pulse": watch(); break;
        case "localAnswer":
          if (event.sdp) void active.source.setRemoteDescription({ type: "answer", sdp: event.sdp })
            .catch(() => { if (generation === version) lost(); });
          break;
        case "waiting":
          // A guest can stay in their lobby with both devices off.
          if (deadline) clearTimeout(deadline);
          break;
        case "prepared":
          if (!selected) {
            if (deadline) clearTimeout(deadline);
            selected = true;
            select(active);
          }
          break;
        case "renew":
          if (room) void grant(room).then(auth => {
            if (generation === version) post({ kind: "renew", generation, token: auth.token });
          }).catch(() => { if (generation === version) lost(); });
          break;
        case "lost": lost(); break;
        default: uplink?.receive(event);
      }
    },
    updateInputs() {
      if (!active) return;
      const { stream, video } = input();
      const version = generation;
      post({ kind: "devices", generation, ...devices() });
      // During warm-up the original publisher still owns its senders. A camera
      // swap during that interval must reach the mixer as well.
      for (const transceiver of active.source.getTransceivers()) {
        const sender = transceiver.sender;
        const kind = sender.track?.kind ?? transceiver.receiver.track?.kind;
        const next = kind === "video" ? video ?? stream.getVideoTracks()[0] : stream.getAudioTracks()[0];
        if (next && sender.track?.id !== next.id) void sender.replaceTrack(next)
          .catch(() => { if (version === generation) lost(); });
      }
    },
    close() { stopped = true; reset(); },
  };
}
