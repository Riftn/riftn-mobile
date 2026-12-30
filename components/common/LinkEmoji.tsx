/**
 * Links as 🔗
 * ===========
 * The web shows a link inside a post, a comment or a chat line as a tappable
 * 🔗 (TranslatableText `renderTextWithLinks`), with the link's preview card
 * underneath saying where it goes. The app printed the whole address instead,
 * so the same post read differently on the two. This is the app's copy of that
 * rule, for every surface the web uses it on.
 *
 * DMs keep the written address on both (web `renderChatTextWithLinks`), so they
 * do not use this.
 *
 * A link written `<riftn.com>` is the author asking for the address as text
 * (web lib/link-display): it stays tappable, shown short, without brackets.
 */
import React from "react";
import { Platform, Text, type StyleProp, type TextStyle } from "react-native";
import { tokenizeChatText, type ChatTextToken } from "../../libs/chat-links";
import { openInApp } from "../../libs/links.utils";
import { Link as CutLinkIcon } from "../ui/cut-icons";
import { useOptionalIsLight } from "../../context/ThemeContext";
import { EnsNameText } from "./EnsNameText";

export const LINK_EMOJI = "🔗";

/**
 * The link mark in posts: the house link icon (white on dark, black on light)
 * in place of the 🔗 emoji. Sits inline in a line of text.
 */
export function LinkGlyph({ size = 15, inline = true }: { size?: number; inline?: boolean }) {
  const isLight = useOptionalIsLight();
  return (
    <CutLinkIcon
      size={size}
      color={isLight ? "hsla(0, 0%, 0%, 1)" : "hsla(0, 0%, 100%, 1)"}
      style={inline ? { transform: [{ translateY: Math.round(size * 0.18) }] } : undefined}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}

/** Web's abbreviateUrl: no protocol or www, long ones cut in the middle. */
export function abbreviateUrl(url: string, max = 36): string {
  const bare = url.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/$/, "");
  if (bare.length <= max) return bare;
  const head = Math.ceil((max - 1) * 0.6);
  return `${bare.slice(0, head)}…${bare.slice(bare.length - (max - 1 - head))}`;
}

interface LinkEmojiOptions {
  /** A link swallows the touch, so a hold on it still opens the message menu. */
  onLongPress?: () => void;
  /** Defaults to opening in the app (Riftn links open in place). */
  onOpen?: (url: string) => void;
  keyPrefix?: string;
  /** Style for a `<link>` written out as text. */
  textLinkStyle?: StyleProp<TextStyle>;
}

const UNDERLINE: TextStyle = { textDecorationLine: "underline" };

/**
 * iOS draws an icon that sits inside a line of text at the wrong place once the
 * text is cut short ("see more"): it landed on top of the words at the start of
 * a line (Requests b8bc0b48). iOS keeps the 🔗 as text, which always flows.
 */
export const INLINE_ICON_SAFE = Platform?.OS !== "ios";

// The link scan runs the big TLD pattern over every word with a dot in it
// ("ok." counts). Chat lines and comments call this on each render with the
// same words, so the split is kept for the texts drawn most recently. The
// tokens are only read below, never changed.
const TOKEN_CACHE_MAX = 300;
const tokenCache = new Map<string, ChatTextToken[]>();

function linkTokens(text: string): ChatTextToken[] {
  const known = tokenCache.get(text);
  if (known) return known;
  const tokens = tokenizeChatText(text);
  if (tokenCache.size >= TOKEN_CACHE_MAX) {
    const oldest = tokenCache.keys().next();
    if (!oldest.done) tokenCache.delete(oldest.value);
  }
  tokenCache.set(text, tokens);
  return tokens;
}

/**
 * The text with each link swapped for a tappable 🔗. Plain runs come back as
 * strings, so callers can still pick out mentions or emoji in them.
 */
export function renderLinkEmojis(text: string | null | undefined, options: LinkEmojiOptions = {}): React.ReactNode[] {
  if (!text) return [];
  // Every link pattern needs a dot, so text without one is one plain run.
  if (!text.includes(".")) return [text];
  const { onLongPress, onOpen, keyPrefix = "link", textLinkStyle } = options;
  const open = onOpen ?? ((url: string) => openInApp(url));
  return linkTokens(text).map((token, index) => {
    if (token.type === "text") return token.value;
    if (token.ens) return <EnsNameText key={`${keyPrefix}-${index}`} name={token.ens} onLongPress={onLongPress} />;
    return (
      <Text
        key={`${keyPrefix}-${index}`}
        accessibilityRole="link"
        accessibilityLabel={token.url}
        onPress={() => open(token.url)}
        onLongPress={onLongPress}
        suppressHighlighting
        style={token.asText ? [UNDERLINE, textLinkStyle] : undefined}
      >
        {token.asText ? abbreviateUrl(token.value) : INLINE_ICON_SAFE ? <LinkGlyph /> : LINK_EMOJI}
      </Text>
    );
  });
}
