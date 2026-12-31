import {
  changeRoom, changeSeat, inviteToLive, matchesOutput, mayInvite, seatChange, startRoom,
  type HostedRoom,
} from "../../services/hostedLiveRoom";
import type { GuestRoomSeat } from "../../services/live-costream";
import { walletScopedClient } from "../../services/supabase";

jest.mock("../../services/supabase", () => ({ walletScopedClient: jest.fn() }));

const host = { wallet: "Host", streamId: "broadcast", username: "Host" };
const request: GuestRoomSeat = { id: "s1", wallet: "guest", status: "requested", muted: false, username: "Jules" };
const room: HostedRoom = { id: "r1", requests: true, seats: [request] };

function mockWriter() {
  const write = {
    from: jest.fn().mockReturnThis(),
    update: jest.fn().mockReturnThis(),
    insert: jest.fn().mockReturnThis(),
    eq: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    single: jest.fn().mockResolvedValue({ data: { id: "r1" }, error: null }),
    maybeSingle: jest.fn().mockResolvedValue({ data: { id: "s1" }, error: null }),
  };
  (walletScopedClient as jest.Mock).mockReturnValue(write);
  return write;
}

it("requires a publisher with guest output for this host and this broadcast", () => {
  const output = { streamId: host.streamId, wallet: "host", setGuests: jest.fn() };
  expect(matchesOutput(host, null)).toBe(false);
  expect(matchesOutput(host, { ...output, wallet: "guest" })).toBe(false);
  expect(matchesOutput(host, { ...output, streamId: "other" })).toBe(false);
  expect(matchesOutput(host, output)).toBe(true);
});

it("keeps an invitation private until the host opts into requests", async () => {
  const db = mockWriter();
  await startRoom(host, false);
  expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({
    host_wallet: "host", host_stream_id: "broadcast", accepting_requests: false,
  }));
  await inviteToLive(host, room, { address: "Other", username: "Kai" });
  expect(walletScopedClient).toHaveBeenCalledWith("host");
  expect(db.insert).toHaveBeenCalledWith(expect.objectContaining({
    costream_id: "r1", wallet: "other", status: "invited",
  }));
  await changeRoom(host, room.id, true);
  expect(db.update).toHaveBeenCalledWith({ accepting_requests: true });
  expect(db.eq).toHaveBeenCalledWith("host_stream_id", "broadcast");
  await changeRoom(host, room.id, "close");
  expect(db.update).toHaveBeenCalledWith({ status: "ended" });
});

it("does not replace a request with an invitation or invite the host", () => {
  expect(mayInvite("host", "HOST", [])).toBe(false);
  for (const status of ["requested", "invited", "accepted"] as const) {
    expect(mayInvite("host", "Guest", [{ ...request, status }])).toBe(false);
  }
  expect(mayInvite("host", "Guest", [{ ...request, status: "left" }])).toBe(true);
});

it("ignores outdated actions and cannot accept a withdrawn request", async () => {
  const db = mockWriter();
  await changeSeat(host, room, request.id, "accept");
  expect(db.update).toHaveBeenCalledWith({ status: "accepted" });
  expect(db.eq).toHaveBeenCalledWith("costream_id", room.id);
  expect(db.eq).toHaveBeenCalledWith("status", "requested");
  db.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
  await expect(changeSeat(host, room, request.id, "accept")).rejects.toThrow();
  expect(seatChange({ ...request, status: "left" }, "accept")).toBeNull();
  expect(seatChange({ ...request, status: "invited" }, "accept")).toBeNull();
  expect(seatChange(request, "decline")).toEqual({ status: "declined" });
  expect(seatChange({ ...request, status: "accepted" }, "mute")).toEqual({ muted: true });
  expect(seatChange({ ...request, status: "accepted", muted: true }, "unmute")).toEqual({ muted: false });
  expect(seatChange({ ...request, status: "invited" }, "cancel")).toEqual({ status: "removed" });
  expect(seatChange({ ...request, status: "accepted" }, "remove")).toEqual({ status: "removed" });
});

it("does not offer a fourth guest seat", async () => {
  const db = mockWriter();
  const seats = ["a", "b", "c"].map(wallet => ({ ...request, id: wallet, wallet, status: "accepted" as const }));
  expect(mayInvite("host", "d", seats)).toBe(false);
  await expect(changeSeat(host, { ...room, seats: [...seats, request] }, request.id, "accept")).rejects.toThrow();
  expect(db.update).not.toHaveBeenCalled();
});
