import { useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";

/**
 * Bubble colour for your own messages, chosen per chat and kept on this
 * device only (`riftn.chatBubbleColor.<chatId>`), plus one for every chat
 * (`riftn.chatBubbleColor.*`, Messages menu), as on web
 * (src/lib/chat-bubble-color.ts). A chat's own colour wins. Default keeps
 * the theme's bubble.
 */

export const CHAT_BUBBLE_BASE = ["violet", "blue", "teal", "green", "pink", "orange"] as const;
export type ChatBubbleBase = (typeof CHAT_BUBBLE_BASE)[number];
/** The same six in a pale shade. */
export const CHAT_BUBBLE_LIGHT = ["violet-light", "blue-light", "teal-light", "green-light", "pink-light", "orange-light"] as const;
export const CHAT_BUBBLE_COLORS = [...CHAT_BUBBLE_BASE, ...CHAT_BUBBLE_LIGHT] as const;
export type ChatBubbleColor = (typeof CHAT_BUBBLE_COLORS)[number];

export const CHAT_BUBBLE_HEX: Record<ChatBubbleColor, string> = {
  violet: "#7c3aed",
  blue: "#2563eb",
  teal: "#0f766e",
  green: "#15803d",
  pink: "#db2777",
  orange: "#c2410c",
  "violet-light": "#c4b5fd",
  "blue-light": "#93c5fd",
  "teal-light": "#5eead4",
  "green-light": "#86efac",
  "pink-light": "#f9a8d4",
  "orange-light": "#fdba74",
};

const PREFIX = "riftn.chatBubbleColor.";
/** The Messages menu choice for every chat. A chat's own colour still wins. */
export const ALL_CHATS_BUBBLE = "*";
/** Public Chat's own key; unset, it follows the every-chat colour. */
export const PUBLIC_CHAT_BUBBLE_ID = "global";
const cache = new Map<string, ChatBubbleColor | null>();
const listeners = new Set<() => void>();

function channel(hex: string, i: number) {
  const v = parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16) / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

/** White or near-black text, whichever reads better on the bubble. */
export function bubbleInk(hex: string): "#ffffff" | "#0b0b0c" {
  const l = 0.2126 * channel(hex, 0) + 0.7152 * channel(hex, 1) + 0.0722 * channel(hex, 2);
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.0539 ? "#ffffff" : "#0b0b0c";
}

function isColor(v: unknown): v is ChatBubbleColor {
  return typeof v === "string" && (CHAT_BUBBLE_COLORS as readonly string[]).includes(v);
}

export async function setChatBubbleColor(chatId: string, color: ChatBubbleColor | null): Promise<void> {
  cache.set(chatId, color);
  listeners.forEach((fn) => fn());
  try {
    if (color) await AsyncStorage.setItem(PREFIX + chatId, color);
    else await AsyncStorage.removeItem(PREFIX + chatId);
  } catch {
    /* the choice lasts until the app closes */
  }
}

/** The colour a chat shows: its own, else the all-chats one, else the theme's (null). */
export function useChatBubbleColor(chatId: string | null | undefined): ChatBubbleColor | null {
  const own = useOwnChatBubbleColor(chatId);
  const all = useOwnChatBubbleColor(chatId && chatId !== ALL_CHATS_BUBBLE ? ALL_CHATS_BUBBLE : null);
  return own ?? all;
}

/** For the picker: the colour set for exactly this id, so Default shows when it follows all chats. */
export function useOwnChatBubbleColor(chatId: string | null | undefined): ChatBubbleColor | null {
  const [color, setColor] = useState<ChatBubbleColor | null>(() => (chatId ? cache.get(chatId) ?? null : null));
  useEffect(() => {
    if (!chatId) {
      setColor(null);
      return;
    }
    let alive = true;
    const sync = () => alive && setColor(cache.get(chatId) ?? null);
    listeners.add(sync);
    if (cache.has(chatId)) sync();
    else {
      AsyncStorage.getItem(PREFIX + chatId)
        .then((v) => {
          if (!cache.has(chatId)) cache.set(chatId, isColor(v) ? v : null);
          sync();
        })
        .catch(() => {});
    }
    return () => {
      alive = false;
      listeners.delete(sync);
    };
  }, [chatId]);
  return color;
}

/** Public Chat's own-line look (components/LiveChat/LiveChatMessage.tsx), shared by private and community bubbles. */
export const GLOBAL_MINE_FILL = { backgroundColor: "rgba(244,244,245,0.08)", borderWidth: 1, borderColor: "rgba(244,244,245,0.10)" } as const;
export const GLOBAL_THEIRS_FILL = { borderWidth: 1, borderColor: "rgba(244,244,245,0.14)" } as const;
