/**
 * .eth names written in text (nick.eth, pay.nick.eth).
 *
 * The link scan (chat-links.ts) reads them as web addresses because "eth" is
 * in its TLD list, and they then opened https://nick.eth, which goes nowhere.
 * A bare ENS name is a person: the text renders it as a name chip that opens
 * its card (components/common/EnsCardHost). Same rule as web
 * src/components/app/ens/EnsNameChip.tsx.
 */
export const ENS_NAME_REGEX = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+eth$/i;

export function isEnsName(value: string): boolean {
  return value.length >= 7 && value.length <= 100 && ENS_NAME_REGEX.test(value);
}

/** "nick.eth." → { name: "nick.eth", rest: "." }; null when it is not a name. */
export function splitEnsName(value: string): { name: string; rest: string } | null {
  const name = value.replace(/[.,!?;:)\]'"]+$/, '');
  if (!isEnsName(name)) return null;
  return { name, rest: value.slice(name.length) };
}

export function shortAddress(address: string): string {
  return address.length > 12 ? `${address.slice(0, 6)}…${address.slice(-4)}` : address;
}
