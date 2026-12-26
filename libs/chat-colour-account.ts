import AsyncStorage from "@react-native-async-storage/async-storage";
import { apiClient } from "./api.client";
import { getAuthToken } from "./auth.utils";
import type { ChatBubbleColor } from "./chat-bubble-color";
import { parseChatColour, setMyChatColour } from "./chat-people-colours";

type Answer = { result?: { color?: unknown } };
const KEY = "riftn.chatBubbleColor.global";

/** Bring a colour picked on another device onto this phone. */
export async function loadMyChatColour(): Promise<void> {
  if (!(await getAuthToken())) return;
  const before = await AsyncStorage.getItem(KEY).catch(() => null);
  const res = await apiClient.get<Answer>("/livechat/my-color", { quiet: true }).catch(() => null);
  const saved = parseChatColour(res?.result?.color);
  // A pick made while this was loading wins.
  if (saved && saved !== before && (await AsyncStorage.getItem(KEY).catch(() => null)) === before) setMyChatColour(saved);
}

/** Show the pick at once and save it on the account, so everyone sees it. Signed out it stays on this phone. */
export async function pickMyChatColour(color: ChatBubbleColor | null): Promise<void> {
  setMyChatColour(color);
  if (!(await getAuthToken())) return;
  await apiClient.put<Answer>("/livechat/my-color", { color });
}
