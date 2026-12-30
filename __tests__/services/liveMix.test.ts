import type { GuestRoomSeat } from "../../services/live-costream";
import { approvedGuests, MixedUplink } from "../../services/liveMix";
import { phoneMixController, type MixInputs } from "../../components/LiveProducer/phoneMixController";

jest.mock("../../services/supabase", () => ({
  fetchAgoraToken: jest.fn(async () => ({ appId: "room-app", token: "room-grant" })),
}));
jest.mock("../../libs/guest-link", () => ({ guestUid: (wallet: string) => Number(wallet) }));
jest.mock("react-native-webrtc", () => ({
  RTCPeerConnection: class {
    iceGatheringState = "complete";
    localDescription = { sdp: "v=0\r\na=candidate:local" };
    createOffer = async () => this.localDescription;
    addTransceiver = jest.fn();
    setLocalDescription = jest.fn();
    close = jest.fn();
  },
}));

const guest: GuestRoomSeat = { id: "guest", wallet: "2", username: "Nina", muted: false, status: "accepted" };
const input = () => ({
  stream: { getAudioTracks: () => [], getVideoTracks: () => [] },
  mic: false, camera: false,
} as unknown as MixInputs);

it("forwards only accepted guest IDs once and never includes the host", () => {
  const members: GuestRoomSeat[] = [
    { ...guest, status: "requested" }, { ...guest, status: "invited" },
    { ...guest, wallet: "1" }, guest, { ...guest, id: "duplicate" },
    { ...guest, wallet: "5", status: "removed" },
  ];
  expect(approvedGuests(members, Number, 1)).toEqual([
    { id: "guest", uid: 2, label: "@Nina", muted: false },
  ]);
});

it("keeps the solo sender until prepared, updates mute in place and hands back after the last seat", async () => {
  const send = jest.fn();
  const select = jest.fn();
  const fail = jest.fn();
  const link = phoneMixController({ wallet: "1", streamId: "a" }, input, send, select, fail);
  try {
    link.output.setGuests("r", [guest]);
    await new Promise(resolve => setTimeout(resolve, 0));
    const first = send.mock.calls[0][0];
    expect(first).toMatchObject({ kind: "start", channel: "costream-r", uid: 1 });
    expect(first).not.toHaveProperty("streamKey");
    expect(select).not.toHaveBeenCalled();
    const generation = first.generation;
    link.receive({ kind: "prepared", generation: generation - 1 });
    expect(select).not.toHaveBeenCalled();
    link.receive({ kind: "prepared", generation });
    expect(select).toHaveBeenCalledTimes(1);
    link.output.setGuests("r", [{ ...guest, muted: true }]);
    expect(send).toHaveBeenLastCalledWith(expect.objectContaining({
      kind: "seats", seats: [expect.objectContaining({ muted: true })],
    }));
    expect(select).toHaveBeenCalledTimes(1);
    link.output.setGuests("r", []);
    expect(select).toHaveBeenLastCalledWith(null);
    link.receive({ kind: "prepared", generation });
    expect(select).toHaveBeenCalledTimes(2);
    expect(fail).not.toHaveBeenCalled();
  } finally { link.close(); }
});

it("ignores superseded offers and never connects a retired WHIP session", async () => {
  const send = jest.fn();
  const peer = new MixedUplink(9, send);
  const offer = peer.offer([]);
  peer.receive({ kind: "offer", id: 8, sdp: "v=0 stale" });
  peer.receive({ kind: "offer", id: 9, sdp: "v=0 current" });
  await expect(offer).resolves.toBe("v=0 current");
  await peer.setRemoteDescription({ type: "answer", sdp: "answer" });
  expect(send).toHaveBeenCalledWith({ kind: "answer", id: 9, sdp: "answer" });
  peer.close();
  peer.receive({ kind: "state", id: 9, state: "connected" });
  expect(peer.connectionState).toBe("closed");
});
