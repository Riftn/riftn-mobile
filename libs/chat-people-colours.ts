import { useSyncExternalStore } from "react";
import {
  CHAT_BUBBLE_BASE,
  CHAT_BUBBLE_COLORS,
  CHAT_BUBBLE_HEX,
  PUBLIC_CHAT_BUBBLE_ID,
  setChatBubbleColor,
  type ChatBubbleBase,
  type ChatBubbleColor,
} from "./chat-bubble-color";

/**
 * Colours in Public Chat: everyone's name or bubbles in a colour of their own.
 * Twin of web's src/lib/chat-people-colours.ts. How you see it is a pref
 * (`chatPeopleColours`): Off, Names or Bubbles; with no pick, Colourful starts
 * on Bubbles and every other theme on Off. Someone's colour is the one they
 * picked (saved on their account), else one worked out from their address.
 */
export const CHAT_COLOUR_MODES = ["off", "names", "bubbles"] as const;
export type ChatColourMode = (typeof CHAT_COLOUR_MODES)[number];

export function isChatColourMode(v: unknown): v is ChatColourMode {
  return typeof v === "string" && (CHAT_COLOUR_MODES as readonly string[]).includes(v);
}

export function chatColourMode(pick: ChatColourMode | null, colourful: boolean): ChatColourMode {
  return pick ?? (colourful ? "bubbles" : "off");
}

export function parseChatColour(raw: unknown): ChatBubbleColor | null {
  return typeof raw === "string" && (CHAT_BUBBLE_COLORS as readonly string[]).includes(raw) ? (raw as ChatBubbleColor) : null;
}

/** The colour an address gets on its own. Must match web's. */
export function autoChatColour(address: string | null | undefined): ChatBubbleBase {
  let h = 0x811c9dc5;
  for (const ch of (address || "").toLowerCase()) h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  return CHAT_BUBBLE_BASE[((h ^ (h >>> 15)) >>> 0) % CHAT_BUBBLE_BASE.length];
}

/** What you picked since the app opened: your older lines still carry the colour before it. */
let minePicked: ChatBubbleColor | null | undefined;
const listeners = new Set<() => void>();

/** Pick your own colour (null: automatic). Shows at once; the caller saves it on the account. */
export function setMyChatColour(color: ChatBubbleColor | null): void {
  minePicked = color;
  void setChatBubbleColor(PUBLIC_CHAT_BUBBLE_ID, color);
  listeners.forEach((fn) => fn());
}

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const readPick = () => minePicked;

/** `undefined` until you pick one, `null` once you go back to automatic. */
export function useMyChatColourPick(): ChatBubbleColor | null | undefined {
  return useSyncExternalStore(subscribe, readPick, readPick);
}

/** The @assistant's own colour, the same everywhere. */
export const ASSISTANT_CHAT_COLOUR: ChatBubbleColor = "violet";

/**
 * The colour one line shows, from its sender's address and saved pick. Your
 * own lines pass `mine`: the pick just made wins, and one kept on this phone
 * fills in when the account has none.
 */
export function personChatColour(
  address: string | null | undefined,
  saved: unknown,
  mine?: { pick: ChatBubbleColor | null | undefined; onDevice: ChatBubbleColor | null } | null,
): ChatBubbleColor {
  if (mine?.pick) return mine.pick;
  if (mine?.pick === null) return autoChatColour(address);
  return parseChatColour(saved) ?? mine?.onDevice ?? autoChatColour(address);
}

export type ChatScene = "light" | "dark" | "colourful" | "picture";

/** `rgba()` of a hex, over an optional share of black. */
function shade(hex: string, alpha: number, black = 0): string {
  const part = (i: number) => Math.round(parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) * (1 - black));
  return `rgba(${part(0)},${part(1)},${part(2)},${alpha})`;
}

/** Fill and ring of a person's bubble, as styles/chat-people-colours.css has them on web. */
export function personBubble(color: ChatBubbleColor, scene: ChatScene): { fill: string; ring: string } {
  const pale = color.endsWith("-light");
  const strong = CHAT_BUBBLE_HEX[color.replace("-light", "") as ChatBubbleBase];
  const hex = CHAT_BUBBLE_HEX[color];
  if (scene === "light") return { fill: pale ? shade(hex, 0.38) : shade(strong, 0.13), ring: shade(strong, 0.34) };
  const ring = pale ? hex : shade(hex, scene === "dark" ? 0.85 : 0.75);
  if (scene === "picture") return { fill: shade(strong, 0.8, pale ? 0.2 : 0.28), ring };
  return { fill: shade(strong, scene === "colourful" ? 0.62 : 0.44), ring };
}

/** A person's name in their colour, readable on that background. */
export function personNameColour(color: ChatBubbleColor, scene: ChatScene): string {
  const base = color.replace("-light", "") as ChatBubbleBase;
  if (scene === "light") return shade(CHAT_BUBBLE_HEX[base], 1, 0.26);
  return CHAT_BUBBLE_HEX[`${base}-light` as ChatBubbleColor];
}
