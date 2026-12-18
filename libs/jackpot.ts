/**
 * The Christmas Jackpot (riftn.com/christmasjackpot, the Jackpot screen). API:
 * riftn-backend src/jackpot. Same as web src/lib/jackpot.ts: the server owns
 * the clock, the list and the draw; this file reads it, enters, and redoes the
 * published draw maths so anyone can check it.
 */
import * as Crypto from "expo-crypto";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiClient } from "./api.client";
import { collectPlayers } from "./useJackpotTree";
import { APP_TOKENS_QUERY_KEY } from "../hooks/useAppTokens";

export const JACKPOT_SLUG = "xmas-2026";
const BASE = `/jackpot/${JACKPOT_SLUG}`;

export interface JackpotPerson {
  address: string;
  username?: string | null;
  displayName?: string | null;
  avatar?: string | null;
  joinedAt?: string;
  index?: number;
}

export type JackpotStatusName = "open" | "locked" | "drawn" | "paid" | "closed" | "cancelled" | "refunded";

export interface JackpotNftArt {
  name: string;
  image: string;
}

export interface JackpotStatus {
  slug: string;
  title: string;
  status: JackpotStatusName;
  entry: string;
  pot: string;
  participants: number;
  drawAt: string;
  serverNow: string;
  commitment: string;
  lockedAt?: string;
  participantsHash?: string;
  drand: { chain: string; round?: number };
  watching: number;
  recent: JackpotPerson[];
  you?: {
    entered: boolean;
    joinedAt?: string;
    balance: string;
    canEnter: boolean;
    reason?: string;
    chance?: number;
    won: boolean;
  };
  result?: {
    winner: JackpotPerson;
    prize: string;
    winnerIndex: number;
    paid: boolean;
    paidAt?: string;
    payoutRef?: string;
    drawnAt?: string;
  };
  cancelled?: { at?: string; refunded: boolean };
  /** NFT prizes: a one-of-one for the winner, an "I was there" ornament for every player. */
  nfts?: { winner: JackpotNftArt; entry: JackpotNftArt };
}

export interface JackpotProof {
  slug: string;
  drawId: string;
  status: JackpotStatusName;
  drawAt: string;
  commitment: string;
  seed?: string;
  lockedAt?: string;
  participants?: string[];
  participantsHash?: string;
  drand: { chain: string; round?: number; randomness?: string; signature?: string; url?: string };
  finalHash?: string;
  winnerIndex?: number;
  winner?: string;
  prize?: string;
  payoutRef?: string;
}

/** Live state, with the gap between server time and ours so every phone counts down to the same second. */
export function useJackpotStatus(signedIn: boolean) {
  return useQuery({
    queryKey: ["jackpot", JACKPOT_SLUG, "status", signedIn],
    // The status carries its own `result` (the winner), so it is never unwrapped.
    queryFn: async () => {
      const sent = Date.now();
      const data = await apiClient.get<JackpotStatus>(BASE, { quiet: true });
      const rtt = Date.now() - sent;
      const offset = new Date(data.serverNow).getTime() + rtt / 2 - Date.now();
      return { ...data, offset };
    },
    refetchInterval: (query) => {
      const d = query.state.data as (JackpotStatus & { offset: number }) | undefined;
      if (!d) return 5000;
      if (d.status === "locked" || d.status === "drawn") return 2000;
      const left = new Date(d.drawAt).getTime() - (Date.now() + d.offset);
      if (d.status === "open" && left < 5 * 60_000) return 2000;
      return d.status === "open" ? 8000 : 30_000;
    },
    staleTime: 1000,
  });
}

export function useJackpotPeople(q: string) {
  return useQuery({
    queryKey: ["jackpot", JACKPOT_SLUG, "people", q],
    queryFn: () => collectPlayers(offset =>
      apiClient.get<{ total: number; people: JackpotPerson[] }>(`${BASE}/participants`, {
        quiet: true,
        params: { q: q || undefined, limit: 2000, offset },
      })),
    refetchInterval: 15_000,
    staleTime: 5000,
  });
}

export function useJackpotProof(enabled: boolean, status?: JackpotStatusName) {
  return useQuery({
    queryKey: ["jackpot", JACKPOT_SLUG, "proof", status],
    queryFn: () => apiClient.get<JackpotProof>(`${BASE}/proof`, { quiet: true }),
    enabled,
    staleTime: 10_000,
  });
}

export function useEnterJackpot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => apiClient.post<{ already: boolean; joinedAt: string }>(`${BASE}/enter`, {}),
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: ["jackpot", JACKPOT_SLUG] });
      void qc.invalidateQueries({ queryKey: [APP_TOKENS_QUERY_KEY] });
    },
  });
}

/** "1000" -> "1,000" (money stays exact). */
export function formatTokens(amount: string | number, lang = "en"): string {
  const n = Number(amount);
  if (!Number.isFinite(n)) return String(amount);
  try {
    return n.toLocaleString(lang, { maximumFractionDigits: 2 });
  } catch {
    return n.toLocaleString("en", { maximumFractionDigits: 2 });
  }
}

export function formatChance(chance: number): string {
  const pct = chance * 100;
  const digits = pct >= 10 ? 1 : pct >= 0.1 ? 2 : 4;
  return `${Number(pct.toFixed(digits))}%`;
}

const sha256Hex = (text: string) => Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, text);

/**
 * Redo the draw from the published numbers: the same steps the server ran
 * (riftn-backend src/jackpot/jackpot-draw.ts). True only when every step
 * matches what was published.
 */
export async function verifyJackpotProof(proof: JackpotProof): Promise<boolean> {
  const { seed, participants, participantsHash, drand, finalHash, winnerIndex, winner } = proof;
  if (!seed || !participants?.length || !drand.randomness || winnerIndex == null) return false;
  if ((await sha256Hex(seed)).toLowerCase() !== proof.commitment) return false;
  if ((await sha256Hex(participants.join("\n"))).toLowerCase() !== participantsHash) return false;
  const final = (await sha256Hex(`${seed}:${drand.randomness}:${participantsHash}`)).toLowerCase();
  if (final !== finalHash) return false;
  const index = Number(BigInt(`0x${final}`) % BigInt(participants.length));
  return index === winnerIndex && participants[index] === winner;
}

export interface JackpotFriend extends JackpotPerson {
  entered: boolean;
  invited: boolean;
}

/** Friends who follow you and you follow back, for the invite picker. */
export function useJackpotFriends(enabled: boolean) {
  return useQuery({
    queryKey: ["jackpot", JACKPOT_SLUG, "friends"],
    queryFn: () => apiClient.get<{ people: JackpotFriend[]; invitesLeft: number; max: number }>(`${BASE}/friends`, { quiet: true }),
    enabled,
    staleTime: 30_000,
  });
}

export function useInviteToJackpot() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (addresses: string[]) => apiClient.post<{ sent: number; invitesLeft: number }>(`${BASE}/invite`, { addresses }),
    onSettled: () => { void qc.invalidateQueries({ queryKey: ["jackpot", JACKPOT_SLUG, "friends"] }); },
  });
}
