/**
 * A gift sent to a post. It climbs out of the post's tip button and drops into
 * the diamond's place, where it stays: the count beside it goes up as it lands.
 *
 * Only the sender sees the flight. Which gift each post got is kept on this
 * phone, so the button still wears it the next time the post is on screen. The
 * flight is drawn by PostGiftHost, over the whole app.
 */
import { useSyncExternalStore } from "react";
import { GIFT_TIERS, type TipTierKey } from "../config/gift-tiers";
import { DHB_PRELISTING_USD } from "./subscription-pricing";
import { storage } from "./storage";

const ART = "https://riftn.com/gift-show";

/** The piece of each big gift's show that stands for it on its own. The small ones have a picture by their own name. */
const PIECE: Partial<Record<TipTierKey, string>> = {
  heart: "heart", chocolate: "box", bouquet: "bouquet", crown: "crown", champagne: "bottle", magicRing: "ring", spartans: "helmet",
  supercar: "car", party: "popper", smokeOut: "donut", moon: "moon", iceOut: "diamond", nice: "lips", gold10: "bars", ultimate: "trophy",
};

/** A gift on its own, on a clear background. The same pictures as on riftn.com. */
export const giftPicture = (key: TipTierKey): string =>
  key === "applesauce" ? `${ART}/clear/applesauce.png?v=2` : PIECE[key] ? `${ART}/art/${PIECE[key]}.webp?v=4` : `${ART}/small/${key}.webp?v=6`;

const STORE = "post-gifts";
const MOST_KEPT = 300;
let kept: Map<string, TipTierKey> | null = null;
const listeners = new Set<() => void>();

function gifts(): Map<string, TipTierKey> {
  if (kept) return kept;
  kept = new Map();
  try {
    const saved: unknown = JSON.parse(storage.getString(STORE) ?? "[]");
    if (Array.isArray(saved)) {
      for (const [id, key] of saved) if (GIFT_TIERS.some((tier) => tier.key === key)) kept.set(String(id), key);
    }
  } catch { /* nothing readable kept */ }
  return kept;
}

/** The gift now sits where the post's diamond was. */
export function wearPostGift(postId: string, key: TipTierKey): void {
  const all = gifts();
  all.delete(postId);
  all.set(postId, key);
  while (all.size > MOST_KEPT) all.delete(all.keys().next().value as string);
  try { storage.set(STORE, JSON.stringify(Array.from(all))); } catch { /* it still shows until the app closes */ }
  listeners.forEach((tell) => tell());
}

const subscribe = (tell: () => void) => { listeners.add(tell); return () => { listeners.delete(tell); }; };

/** A Public Chat line has a diamond too. Its place is kept apart from the posts'. */
export const chatLineGem = (messageId: string): string => `chat:${messageId}`;

/** A story's diamond, kept apart from the posts' the same way. */
export const storyGem = (storyId: string): string => `story:${storyId}`;

/** A person's picture on their profile, where a gift sent from the profile lands. */
export const profileGem = (address: string): string => `profile:${address.toLowerCase()}`;

/** A private tip's place, kept apart the same way. */
export const dmTipGem = (messageId: string): string => `dm:${messageId}`;

/** What a private tip weighs in tokens. One paid in dollars is worth what they buy. */
export const dmTipSize = (amount: number, symbol?: string | null): number =>
  symbol === "USDC" || symbol === "USDT" ? Math.round(Number(amount) / DHB_PRELISTING_USD) : Number(amount);

/** A tip older than this has been seen: it doesn't fly again. */
const DM_TIP_NEW_MS = 60_000;
const dmFlights = new Map<string, number>();
/** Takes the one flight a private tip gets. The line can be drawn again under a new id as the tip settles. */
export function takeDmTipFlight(conversationId: string, amount: number, createdAt: string): boolean {
  const now = Date.now();
  const sent = new Date(createdAt).getTime();
  if (!(now - sent < DM_TIP_NEW_MS)) return false;
  const key = `${conversationId}:${Number(amount)}`;
  const last = dmFlights.get(key);
  // Our clock and the server's can differ by a few seconds.
  if (last != null && sent <= last + 5_000) return false;
  dmFlights.set(key, Math.max(now, sent));
  return true;
}

