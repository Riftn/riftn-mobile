import type { GuestRoomSeat } from "./live-costream";
import { GUEST_LIMIT } from "./hostedLiveRoom";

export type MixSeat = { id: string; uid: number; label: string; muted: boolean };
export type SendMix = (message: object) => void;

export function approvedGuests(seats: readonly GuestRoomSeat[], uidFor: (wallet: string) => number, self: number): MixSeat[] {
  const ids = new Set([self]);
  const result: MixSeat[] = [];
  for (const seat of seats) {
    if (seat.status !== "accepted" || !seat.wallet.trim()) continue;
    const uid = uidFor(seat.wallet.toLowerCase());
    if (!uid || ids.has(uid)) continue;
    ids.add(uid);
    const name = seat.username?.trim().replace(/^@/, "");
    result.push({ id: seat.id, uid, label: name ? "@" + name : "", muted: seat.muted });
    if (result.length === GUEST_LIMIT) break;
  }
  return result;
}

export type MixEvent = {
  kind: string; version?: number; generation?: number; id?: number; sdp?: string;
  state?: string; framesPerSecond?: number; bytesSent?: number;
};

// An uplink belongs to one WHIP negotiation. Late answers and stats from a
// previous connection must never be applied to its replacement.
export class MixedUplink {
  connectionState = "new";
  onconnectionstatechange?: () => void;
  private report?: { type: "outbound-rtp"; kind: "video"; bytesSent: number; framesPerSecond?: number };
  private waiting?: { resolve: (sdp: string) => void; reject: (error: Error) => void };
  private timer?: ReturnType<typeof setTimeout>;
  constructor(readonly id: number, private send: SendMix) {}

  offer(iceServers: RTCIceServer[]) {
    return new Promise<string>((resolve, reject) => {
      this.waiting = { resolve, reject };
      this.timer = setTimeout(() => this.close(), 10000);
      this.send({ kind: "offer", id: this.id, iceServers });
    });
  }

  receive(event: MixEvent) {
    if (event.id !== this.id || this.connectionState === "closed") return;
    if (event.kind === "offer" && event.sdp?.startsWith("v=0")) {
      clearTimeout(this.timer);
      this.waiting?.resolve(event.sdp);
      this.waiting = undefined;
    }
    if (event.kind === "state" && event.state) {
      this.connectionState = event.state;
      this.onconnectionstatechange?.();
    }
    if (event.kind === "stats" && typeof event.bytesSent === "number") {
      this.report = { type: "outbound-rtp", kind: "video", bytesSent: event.bytesSent, framesPerSecond: event.framesPerSecond };
    }
  }

  async getStats() { return this.report ? [this.report] : []; }
  async setRemoteDescription({ sdp }: { type: "answer"; sdp: string }) {
    if (this.connectionState !== "closed") this.send({ kind: "answer", id: this.id, sdp });
  }
  close() {
    if (this.connectionState === "closed") return;
    this.connectionState = "closed";
    clearTimeout(this.timer);
    this.waiting?.reject(new Error("Mixed connection closed"));
    this.waiting = undefined;
    this.send({ kind: "close", id: this.id });
  }
}
