import React, { memo, useCallback, useMemo } from "react";
import { Text, type StyleProp, type TextStyle } from "react-native";
import { tokenizeChatText } from "../../libs/chat-links";
import { openExternalLink } from "../../libs/links.utils";
import { expandEmojiTokens } from "./EmojiText";
import { EnsNameText } from "./EnsNameText";

interface LinkedTextProps {
  /** The message text. */
  text?: string | null;
  /** Classes for the paragraph — the caller keeps control of size and colour. */
  className?: string;
  /**
   * Forwarded to every link run. A link swallows the touch that would otherwise
   * reach the bubble underneath it, so without this a long press that happens
   * to land on a link silently does nothing instead of opening the message menu.
   */
  onLongPress?: () => void;
  /** Point size of the paragraph, so image emoji match the text around them. */
  fontSize?: number;
  /** Runs on after the last word, e.g. the room a chat bubble keeps for its time. */
  trailing?: React.ReactNode;
  /** Inline overrides, e.g. the reader's chat text size. */
  style?: StyleProp<TextStyle>;
}

/**
 * A message paragraph with its links made tappable.
 *
 * The link text stays on screen rather than collapsing to an icon: in a
 * conversation the URL is what the sender wrote, and hiding it leaves the
 * reader nothing to judge before opening it and nothing to copy. There is no
 * hover on a phone, so a tooltip is not a substitute.
 */
const LinkedText: React.FC<LinkedTextProps> = ({ text, className, onLongPress, fontSize, style, trailing }) => {
  const handlePress = useCallback((url: string) => {
    void openExternalLink(url);
  }, []);

  // The link scan and the emoji/bold passes are regex walks over the whole
  // message. A bubble re-renders for reasons that leave its words alone (a
  // reaction, a read tick, a new long-press handler), so both are kept per text.
  const tokens = useMemo(() => tokenizeChatText(text), [text]);

  // Emoji only in the plain runs, so a colon inside a URL is never read as
  // one; one pass over the whole line so a **bold** run can hold a link.
  const content = useMemo(() => {
    const parts: React.ReactNode[] = tokens.map((token, index) =>
      token.type === "link" && token.ens ? (
        <EnsNameText key={`ens-${index}`} name={token.ens} onLongPress={onLongPress} />
      ) : token.type === "link" ? (
        <Text
          key={`link-${index}`}
          className="underline"
          onPress={() => handlePress(token.url)}
          onLongPress={onLongPress}
          suppressHighlighting
        >
          {token.value}
        </Text>
      ) : (
        token.value
      ),
    );
    return expandEmojiTokens(parts, { fontSize, keyPrefix: "em" });
  }, [tokens, onLongPress, fontSize, handlePress]);

  return (
    <Text className={className} style={style}>
      {content}
      {trailing}
    </Text>
  );
};

export default memo(LinkedText);