let inAir = "";
/** A gift is on its way to this diamond. A story waits for it to land. */
export function useGiftInAir(gemId: string): boolean {
  return useSyncExternalStore(subscribe, () => inAir === gemId);
}

/** The last gift this person sent to a post from this phone. */
export function usePostGift(postId?: string | number | null): TipTierKey | undefined {
  const id = postId == null ? "" : String(postId);
  return useSyncExternalStore(subscribe, () => gifts().get(id));
}

export type GemBox = { x: number; y: number; width: number; height: number };
/** Where a diamond is in the window now, or null when it can't be told. */
export type GemMeasure = () => Promise<GemBox | null>;
type Gem = { measure: GemMeasure; light: boolean };

const gems = new Map<string, Gem[]>();

/** A post's diamond joins as a place its gift can land. Returns the leave. */
export function openPostGem(postId: string, gem: Gem): () => void {
  gems.set(postId, [...(gems.get(postId) ?? []), gem]);
  return () => {
    const left = (gems.get(postId) ?? []).filter((g) => g !== gem);
    if (left.length) gems.set(postId, left);
    else gems.delete(postId);
  };
}

/** Wraps a view's own measuring, which never answers for a view that has gone. */
export function measureGem(view: () => { measureInWindow?: (done: (x: number, y: number, w: number, h: number) => void) => void } | null, within?: (box: GemBox) => GemBox): GemMeasure {
  return () => new Promise((resolve) => {
    const late = setTimeout(() => resolve(null), 150);
    const node = view();
    if (!node?.measureInWindow) { clearTimeout(late); return resolve(null); }
    node.measureInWindow((x, y, width, height) => {
      clearTimeout(late);
      if (!(width > 0) || !(height > 0)) return resolve(null);
      const box = { x, y, width, height };
      resolve(within ? within(box) : box);
    });
  });
}

const inside = (box: GemBox | null, screen: { width: number; height: number }): box is GemBox =>
  !!box && box.x >= 0 && box.y >= 0 && box.x + box.width <= screen.width && box.y + box.height <= screen.height;

/** The diamond of this post that is on screen. The newest wins: an open post lies over its own card in the feed. */
export async function gemOnScreen(postId: string, screen: { width: number; height: number }): Promise<Gem | null> {
  const open = gems.get(postId) ?? [];
  const boxes = await Promise.all(open.map((gem) => gem.measure()));
  for (let i = open.length - 1; i >= 0; i--) if (inside(boxes[i], screen)) return open[i];
  return null;
}

export type PostGiftFlight = { key: TipTierKey; gem: Gem; onLand: () => void };
export type PostGiftStage = { warm: () => void; fly: (flight: PostGiftFlight) => void };
const stages: PostGiftStage[] = [];

export function onPostGift(stage: PostGiftStage): () => void {
  stages.push(stage);
  return () => {
    const at = stages.indexOf(stage);
    if (at >= 0) stages.splice(at, 1);
  };
}

/** A post's tip sheet is open: the flight's layer gets itself ready. */
export function postGiftComing(): void {
  stages[stages.length - 1]?.warm();
}

/** Flies the gift to its post. `onLand` always runs, once, with the gift already in the diamond's place. */
export function flyGiftToPost(postId: string, key: TipTierKey, gem: Gem, onLand: () => void): void {
  let landed = false;
  inAir = postId;
  listeners.forEach((tell) => tell());
  const land = () => {
    if (landed) return;
    landed = true;
    if (inAir === postId) inAir = "";
    // A private tip shows the gift its own amount bought: nothing to remember.
    if (postId.startsWith("dm:")) listeners.forEach((tell) => tell());
    else wearPostGift(postId, key);
    onLand();
  };
  const stage = stages[stages.length - 1];
  if (stage) stage.fly({ key, gem, onLand: land });
  else land();
}
