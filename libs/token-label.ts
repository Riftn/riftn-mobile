import i18n from 'i18next';
import { isDhbSymbol } from './dhb-symbols';

/** Display wording only; callers keep the original symbol for settlement. */
export function tokenLabel(symbol?: string | null): string {
  if (symbol?.trim() && !isDhbSymbol(symbol)) return symbol;
  return i18n.t('tip.tokensUnit', { defaultValue: 'tokens' }) || 'tokens';
}

/** The unit word after an amount of our token: "Tokens" (translated, first letter up). */
export function tokensWord(): string {
  const word = tokenLabel();
  return word.charAt(0).toLocaleUpperCase() + word.slice(1);
}

/** Prices and balances in our token say "Tokens"; any other token keeps its symbol. */
export function ppvTokenLabel(symbol?: string | null): string {
  return !symbol?.trim() || isDhbSymbol(symbol) ? tokensWord() : symbol;
}

/**
 * Stands in for the token word inside a translated string that is drawn with
 * <TokenText>, which swaps it for the coin + "Tokens". Plain-text places
 * (toasts, alerts, push) use ppvTokenLabel instead.
 */
export const TOKEN_MARK = '\u2063';

/** TOKEN_MARK for our token, the symbol itself for any other token. */
export function tokenSlot(symbol?: string | null): string {
  return !symbol?.trim() || isDhbSymbol(symbol) ? TOKEN_MARK : symbol;
}
