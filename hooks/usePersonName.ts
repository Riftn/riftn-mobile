import { useQuery } from "@tanstack/react-query";
import { hasPersonName, personHandle, personName, shortWallet, type PersonLike } from "../libs/person-name";
import { lookupPerson, type LookedUpPerson } from "../libs/person-lookup";

const EVM = /^0x[0-9a-f]{40}$/i;

/** The account behind `address`, looked up only when `known` carries no name. */
export function usePersonLookup(address: string | null | undefined, known?: PersonLike | null): LookedUpPerson | undefined {
  const key = (address || "").toLowerCase();
  const needed = EVM.test(key) && !hasPersonName(known);
  const { data } = useQuery({
    queryKey: ["person-lookup", key],
    queryFn: () => lookupPerson(key),
    enabled: needed,
    staleTime: 5 * 60_000,
    retry: 1,
  });
  return needed ? data : undefined;
}

/** A person's name for screens that may only hold their address. */
export function usePersonName(address: string | null | undefined, known?: PersonLike | null, fallback?: string): string {
  const looked = usePersonLookup(address, known);
  if (hasPersonName(known)) return personName(known);
  if (looked) return personName(looked, fallback);
  if (looked === null && address) return shortWallet(address);
  return personName(null, fallback);
}

/** "@username" for an address, resolved the same way. */
export function usePersonHandle(address: string | null | undefined, known?: PersonLike | null): string {
  const own = personHandle(known);
  const looked = usePersonLookup(address, own ? known : null);
  if (own) return own;
  if (looked) return personHandle(looked);
  if (looked === null && address) return shortWallet(address);
  return "";
}
