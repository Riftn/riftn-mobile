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
import { LIST_LOOKS_PREF, sanitiseListLooks, type ListLook, type ListLooks } from "./follow-group-looks";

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
const looksKey = (wallet: string) => `riftn.followGroupLooks.v1:${wallet}`;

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
let loadId = 0;
let listRevision = 0;
let lookRevision = 0;
let current: FollowGroup[] = [];
let looks: ListLooks = {};
/** Whether `current` is known yet, or only still empty. */
let known = false;
/** Whether the account's own copy was read, not only this phone's. */
let synced = false;
const pendingSaves = new Map<string, Promise<void>>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((fn) => fn());

/** Device copy first, then the account copy (server wins). */
async function load(wallet: string): Promise<void> {
  // A later load supersedes this one. Edits supersede only the field they changed.
  const id = ++loadId;
  const listsAtStart = listRevision;
  const looksAtStart = lookRevision;
  if (currentWallet !== wallet) {
    currentWallet = wallet;
    current = [];
    looks = {};
    known = false;
    synced = false;
    emit();
  }
  // The same lists read again are no news: nothing is drawn twice.
  const take = (next: FollowGroup[]) => {
    if (known && JSON.stringify(next) === JSON.stringify(current)) return;
    current = next;
    known = true;
    emit();
  };
  const takeLooks = (next: ListLooks) => {
    if (JSON.stringify(next) === JSON.stringify(looks)) return;
    looks = next;
    emit();
  };
  try {
    const [raw, rawLooks] = await Promise.all([AsyncStorage.getItem(storageKey(wallet)), AsyncStorage.getItem(looksKey(wallet))]);
    if (id === loadId) {
      if (rawLooks && looksAtStart === lookRevision) takeLooks(sanitiseListLooks(JSON.parse(rawLooks)));
      if (raw && listsAtStart === listRevision) take(sanitiseGroups(JSON.parse(raw)));
    }
  } catch { /* no device copy */ }
  try {
    // Read on first use, so the phone starts without them.
    const { supabase } = require("../services/supabase") as typeof import("../services/supabase");
    const { withWalletHeader } = require("./supabase-wallet-client") as typeof import("./supabase-wallet-client");
    const { data, error } = await withWalletHeader(
      supabase.from("user_display_preferences").select("preferences").eq("wallet_address", wallet).maybeSingle(),
      wallet,
    );
    if (id !== loadId) return;
    if (error) { take(current); return; }
    if (!synced) { synced = true; emit(); }
    const saved = (data as { preferences?: Record<string, unknown> } | null)?.preferences ?? {};
    if (looksAtStart === lookRevision) {
      takeLooks(sanitiseListLooks(saved[LIST_LOOKS_PREF]));
      AsyncStorage.setItem(looksKey(wallet), JSON.stringify(looks)).catch(() => {});
    }
    if (listsAtStart !== listRevision) return;
    const value = saved[FOLLOW_GROUPS_PREF];
    if (!Array.isArray(value)) { take(current); return; }
    take(sanitiseGroups(value));
    AsyncStorage.setItem(storageKey(wallet), JSON.stringify(current)).catch(() => {});
  } catch {
    // The device copy stands.
    if (id === loadId) take(current);
  }
}

/** Lists, and their looks when those changed with them, saved in one go. */
function commit(wallet: string, next: FollowGroup[], nextLooks: ListLooks = looks): Promise<void> {
  if (wallet !== currentWallet) return Promise.resolve();
  const newLooks = nextLooks !== looks;
  const newLists = next !== current;
  if (newLists) listRevision++;
  if (newLooks) lookRevision++;
  current = next;
  looks = nextLooks;
  known = true;
  emit();
  if (newLists) AsyncStorage.setItem(storageKey(wallet), JSON.stringify(next)).catch(() => {});
  if (newLooks) AsyncStorage.setItem(looksKey(wallet), JSON.stringify(nextLooks)).catch(() => {});
  const saving = saveAccountPrefs(wallet, {
    ...(newLists ? { [FOLLOW_GROUPS_PREF]: next } : {}),
    ...(newLooks ? { [LIST_LOOKS_PREF]: nextLooks } : {}),
  });
  pendingSaves.set(wallet, saving);
  saving.catch((error) => {
    console.warn("[follow-groups] save failed:", error);
  }).finally(() => {
    if (pendingSaves.get(wallet) === saving) pendingSaves.delete(wallet);
  });
  return saving;
}

