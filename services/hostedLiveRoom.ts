import { supabase, walletScopedClient } from "./supabase";
import type { GuestRoomSeat } from "./live-costream";

export type HostIdentity = { wallet: string; streamId: string; username?: string | null };
export type HostedRoom = { id: string; requests: boolean; seats: GuestRoomSeat[] };
export type GuestAction = "accept" | "decline" | "cancel" | "remove" | "mute" | "unmute";
export type Invitation = { address: string; username?: string | null };
export const GUEST_LIMIT = 3;

export type GuestOutput = {
  streamId: string;
  wallet: string;
  setGuests: (roomId: string | null, seats: readonly GuestRoomSeat[]) => void;
};

export function matchesOutput(host: HostIdentity, output: GuestOutput | null): output is GuestOutput {
  return !!host.streamId && !!host.wallet && !!output && output.streamId === host.streamId
    && output.wallet.toLowerCase() === host.wallet.toLowerCase();
}

const rooms = "live_costreams";
const guests = "live_costream_guests";
const fields = "id, accepting_requests";
const address = (value: string) => value.trim().toLowerCase();

export function seatChange(seat: GuestRoomSeat, action: GuestAction) {
  switch (action) {
    case "accept": return seat.status === "requested" ? { status: "accepted" } : null;
    case "decline": return seat.status === "requested" ? { status: "declined" } : null;
    case "cancel": return seat.status === "invited" ? { status: "removed" } : null;
    case "remove": return seat.status === "accepted" ? { status: "removed" } : null;
    case "mute": case "unmute":
      return seat.status === "accepted" && seat.muted !== (action === "mute")
        ? { muted: action === "mute" } : null;
  }
}

export function mayInvite(host: string, guest: string, seats: GuestRoomSeat[]) {
  const who = address(guest);
  if (!who || !host || who === address(host)) return false;
  if (seats.filter(s => s.status === "accepted").length >= GUEST_LIMIT) return false;
  const prior = seats.find(s => address(s.wallet) === who);
  return !prior || ["left", "removed", "declined"].includes(prior.status);
}

function requireChange(result: { data: unknown; error: unknown }) {
  if (result.error) throw result.error;
  if (!result.data) throw new Error("Seat or room changed");
}

export async function hostedRoom(host: HostIdentity, signal: AbortSignal): Promise<HostedRoom | null> {
  const { data: room, error } = await supabase.from(rooms).select(fields)
    .eq("host_wallet", address(host.wallet)).eq("host_stream_id", host.streamId)
    .eq("status", "active").abortSignal(signal).maybeSingle();
  if (error) throw error;
  if (!room) return null;
  const result = await supabase.from(guests).select("id, wallet, username, status, muted")
    .eq("costream_id", room.id).order("created_at", { ascending: true }).abortSignal(signal);
  if (result.error) throw result.error;
  return { id: room.id, requests: room.accepting_requests, seats: (result.data ?? []) as GuestRoomSeat[] };
}

// Opening the panel does not open the stream to requests. Only an explicit
// invitation or the requests switch creates a room. Never close another live.
export async function startRoom(host: HostIdentity, requests: boolean): Promise<string> {
  const wallet = address(host.wallet);
  if (!wallet || !host.streamId) throw new Error("No active host");
  const { data, error } = await walletScopedClient(wallet).from(rooms)
    .insert({ host_wallet: wallet, host_stream_id: host.streamId, host_username: host.username || null, accepting_requests: requests })
    .select("id").single();
  if (error || !data) throw error ?? new Error("Room unavailable");
  return data.id;
}

export async function changeRoom(host: HostIdentity, roomId: string, action: boolean | "close") {
  const wallet = address(host.wallet);
  const patch = action === "close" ? { status: "ended" } : { accepting_requests: action };
  const result = await walletScopedClient(wallet).from(rooms).update(patch)
    .eq("id", roomId).eq("host_wallet", wallet).eq("host_stream_id", host.streamId)
    .eq("status", "active").select("id").maybeSingle();
  if (action === "close" && !result.error) return;
  requireChange(result);
}

export async function inviteToLive(host: HostIdentity, room: HostedRoom, guest: Invitation) {
  if (!mayInvite(host.wallet, guest.address, room.seats)) throw new Error("Seat unavailable");
  const wallet = address(guest.address);
  const prior = room.seats.find(s => address(s.wallet) === wallet);
  const seats = walletScopedClient(address(host.wallet)).from(guests);
  const invite = { status: "invited", username: guest.username || null, stream_id: null };
  const result = prior
    ? await seats.update(invite).eq("costream_id", room.id).eq("id", prior.id)
      .eq("wallet", wallet).eq("status", prior.status).select("id").maybeSingle()
    : await seats.insert({ ...invite, costream_id: room.id, wallet }).select("id").single();
  requireChange(result);
}

// Compare the old status as well as the seat ID so an old accept cannot
// silently approve someone who cancelled while the host was reading.
export async function changeSeat(host: HostIdentity, room: HostedRoom, seatId: string, action: GuestAction) {
  const seat = room.seats.find(s => s.id === seatId);
  const patch = seat && seatChange(seat, action);
  if (!seat || !patch || (action === "accept" && room.seats.filter(s => s.status === "accepted").length >= GUEST_LIMIT)) {
    throw new Error("Seat unavailable");
  }
  const result = await walletScopedClient(address(host.wallet)).from(guests).update(patch)
    .eq("id", seatId).eq("costream_id", room.id).eq("status", seat.status)
    .eq("muted", seat.muted).select("id").maybeSingle();
  requireChange(result);
}
