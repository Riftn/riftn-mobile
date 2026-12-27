import { useQueries, useQuery } from "@tanstack/react-query";
import { hasPersonName, personHandle, personName, shortWallet, type PersonLike } from "../libs/person-name";
import { lookupPerson, type LookedUpPerson } from "../libs/person-lookup";

const EVM = /^0x[0-9a-f]{40}$/i;

function personQuery(address: string | null | undefined, known?: PersonLike | null) {
  const key = (address || "").toLowerCase();
  return {
    queryKey: ["person-lookup", key],
    queryFn: () => lookupPerson(key),
    enabled: EVM.test(key) && !hasPersonName(known),
    staleTime: 5 * 60_000,
    retry: 1,
  };
}

/** Holds the line while a name is on its way, so "Someone" never shows first. */
const WAITING = "\u00A0";

function resolvedName(address: string | null | undefined, looked: LookedUpPerson | undefined, waiting: boolean, fallback?: string) {
  if (waiting) return WAITING;
  if (looked) return personName(looked, fallback);
  if (looked === null && address) return shortWallet(address);
  return personName(null, fallback);
}

/** Resolve a variable-length list with the same cache and labels as usePersonName. */
export function useNamedRows<T extends { address: string }>(rows: readonly T[]) {
  const queries = useQueries({ queries: rows.map(row => personQuery(row.address)) });
  return rows.map((row, i) => ({ ...row, name: resolvedName(row.address, queries[i].data, queries[i].isLoading) }));
}

/** The account behind `address`, looked up only when `known` carries no name. */
export function usePersonLookup(address: string | null | undefined, known?: PersonLike | null): LookedUpPerson | undefined {
  const options = personQuery(address, known);
  const { data } = useQuery(options);
  return options.enabled ? data : undefined;
}

/** A person's name for screens that may only hold their address. */
export function usePersonName(address: string | null | undefined, known?: PersonLike | null, fallback?: string): string {
  const { data, isLoading } = useQuery(personQuery(address, known));
  if (hasPersonName(known)) return personName(known);
  return resolvedName(address, data, isLoading, fallback);
}

/** "@username" for an address, resolved the same way. */
export function usePersonHandle(address: string | null | undefined, known?: PersonLike | null): string {
  const own = personHandle(known);
  const { data, isLoading } = useQuery(personQuery(address, own ? known : null));
  if (own) return own;
  if (isLoading) return "";
  // An account can have no username: a short address beats an empty row.
  return personHandle(data) || personName(data, shortWallet(address));
}