const NOTHING_YET: { wallet: string; groups: FollowGroup[]; looks: ListLooks; ready: boolean; synced: boolean } = { wallet: "", groups: [], looks: {}, ready: false, synced: false };
const snapshot = (wallet: string) => (wallet && currentWallet === wallet ? { wallet, groups: current, looks, ready: known, synced } : NOTHING_YET);

/** Lists for the signed-in wallet, with every edit the Lists tab needs. */
export function useFollowGroups(walletAddress?: string | null) {
  const wallet = (walletAddress || "").toLowerCase();
  const [lists, setLists] = useState(() => snapshot(wallet));
  const { groups, looks: listLooks, ready, synced: fromAccount } = lists.wallet === wallet ? lists : NOTHING_YET;

  useEffect(() => {
    if (!wallet) return;
    const update = () => setLists((was) => {
      const now = snapshot(wallet);
      return was.groups === now.groups && was.looks === now.looks && was.ready === now.ready && was.synced === now.synced ? was : now;
    });
    listeners.add(update);
    update();
    // A newly mounted picker must not fetch the old account copy over an
    // optimistic edit. Other wallets still need their own initial load.
    if (currentWallet !== wallet || !pendingSaves.has(wallet)) load(wallet);
    return () => { listeners.delete(update); };
  }, [wallet]);

  const read = useCallback(() => (currentWallet === wallet ? current : []), [wallet]);

  /** Change the lists and wait until the account has them. */
  const editGroups = useCallback(async (edit: (groups: FollowGroup[]) => FollowGroup[]) => {
    if (!wallet) return;
    const before = read();
    const next = edit(before);
    if (next.some((group, i) => group !== before[i])) await commit(wallet, next);
  }, [read, wallet]);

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
    const { [id]: look, ...others } = looks;
    commit(wallet, read().filter((g) => g.id !== id), look ? others : looks);
  }, [read, wallet]);

  /** A second list with the same people and look, right under the first. Null when full. */
  const duplicateGroup = useCallback((id: string, name: string) => {
    const list = read();
    const from = list.findIndex((g) => g.id === id);
    if (!wallet || from < 0 || list.length >= MAX_GROUPS) return null;
    const copy: FollowGroup = { id: newGroupId(), name: name.trim().slice(0, MAX_GROUP_NAME), members: [...list[from].members] };
    commit(wallet, [...list.slice(0, from + 1), copy, ...list.slice(from + 1)], looks[id] ? { ...looks, [copy.id]: looks[id] } : looks);
    return copy;
  }, [read, wallet]);

  /** Put everyone from other lists on this one, each person once. The others stay unless `removeOthers`. */
  const mergeGroups = useCallback((id: string, others: string[], removeOthers: boolean) => {
    if (!wallet) return;
    const list = read();
    const from = new Set(others.filter((other) => other !== id));
    const people = list.filter((g) => from.has(g.id)).flatMap((g) => g.members);
    commit(
      wallet,
      list
        .map((g) => (g.id === id ? { ...g, members: Array.from(new Set([...g.members, ...people])) } : g))
        .filter((g) => !removeOthers || !from.has(g.id)),
      removeOthers ? Object.fromEntries(Object.entries(looks).filter(([key]) => !from.has(key))) : looks,
    );
  }, [read, wallet]);

  /** Colour, icon and cover of one list. `undefined` takes that part off. */
  const setLook = useCallback((id: string, patch: ListLook) => {
    if (!wallet) return;
    const { [id]: was, ...others } = looks;
    const look = Object.fromEntries(Object.entries({ ...was, ...patch }).filter(([, value]) => value)) as ListLook;
    commit(wallet, current, Object.keys(look).length ? { ...others, [id]: look } : others);
  }, [wallet]);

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

  return { groups, looks: listLooks, ready, synced: fromAccount, editGroups, createGroup, renameGroup, deleteGroup, duplicateGroup, mergeGroups, setLook, toggleMember, addMembers, removeMembers, toggleFavorite, moveGroup };
}
