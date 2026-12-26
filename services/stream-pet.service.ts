import { apiClient } from "../libs";
import { personName } from "../libs/person-name";

/**
 * Stream pets on the stream API, the app side of web's stream-pet.ts. A
 * creator hatches one in Live Studio; it eats a snack for every five minutes
 * they stream, grows with what it ate, falls asleep after a hungry day and
 * never dies. While they are live, viewers can buy it a snack with their
 * channel points. Once it hatched, the owner's requests still waiting on the
 * Requests board give it a snack a day each (up to 3 a day).
 */

export const PET_NAME_MAX = 20;
export const PET_COLORS = ["violet", "pink", "mint", "sky", "sun", "coral"] as const;
export type PetColor = (typeof PET_COLORS)[number];
export const PET_STAGES = ["egg", "baby", "kid", "teen", "grown", "legend"] as const;
export type PetStage = (typeof PET_STAGES)[number];
export type PetMood = "egg" | "happy" | "hungry" | "asleep";
/** What it grows into. The first pets are halo cats, the only ones that come in colours; the rest hatch from an egg of their own. */
export const PET_LOOKS = ["halo", "dragon", "serpent", "wolf"] as const;
export type PetLook = (typeof PET_LOOKS)[number];
export const FEED_COST_MIN = 10;
export const FEED_COST_MAX = 10_000;

/** Two colours for each pet colour: its swatch and its confetti. The same in every theme: the pet is the creator's. */
export const PET_PALETTE: Record<PetColor, { body: string; belly: string }> = {
  violet: { body: "#a391fc", belly: "#d9d0ff" },
  pink: { body: "#f39bff", belly: "#fbd6ff" },
  mint: { body: "#7fe3c4", belly: "#d2f8ec" },
  sky: { body: "#7fc8ff", belly: "#d4ecff" },
  sun: { body: "#ffd36f", belly: "#fff0c8" },
  coral: { body: "#ff8a7a", belly: "#ffd3cc" },
};

/** The same two colours for the pets that come in one colour. */
const LOOK_PALETTE: Record<Exclude<PetLook, "halo">, { body: string; belly: string }> = {
  dragon: { body: "#ff7a2f", belly: "#ffd08a" },
  serpent: { body: "#27b3d6", belly: "#b9f1ff" },
  wolf: { body: "#6d86ff", belly: "#ffe27a" },
};

export const petPalette = (pet: { look: PetLook; color: PetColor }) => (pet.look === "halo" ? PET_PALETTE[pet.color] : LOOK_PALETTE[pet.look]);

export interface StreamPet {
  owner: string;
  name: string;
  look: PetLook;
  color: PetColor;
  hatchedAt: string;
  stage: PetStage;
  stageIndex: number;
  food: number;
  streamFood: number;
  viewerFood: number;
  /** Snacks from the owner's waiting Requests board requests, all time and today (UTC). */
  requestFood: number;
  requestFoodToday: number;
  /** Snacks from the owner's Public Chat and group messages: all time, today (UTC) and the daily cap. */
  chatFood: number;
  chatFoodToday: number;
  chatSnacksPerDay: number;
  /** Treats other people gave it from chat, and snacks bought with StreamWich coins. */
  treatFood: number;
  coinFood: number;
  /** Big meals from the owner's first post of each day; whether today's post already fed it, and the meal size (0 from older servers). */
  postFood: number;
  postMealToday: boolean;
  postMealSnacks: number;
  /** Meals from tips and gifts on the owner's lives. */
  giftFood: number;
  /** The owner's waiting requests that can still feed it. */
  requestsWaiting: number;
  stageFood: number;
  nextStageFood: number | null;
  progress: number;
  mood: PetMood;
  lastFedAt: string | null;
  sleepsAt: string | null;
  streamingNow: boolean;
  streamedMinutes: number;
  showOnProfile: boolean;
  showOnStream: boolean;
  /** Drawn in the owner's OBS page too. */
  showInObs: boolean;
  feeding: { enabled: boolean; cost: number };
}

export interface PetFeeder {
  address: string;
  username?: string;
  displayName?: string;
  avatarImageUrl?: string;
  snacks?: number;
}

