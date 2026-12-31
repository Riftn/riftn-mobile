/** Free poker tables (riftn-backend src/games/poker). The server deals and judges; these send taps and read the table. */
import env from '../config/env';
import { apiClient } from '../libs/api.client';
import type { HandName, PokerGame } from '../libs/poker/cards';
import type { Proof } from '../libs/poker/fair';
import type { TipVoiceClip } from '../libs/tipVoice';
import type { GamePlayer } from './games.service';

type Street = 'preflop' | 'flop' | 'turn' | 'river' | 'done';
/** What you may do on your turn. `minTo` and `maxTo` are totals for this street. */
interface Options { canCheck: boolean; call: number; canRaise: boolean; minTo: number; maxTo: number }
export type PokerFormat = 'open' | 'tournament';
export type PokerSticker = 'won' | 'bust' | 'takeThat' | 'bigMoney';

export interface PokerRoom {
  id: string; name: string; game: PokerGame; format: PokerFormat; small: number; big: number; reentries: number;
  badge: string | null; locked: boolean; status: 'waiting' | 'playing' | 'finished'; seated: number; seats: number; players: GamePlayer[];
}
export interface PokerRooms { rooms: PokerRoom[]; limit: number; mine: string | null; blinds: number[]; badges: string[] }

export interface PokerSeatView {
  seat: number; address: string | null; bot: boolean; name: string | null; username: string | null; avatarImageUrl: string | null;
  stack: number; away: boolean; entries: number; backUntil: number | null; place: number | null;
  playing: boolean; folded: boolean; allIn: boolean; bet: number;
  last: 'fold' | 'check' | 'call' | 'raise' | 'allIn' | 'small' | 'big' | null;
  won: number; best: HandName | null; cards: number[] | null;
}
export interface PokerHandView {
  number: number; street: Street; dealer: number; board: number[]; pot: number; pots: { amount: number; winners: number[] }[];
  turn: number; turnEndsAt: number | null; runOut: number; cards: number[]; best: HandName | null; options: Options | null;
}
export interface PokerLine { id: string; by: string; kind: 'text' | 'sticker' | 'voice'; text: string; seconds?: number; at: number; person?: GamePlayer }
export interface PokerTable {
  id: string; name: string; host: string; youHost: boolean; practice: boolean; game: PokerGame; format: PokerFormat;
  status: 'waiting' | 'playing' | 'finished' | 'closed'; reentries: number; badge: string | null; locked: boolean;
  small: number; big: number; nextBlinds: { small: number; at: number } | null; mySeat: number | null;
  seats: PokerSeatView[]; hand: PokerHandView | null; next: { root: string; sent: boolean; at: number | null };
  winner: GamePlayer | null; chat: PokerLine[]; turnSeconds: number; serverTime: number;
}
export interface PokerProof extends Proof { number: number; done: boolean }
export interface PokerCreate {
  name?: string; game?: PokerGame; format?: PokerFormat; small?: number; reentries?: number; badge?: string | null; password?: string; practice?: boolean;
}
export type PokerMove = { type: 'fold' | 'check' | 'call' } | { type: 'raise'; to: number };

const TABLES = '/games/poker/tables';
const at = (id: string, rest = '') => `${TABLES}/${encodeURIComponent(id)}${rest}`;
function unwrap<T>(response: any): T {
  if (response?.status === false) throw new Error(response.error || response.message);
  return (response?.result ?? response) as T;
}
const get = async <T,>(path: string, signedIn: boolean) => unwrap<T>(await apiClient.get(path, { isAuthRequired: signedIn }));
const post = async <T = { table: PokerTable }>(path: string, body: object = {}) => unwrap<T>(await apiClient.post(path, body, { isAuthRequired: true }));

export const pokerRooms = (signedIn: boolean) => get<PokerRooms>(TABLES, signedIn);
export const pokerCreate = (body: PokerCreate) => post(TABLES, body);
export const pokerGet = (id: string, signedIn: boolean) => get<{ table: PokerTable }>(at(id), signedIn);
export const pokerFair = (id: string, signedIn: boolean) => get<PokerProof>(at(id, '/fair'), signedIn);
export const pokerJoin = (id: string, body: { password?: string }) => post(at(id, '/join'), body);
export const pokerLeave = (id: string) => post<{ ok: boolean }>(at(id, '/leave'));
export const pokerStart = (id: string) => post(at(id, '/start'));
export const pokerBack = (id: string) => post(at(id, '/back'));
export const pokerRemove = (id: string, address: string) => post(at(id, '/remove'), { address });
export const pokerAct = (id: string, hand: number, move: PokerMove) => post(at(id, '/action'), { ...move, hand });
export const pokerNumber = (id: string, root: string, number: string) => post<{ used: boolean }>(at(id, '/number'), { root, number });
export const pokerSay = (id: string, line: { text: string } | { sticker: PokerSticker }) => post(at(id, '/say'), line);
export const pokerSayVoice = (id: string, clip: TipVoiceClip) => {
  const form = new FormData();
  form.append('voice', { uri: clip.uri, name: 'voice.m4a', type: clip.mimeType } as unknown as Blob);
  return post(at(id, '/say'), form);
};
export const pokerVoiceUrl = (line: string) => `${env.API_URL}/games/poker/voice/${encodeURIComponent(line)}`;

/** The country block answers with this status. */
export const pokerClosedHere = (error: unknown) => (error as { status?: number } | null)?.status === 451;
