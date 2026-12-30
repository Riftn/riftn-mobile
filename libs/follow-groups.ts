/**
 * Follow lists (web calls them follow groups): named lists of people you
 * follow, plus the built-in Favorites list.
 *
 * Saved as `followGroups` in `user_display_preferences.preferences`, the same
 * blob web reads (riftn-web lib/follow-groups.ts), so a list made on the app
 * shows on the site and filters the Following feed there. AsyncStorage keeps a
 * device copy so the Lists tab opens without a round trip.
 */
import { useCallback, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { saveAccountPrefs } from "./feed-interests";

export interface FollowGroup {
  id: string;
  name: string;
  /** Lowercased wallet addresses. */
  members: string[];
}

export const FOLLOW_GROUPS_PREF = "followGroups";
export const MAX_GROUPS = 20;
export const MAX_GROUP_NAME = 24;
/** The id of the built-in Favorites list (same as web). */
export const FAVORITES_GROUP_ID = "favorites";

const storageKey = (wallet: string) => `riftn.followGroups.v1:${wallet}`;

export function sanitiseGroups(value: unknown): FollowGroup[] {
  if (!Array.isArray(value)) return [];
  const groups: FollowGroup[] = [];
  const seen = new Set<string>();
  for (const raw of value as Array<Record<string, unknown>>) {
    if (!raw || typeof raw !== "object") continue;
    const id = typeof raw.id === "string" ? raw.id : "";
    const name = typeof raw.name === "string" ? raw.name.trim() : "";
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    const members = Array.isArray(raw.members)
      ? Array.from(new Set(
          raw.members.filter((m): m is string => typeof m === "string").map((m) => m.toLowerCase()),
        ))
      : [];
    groups.push({ id, name: name.slice(0, MAX_GROUP_NAME), members });
    if (groups.length >= MAX_GROUPS) break;
  }
  return groups;
}

export function newGroupId(): string {
  return `g${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

let currentWallet = "";
let current: FollowGroup[] = [];
/** Whether `current` is known yet, or only still empty. */
let known = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

/** Device copy first, then the account copy (server wins). */
async function load(wallet: string): Promise<void> {
  if (currentWallet !== wallet) {
    currentWallet = wallet;
    current = [];
    known = false;
    emit();
  }
  // The same lists read again are no news: nothing is drawn twice.
  const take = (next: FollowGroup[]) => {
    if (known && JSON.stringify(next) === JSON.stringify(current)) return;
    current = next;
    known = true;
    emit();
  };
  try {
    const raw = await AsyncStorage.getItem(storageKey(wallet));
    if (raw && currentWallet === wallet) {
      take(sanitiseGroups(JSON.parse(raw)));
    }
  } catch { /* no device copy */ }
  try {
    const [{ supabase }, { withWalletHeader }] = await Promise.all([
      import("../services/supabase"),
      import("./supabase-wallet-client"),
    ]);
    const { data, error } = await withWalletHeader(
      supabase.from("user_display_preferences").select("preferences").eq("wallet_address", wallet).maybeSingle(),
      wallet,
    );
    if (currentWallet !== wallet) return;
    if (error) { take(current); return; }
    const value = ((data as { preferences?: Record<string, unknown> } | null)?.preferences ?? {})[FOLLOW_GROUPS_PREF];
    if (!Array.isArray(value)) { take(current); return; }
    take(sanitiseGroups(value));
    AsyncStorage.setItem(storageKey(wallet), JSON.stringify(current)).catch(() => {});
  } catch {
    // The device copy stands.
    if (currentWallet === wallet) take(current);
  }
}

function commit(wallet: string, next: FollowGroup[]) {
  current = next;
  known = true;
  emit();
  AsyncStorage.setItem(storageKey(wallet), JSON.stringify(next)).catch(() => {});
  saveAccountPrefs(wallet, { [FOLLOW_GROUPS_PREF]: next }).catch((error) => {
    console.warn("[follow-groups] save failed:", error);
  });
}

const NOTHING_YET: { groups: FollowGroup[]; ready: boolean } = { groups: [], ready: false };

/** Lists for the signed-in wallet, with every edit the Lists tab needs. */
export function useFollowGroups(walletAddress?: string | null) {
  const wallet = (walletAddress || "").toLowerCase();
  const [{ groups, ready }, setLists] = useState(() => (currentWallet === wallet ? { groups: current, ready: known } : NOTHING_YET));

  useEffect(() => {
    if (!wallet) return;
    const update = () => setLists((was) => {
      const now = currentWallet === wallet ? { groups: current, ready: known } : NOTHING_YET;
      return was.groups === now.groups && was.ready === now.ready ? was : now;
    });
    listeners.add(update);
    update();
    load(wallet);
    return () => { listeners.delete(update); };
  }, [wallet]);

  const read = useCallback(() => (currentWallet === wallet ? current : []), [wallet]);

  const createGroup = useCallback((name: string, firstMember?: string) => {
    const clean = name.trim().slice(0, MAX_GROUP_NAME);
    if (!wallet || !clean) return null;
    const list = read();
    if (list.length >= MAX_GROUPS) return null;
    const group: FollowGroup = {
      id: newGroupId(),
      name: clean,
      members: firstMember ? [firstMember.toLowerCase()] : [],
    };
    commit(wallet, [...list, group]);
    return group;
  }, [read, wallet]);

  const renameGroup = useCallback((id: string, name: string) => {
    const clean = name.trim().slice(0, MAX_GROUP_NAME);
    if (!wallet || !clean) return;
    commit(wallet, read().map((g) => (g.id === id ? { ...g, name: clean } : g)));
  }, [read, wallet]);

  const deleteGroup = useCallback((id: string) => {
    if (!wallet) return;
    commit(wallet, read().filter((g) => g.id !== id));
  }, [read, wallet]);

  const toggleMember = useCallback((id: string, address: string) => {
    if (!wallet) return;
    const addr = address.toLowerCase();
    commit(wallet, read().map((g) => {
      if (g.id !== id) return g;
      const has = g.members.includes(addr);
      return { ...g, members: has ? g.members.filter((m) => m !== addr) : [...g.members, addr] };
    }));
  }, [read, wallet]);

  /** Put several people on a list at once (already there = unchanged). */
  const addMembers = useCallback((id: string, addresses: string[]) => {
    if (!wallet) return;
    const add = addresses.map((a) => a.toLowerCase());
    commit(wallet, read().map((g) => (g.id === id ? { ...g, members: Array.from(new Set([...g.members, ...add])) } : g)));
  }, [read, wallet]);

  /** Take several people off a list at once. Never unfollows anyone. */
  const removeMembers = useCallback((id: string, addresses: string[]) => {
    if (!wallet) return;
    const drop = new Set(addresses.map((a) => a.toLowerCase()));
    commit(wallet, read().map((g) => (g.id === id ? { ...g, members: g.members.filter((m) => !drop.has(m)) } : g)));
  }, [read, wallet]);

  /** Favorites is made on the first star. Returns the new state, or null when full. */
  const toggleFavorite = useCallback((address: string): boolean | null => {
    if (!wallet) return null;
    const addr = address.toLowerCase();
    const list = read();
    const fav = list.find((g) => g.id === FAVORITES_GROUP_ID);
    if (!fav) {
      if (list.length >= MAX_GROUPS) return null;
      commit(wallet, [{ id: FAVORITES_GROUP_ID, name: "Favorites", members: [addr] }, ...list]);
      return true;
    }
    const has = fav.members.includes(addr);
    commit(wallet, list.map((g) => (g.id === FAVORITES_GROUP_ID
      ? { ...g, members: has ? g.members.filter((m) => m !== addr) : [...g.members, addr] }
      : g)));
    return !has;
  }, [read, wallet]);

  /** Move a list one place up (-1) or down (+1). */
  const moveGroup = useCallback((id: string, step: -1 | 1) => {
    if (!wallet) return;
    const list = [...read()];
    const from = list.findIndex((g) => g.id === id);
    const to = from + step;
    if (from < 0 || to < 0 || to >= list.length) return;
    [list[from], list[to]] = [list[to], list[from]];
    commit(wallet, list);
  }, [read, wallet]);

  return { groups, ready, createGroup, renameGroup, deleteGroup, toggleMember, addMembers, removeMembers, toggleFavorite, moveGroup };
}