const body = (res: any) => res?.result ?? res?.data ?? res;
const num = (v: unknown, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
/** Older servers send no look; those pets are halo cats. */
const toLook = (v: unknown): PetLook => ((PET_LOOKS as readonly unknown[]).includes(v) ? (v as PetLook) : "halo");
const str = (v: unknown) => (typeof v === "string" && v ? v : null);

export function parsePet(raw: any): StreamPet | null {
  if (!raw || typeof raw !== "object" || !raw.owner) return null;
  const stage = (PET_STAGES as readonly string[]).includes(raw.stage) ? (raw.stage as PetStage) : "egg";
  const mood = (["egg", "happy", "hungry", "asleep"] as const).includes(raw.mood) ? (raw.mood as PetMood) : "happy";
  return {
    owner: String(raw.owner),
    name: String(raw.name || ""),
    look: toLook(raw.look),
    color: (PET_COLORS as readonly string[]).includes(raw.color) ? (raw.color as PetColor) : "violet",
    hatchedAt: String(raw.hatchedAt || ""),
    stage,
    stageIndex: num(raw.stageIndex),
    food: num(raw.food),
    streamFood: num(raw.streamFood),
    viewerFood: num(raw.viewerFood),
    requestFood: num(raw.requestFood),
    requestFoodToday: num(raw.requestFoodToday),
    chatFood: num(raw.chatFood),
    chatFoodToday: num(raw.chatFoodToday),
    chatSnacksPerDay: num(raw.chatSnacksPerDay, 10),
    treatFood: num(raw.treatFood),
    coinFood: num(raw.coinFood),
    postFood: num(raw.postFood),
    postMealToday: raw.postMealToday === true,
    postMealSnacks: num(raw.postMealSnacks),
    giftFood: num(raw.giftFood),
    requestsWaiting: num(raw.requestsWaiting),
    stageFood: num(raw.stageFood),
    nextStageFood: raw.nextStageFood == null ? null : num(raw.nextStageFood),
    progress: Math.min(1, Math.max(0, num(raw.progress))),
    mood,
    lastFedAt: str(raw.lastFedAt),
    sleepsAt: str(raw.sleepsAt),
    streamingNow: !!raw.streamingNow,
    streamedMinutes: num(raw.streamedMinutes),
    showOnProfile: raw.showOnProfile !== false,
    showOnStream: raw.showOnStream !== false,
    showInObs: raw.showInObs === true,
    feeding: { enabled: raw.feeding?.enabled !== false, cost: num(raw.feeding?.cost, 10) },
  };
}

export const parseFeeder = (r: any): PetFeeder => ({
  address: String(r?.address || ""),
  username: r?.username || undefined,
  displayName: r?.displayName || undefined,
  avatarImageUrl: r?.avatarImageUrl || undefined,
  snacks: r?.snacks == null ? undefined : num(r.snacks),
});

const parseFeeders = (rows: unknown): PetFeeder[] => (Array.isArray(rows) ? rows.map(parseFeeder) : []);

export const feederName = (f: PetFeeder) => personName(f);

export interface MyPet {
  pet: StreamPet | null;
  feeders: PetFeeder[];
  /** The eggs to pick from. Empty on an older server, which only hatches halo cats. */
  eggs: PetLook[];
}

export async function getMyPet(): Promise<MyPet> {
  const res = body(await apiClient.get<any>("/live-overlay/mine/pet", { isAuthRequired: true }));
  const eggs = Array.isArray(res?.eggs) ? PET_LOOKS.filter((look) => res.eggs.includes(look)) : [];
  return { pet: parsePet(res?.pet), feeders: parseFeeders(res?.feeders), eggs };
}

export async function hatchPet(pet: { name: string; look: PetLook; color: PetColor; showOnStream?: boolean }): Promise<StreamPet | null> {
  return parsePet(body(await apiClient.post<any>("/live-overlay/mine/pet/hatch", { showOnStream: false, ...pet }, { isAuthRequired: true }))?.pet);
}

export interface PetSettings {
  name?: string;
  /** A halo cat can become one of the egg pets, once. */
  look?: PetLook;
  color?: PetColor;
  showOnProfile?: boolean;
  showOnStream?: boolean;
  showInObs?: boolean;
  feeding?: { enabled?: boolean; cost?: number };
}

export async function saveMyPet(settings: PetSettings): Promise<StreamPet | null> {
  return parsePet(body(await apiClient.put<any>("/live-overlay/mine/pet", { ...settings }, { isAuthRequired: true }))?.pet);
}

/** A creator's pet for their profile; null when they have none or hid it. */
export async function getCreatorPet(creator: string): Promise<StreamPet | null> {
  if (!creator) return null;
  return parsePet(body(await apiClient.get<any>(`/live-overlay/creator/${encodeURIComponent(creator)}/pet`, { isAuthRequired: false }))?.pet);
}

export interface StreamPetState {
  pet: StreamPet | null;
  /** This viewer's first snack on this live, still to give. Signed out counts as still to give. */
  freeSnack: boolean;
  /** Who gave it the most in the last day. */
  topToday: PetFeeder[];
}

export interface PetUpdate {
  pet: StreamPet | null;
  /** Fed by someone: a snack, a treat from chat, or a meal from a tip or gift. */
  fed?: { by: PetFeeder; cost: number; kind: "snack" | "treat" | "meal"; snacks: number };
  grew?: { from: PetStage; to: PetStage };
  /** Sent along with a feed. */
  topToday?: PetFeeder[];
}

const isStage = (v: unknown): v is PetStage => (PET_STAGES as readonly unknown[]).includes(v);

/** The `stream.pet` event in a stream's room. */
export function parsePetUpdate(data: any): PetUpdate {
  const { fed, grew } = data ?? {};
  return {
    pet: parsePet(data?.pet),
    fed: fed?.by
      ? {
          by: parseFeeder(fed.by),
          cost: num(fed.cost),
          kind: fed.kind === "treat" || fed.kind === "meal" ? fed.kind : "snack",
          snacks: num(fed.snacks, 1),
        }
      : undefined,
    grew: isStage(grew?.from) && isStage(grew?.to) ? { from: grew.from, to: grew.to } : undefined,
    topToday: Array.isArray(data?.topToday) ? parseFeeders(data.topToday) : undefined,
  };
}

export async function getStreamPet(streamId: string, signedIn = false): Promise<StreamPetState> {
  if (!streamId) return { pet: null, freeSnack: false, topToday: [] };
  const res = body(await apiClient.get<any>(`/live-overlay/stream/${encodeURIComponent(streamId)}/pet`, { isAuthRequired: signedIn }));
  return { pet: parsePet(res?.pet), freeSnack: res?.freeSnack === true, topToday: parseFeeders(res?.topToday) };
}

export async function feedStreamPet(streamId: string): Promise<{ pet: StreamPet | null; balance: number; fedToday: number }> {
  const res = body(await apiClient.post<any>(`/live-overlay/stream/${encodeURIComponent(streamId)}/pet/feed`, {}, { isAuthRequired: true }));
  return { pet: parsePet(res?.pet), balance: num(res?.balance), fedToday: num(res?.fedToday) };
}

export function feedErrorKey(err: unknown): string {
  const message = String((err as any)?.response?.data?.message || (err as any)?.message || "");
  if (/not enough points/i.test(message)) return "streamPet.errors.notEnough";
  if (/while the stream is live/i.test(message)) return "streamPet.errors.notLive";
  if (/few seconds/i.test(message)) return "streamPet.errors.tooFast";
  if (/enough snacks/i.test(message)) return "streamPet.errors.daily";
  if (/feeding is off/i.test(message)) return "streamPet.errors.off";
  return "streamPet.errors.failed";
}

/** Hours left until it falls asleep, rounded up, never below one. */
export function hoursUntil(iso: string | null): number {
  if (!iso) return 0;
  return Math.max(1, Math.ceil((new Date(iso).getTime() - Date.now()) / 3_600_000));
}

export function petMoodKey(pet: StreamPet, own: boolean): { key: string; hours?: number } {
  if (pet.mood === "egg") return { key: own ? "streamPet.mood.eggOwn" : "streamPet.mood.egg" };
  if (pet.streamingNow) return { key: "streamPet.mood.streaming" };
  if (pet.mood === "asleep") return { key: own ? "streamPet.mood.asleepOwn" : "streamPet.mood.asleep" };
  if (pet.mood === "hungry") return { key: "streamPet.mood.hungry", hours: hoursUntil(pet.sleepsAt) };
  return { key: "streamPet.mood.happy" };
}

/** What the owner's waiting Requests board requests fed it today. Null when there is nothing to say. */
export function petRequestKey(pet: StreamPet, own: boolean): { key: string; count?: number } | null {
  if (pet.requestFoodToday > 0) return { key: "streamPet.requestsToday", count: pet.requestFoodToday };
  if (own && pet.mood !== "egg" && pet.requestsWaiting > 0) return { key: "streamPet.requestsTomorrow" };
  return null;
}

/** The owner's first post of the day is a big meal. Null when there is nothing to say. */
export function petPostKey(pet: StreamPet, own: boolean): { key: string; fed: boolean } | null {
  if (pet.postMealToday) return { key: own ? "streamPet.postFedOwn" : "streamPet.postFed", fed: true };
  if (own && pet.postMealSnacks > 0) return { key: "streamPet.postHint", fed: false };
  return null;
}

// ─── Pets by names in chat ────────────────────────────────────────────────────

/** What a pet drawn by someone's name in Public Chat or a group needs. */
export interface ChatPet {
  owner: string;
  name: string;
  look: PetLook;
  color: PetColor;
  stage: PetStage;
  mood: PetMood;
  food: number;
  progress: number;
  nextStageFood: number | null;
  /** You already gave it today's treat (always true on your own pet). */
  treatedToday: boolean;
  mine: boolean;
}

function parseChatPet(raw: any): ChatPet | null {
  if (!raw || typeof raw !== "object" || !raw.owner) return null;
  const stage = (PET_STAGES as readonly string[]).includes(raw.stage) ? (raw.stage as PetStage) : "baby";
  const mood = (["egg", "happy", "hungry", "asleep"] as const).includes(raw.mood) ? (raw.mood as PetMood) : "happy";
  return {
    owner: String(raw.owner).toLowerCase(),
    name: String(raw.name || ""),
    look: toLook(raw.look),
    color: (PET_COLORS as readonly string[]).includes(raw.color) ? (raw.color as PetColor) : "violet",
    stage,
    mood,
    food: num(raw.food),
    progress: Math.min(1, Math.max(0, num(raw.progress))),
    nextStageFood: raw.nextStageFood == null ? null : num(raw.nextStageFood),
    treatedToday: !!raw.treatedToday,
    mine: !!raw.mine,
  };
}

/**
 * One shared store for every pet drawn by a name in chat. Names ask for their
 * pet as they render; asks made within a moment go out as one request, and
 * answers (including "no pet") are kept for two minutes.
 */
const CHAT_PET_TTL = 2 * 60 * 1000;
const chatPetCache = new Map<string, { at: number; pet: ChatPet | null }>();
const chatPetWanted = new Set<string>();
const chatPetListeners = new Set<() => void>();
let chatPetTimer: ReturnType<typeof setTimeout> | null = null;
let chatPetSignedIn = false;

function emitChatPets() {
  for (const listener of chatPetListeners) listener();
}

async function flushChatPets() {
  chatPetTimer = null;
  const batch = [...chatPetWanted].slice(0, 60);
  for (const a of batch) chatPetWanted.delete(a);
  if (!batch.length) return;
  try {
    const res = body(
      await apiClient.get<any>(`/live-overlay/pets?addresses=${encodeURIComponent(batch.join(","))}`, { isAuthRequired: chatPetSignedIn }),
    );
    const now = Date.now();
    const pets = res?.pets && typeof res.pets === "object" ? res.pets : {};
    for (const a of batch) chatPetCache.set(a, { at: now, pet: parseChatPet(pets[a]) });
  } catch {
    for (const a of batch) chatPetCache.set(a, { at: Date.now() - CHAT_PET_TTL + 30_000, pet: chatPetCache.get(a)?.pet ?? null });
  }
  emitChatPets();
  if (chatPetWanted.size) chatPetTimer = setTimeout(() => void flushChatPets(), 80);
}

/** Ask for an address's pet; drawn when the batch answers. */
export function requestChatPet(address: string, signedIn: boolean) {
  const a = String(address || "").toLowerCase();
  if (!/^0x[0-9a-f]{40}$/.test(a)) return;
  const hit = chatPetCache.get(a);
  if (hit && Date.now() - hit.at < CHAT_PET_TTL) return;
  if (chatPetWanted.has(a)) return;
  if (signedIn) chatPetSignedIn = true;
  chatPetWanted.add(a);
  if (!chatPetTimer) chatPetTimer = setTimeout(() => void flushChatPets(), 80);
}

export const readChatPet = (address: string): ChatPet | null => chatPetCache.get(String(address || "").toLowerCase())?.pet ?? null;

export function subscribeChatPets(listener: () => void) {
  chatPetListeners.add(listener);
  return () => {
    chatPetListeners.delete(listener);
  };
}

/** Give a pet its treat for today (once a day each, never your own). */
export async function treatChatPet(owner: string): Promise<ChatPet | null> {
  const res = body(await apiClient.post<any>(`/live-overlay/creator/${encodeURIComponent(owner)}/pet/treat`, {}, { isAuthRequired: true }));
  const pet = parseChatPet(res?.pet);
  if (pet) {
    chatPetCache.set(pet.owner, { at: Date.now(), pet });
    emitChatPets();
  }
  return pet;
}

/**
 * You sent a message in a community group chat: a snack for your pet (one a
 * minute, 10 a day, counted by the server). Public Chat and DM groups are
 * counted on the server already. Never throws.
 */
export function chatPetSnackPing(): void {
  apiClient.post<any>("/live-overlay/pet/chat-snack", {}, { isAuthRequired: true }).catch(() => undefined);
}
