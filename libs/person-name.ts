/**
 * People by name, never by wallet.
 * ================================
 * Anywhere a person appears (a chat line, a tip, a follow, a quote, a list
 * row) they are shown by their display name, then their @handle. A wallet
 * address, a database id or a token id is not a name: it reads like a code.
 *
 * Same rules as riftn-web src/lib/person-name.ts. `personName` is the pure
 * version for text; screens that only hold an address use `usePersonName` /
 * `<PersonName>` (hooks/usePersonName.ts, components/common/PersonName.tsx),
 * which look the account up once (batched) and only show a short address for
 * a wallet that has no Riftn account at all.
 */
import i18n from "i18next";

export interface PersonLike {
  displayName?: string | null;
  display_name?: string | null;
  userDisplayName?: string | null;
  name?: string | null;
  username?: string | null;
  handle?: string | null;
}

const EVM_ADDRESS = /^0x[0-9a-f]{6,}$/i;
const SHORT_EVM = /^0x[0-9a-f]{2,}(\.{3}|…)[0-9a-f]{2,}$/i;
const MONGO_ID = /^[0-9a-f]{24}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SOLANA = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/** True for a wallet address, a shortened one, a database id or a uuid: anything that is not a name. */
export function isRawId(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const v = value.trim().replace(/^@/, "");
  if (!v) return false;
  return EVM_ADDRESS.test(v) || SHORT_EVM.test(v) || MONGO_ID.test(v) || UUID.test(v) || (SOLANA.test(v) && /\d/.test(v) && /[A-Z]/.test(v) && /[a-z]/.test(v));
}

function clean(value: unknown): string {
  if (typeof value !== "string") return "";
  const v = value.trim();
  if (!v || /^unknown user$/i.test(v) || isRawId(v)) return "";
  return v;
}

/** The word shown for a person whose name we do not have. */
export function someone(): string {
  return String(i18n.t("digest.someone", { defaultValue: "Someone" }));
}

/** The person's username without the @, or "" when there is none (or it is a raw id). */
export function personUsername(p: PersonLike | null | undefined): string {
  return clean(p?.username ?? p?.handle).replace(/^@/, "");
}

/** Display name, then username, then `fallback` ("Someone"). Never an address. */
export function personName(p: PersonLike | null | undefined, fallback?: string): string {
  return (
    clean(p?.displayName) ||
    clean(p?.display_name) ||
    clean(p?.userDisplayName) ||
    clean(p?.name) ||
    personUsername(p) ||
    (fallback ?? someone())
  );
}

/** Whether `personName` would find a real name (not the fallback). */
export function hasPersonName(p: PersonLike | null | undefined): boolean {
  return personName(p, "") !== "";
}

/** "@username", or `fallback` ("" by default). Never an address. */
export function personHandle(p: PersonLike | null | undefined, fallback = ""): string {
  const u = personUsername(p);
  return u ? `@${u}` : fallback;
}

/** 0x1234…abcd. Only for a wallet with no Riftn account, or the viewer's own wallet screens. */
export function shortWallet(address: string | null | undefined): string {
  if (!address) return "";
  return address.length > 12 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address;
}
