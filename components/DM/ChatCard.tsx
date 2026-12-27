import React, { createContext, memo, useContext } from "react";
import { StyleSheet, View } from "react-native";
import { useAppTheme } from "../../context/ThemeContext";
import { MINIMAL_HAIRLINE } from "../../theme/colors";
import { softAccent } from "../../theme/scrollerColors";
import { useAppPrefs } from "../../hooks/useAppPrefs";
import { avatarRadius } from "../../libs/avatar-shape";
import { PaneRow } from "../page/PageKit";
import { ColourfulChatCard, useColourful } from "./ColourfulChat";

/*
 * Messages: the clean list (picked 2026-11-24, replaces the glass cards).
 * Rows run edge to edge with a hairline between them that starts at the
 * text, round 52px photos, and a small dot in the theme colour on the left
 * edge when something is new. On a painted scene the rows share one pane.
 *
 * Written dark; System Light turns the greys around as it renders.
 */

/** Chat rows: 16px in, a 52px photo, 12px gap, so the text starts at 80. */
export const CHAT_ROW_INSET = 16;
export const CHAT_ROW_PHOTO = 52;
/** Photo corners: squared off like the buttons, not round. */
export const CHAT_ROW_RADIUS = avatarRadius(CHAT_ROW_PHOTO);
export const CHAT_ROW_TEXT_LEFT = CHAT_ROW_INSET + CHAT_ROW_PHOTO + 12;
export const CHAT_ROW_MIN_HEIGHT = 76;

/** The theme colour a lit bar, a ring or a selected tab takes. */
export function useChatCardAccent(): string {
  const { accent, skin, isLight, isMinimal } = useAppTheme();
  if (isLight || isMinimal || !skin) return "#FFFFFF";
  return softAccent(accent);
}

/** The last row of a pane has the pane's own edge, not a hairline on top of it. */
const LastOnPane = createContext(false);

/** True where the chats sit on a glass pane instead of the open page. */
export function useChatsOnPane(): boolean {
  const { skin } = useAppTheme();
  const colourful = useColourful();
  return skin?.material === "scene" && !colourful;
}

/** One row's share of the pane the whole list sits on; nothing on the open page. */
export function ChatRowPane({ first, last, children }: { first: boolean; last: boolean; children: React.ReactNode }) {
  if (!useChatsOnPane()) return <>{children}</>;
  return (
    <LastOnPane.Provider value={last}>
      <PaneRow first={first} last={last}>{children}</PaneRow>
    </LastOnPane.Provider>
  );
}

function ChatCardComponent({
  children,
  unread = false,
  checked = false,
  testID,
}: {
  children: React.ReactNode;
  unread?: boolean;
  checked?: boolean;
  testID?: string;
}) {
  const { isMinimal } = useAppTheme();
  const lastOnPane = useContext(LastOnPane);
  const accent = useChatCardAccent();
  const { messagesPills } = useAppPrefs();
  // Colourful: each chat is its own rounded glowing card (karincatraders' mocks).
  const colourful = useColourful();
  if (colourful) return <ColourfulChatCard unread={unread} checked={checked} testID={testID}>{children}</ColourfulChatCard>;
  // Pill look: the round count says it, no dot on the edge.
  if (messagesPills) unread = false;
  // The clean list (2026-11-24, phones): no card, a hairline that starts
  // where the text does, and a small dot on the left edge for something new.
  return (
    <View style={checked && { backgroundColor: "rgba(255,255,255,0.06)" }} testID={testID}>
      {children}
      {!lastOnPane && <View pointerEvents="none" style={[styles.line, isMinimal && { backgroundColor: MINIMAL_HAIRLINE }]} />}
      {unread ? (
        <View pointerEvents="none" testID="chat-card-unread" style={[styles.dot, { backgroundColor: accent }]} />
      ) : null}
    </View>
  );
}

export const ChatCard = memo(ChatCardComponent);

export type ChatListTab = "all" | "unread" | "groups" | "requests";

/** The gap around what stands above the chats, and the side room of the pane over them: the same 8 the chats' own panes keep. */
export function useChatListSpacing(): { gap: number; side: number } {
  const { skin } = useAppTheme();
  return skin?.material === "scene" ? { gap: 10, side: 8 } : { gap: 0, side: 0 };
}

const styles = StyleSheet.create({
  line: {
    position: "absolute",
    left: CHAT_ROW_TEXT_LEFT,
    right: 0,
    bottom: 0,
    height: StyleSheet.hairlineWidth,
    backgroundColor: "rgba(255,255,255,0.12)",
  },
  dot: {
    position: "absolute",
    left: 5,
    top: "50%",
    width: 7,
    height: 7,
    marginTop: -3.5,
    borderRadius: 4,
  },
});
