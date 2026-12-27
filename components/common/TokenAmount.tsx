/**
 * Our token after an amount reads "100 [coin]" on web and app alike
 * (web twin: TokenAmount / TokenText in src/components/app/DhbAmount.tsx).
 * The coin is the whole mark: anyone who sees it knows what it is, so the
 * word only lives on as the screen-reader label.
 * Both pieces sit inside a <Text>: React Native lays the coin <Image> inline.
 * Any other token keeps its own symbol as text.
 */
import { Fragment } from "react";
import { Text, View, type StyleProp, type TextStyle } from "react-native";
import { isDhbSymbol } from "../../libs/dhb-symbols";
import { TOKEN_MARK, tokensWord } from "../../libs/token-label";
import { DhbCoin } from "./DhbCoin";

const isOurs = (symbol?: string | null) => !symbol?.trim() || isDhbSymbol(symbol);

/** The coin (or the other token's symbol). Use inside a <Text>. */
export function TokenWord({ symbol, size = 13, count }: { symbol?: string | null; size?: number; count?: number | string | null }) {
  if (!isOurs(symbol)) return <>{symbol}</>;
  return <DhbCoin size={size} label={tokensWord(count)} style={{ marginBottom: -2 }} />;
}

/** "100 [coin]" as its own line of text. */
export function TokenAmount({ amount, symbol, size, style, numberOfLines }: {
  amount: React.ReactNode;
  symbol?: string | null;
  size?: number;
  style?: StyleProp<TextStyle>;
  numberOfLines?: number;
}) {
  return (
    <Text style={style} numberOfLines={numberOfLines}>
      {amount} <TokenWord symbol={symbol} size={size} count={typeof amount === "number" || typeof amount === "string" ? amount : undefined} />
    </Text>
  );
}

/**
 * "100 [coin]" as a row: the number and the coin are siblings, centred on
 * each other, so the coin can never drop to a line of its own or sit off the
 * text's middle (an inline <Image> in <Text> does both on Android once the
 * number gets long). Long amounts shrink to fit instead of wrapping.
 * Use it outside a <Text>; pass the number's text style and font size.
 */
export function CoinAmount({ amount, symbol, size = 14, style }: {
  amount: React.ReactNode;
  symbol?: string | null;
  size?: number;
  style?: StyleProp<TextStyle>;
}) {
  const count = typeof amount === "number" || typeof amount === "string" ? amount : undefined;
  if (!isOurs(symbol)) {
    return <Text style={style} numberOfLines={1}>{amount} {symbol}</Text>;
  }
  return (
    <View
      style={{ flexDirection: "row", alignItems: "center", gap: Math.max(3, Math.round(size * 0.28)), flexShrink: 1, minWidth: 0 }}
      accessible
      accessibilityLabel={`${count ?? ""} ${tokensWord(count)}`.trim()}
    >
      <Text style={[style, { flexShrink: 1 }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7}>{amount}</Text>
      <DhbCoin size={size} label="" />
    </View>
  );
}

/** A translated string with TOKEN_MARK in it: each mark becomes the coin. Use inside a <Text>. */
export function TokenText({ text, size }: { text: string; size?: number }) {
  const parts = String(text ?? "").split(TOKEN_MARK);
  if (parts.length === 1) return <>{text}</>;
  return (
    <>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {part}
          {i < parts.length - 1 && <TokenWord size={size} />}
        </Fragment>
      ))}
    </>
  );
}
