/** Hydrate the active profile without copying another profile’s menu into it. */
import { useEffect, useLayoutEffect } from "react";
import { supabase } from "../services/supabase";
import { withWalletHeader } from "../libs/supabase-wallet-client";
import { useUser } from "../context/AuthContext";
import { saveAccountPrefs } from "../libs/feed-interests";
import { setAppPref } from "./useAppPrefs";
import { DEFAULT_MENU_LAYOUT, MENU_LAYOUT_PREF_KEY, isMenuLayout } from "../libs/menuLayout";
import { MENU_GROUP_MOVES_PREF_KEY, sanitiseMenuGroupMoves, writeMenuGroupMoves } from "../libs/menuGroupMoves";
import { MENU_FAVORITES_PREF_KEY, sanitiseMenuFavorites, writeMenuFavorites } from "../libs/menuFavorites";
import { RADIO_FAVORITES_PREF_KEY, getRadioFavorites, sanitiseRadioFavorites, writeRadioFavorites } from "../libs/radioFavorites";
import { SAVED_GIFS_PREF_KEY, getSavedGifs, savedGifRevision, writeSavedGifs } from "../libs/savedGifs";
import { MENU_GROUP_ORDER_PREF_KEY, sanitiseMenuGroupOrder, writeMenuGroupOrder } from "../libs/menuGroupOrder";
import { FEED_VIEW_PREF_KEY, getFeedViewModes, normaliseFeedViewModes, writeFeedViewModes, DEFAULT_FEED_VIEW_MODES } from "../libs/feedViewMode";
import { NAV_ORDER_PREF_KEYS, sanitiseNavOrder, writeNavOrder, type NavOrderSurface } from "../libs/navOrder";
import { readProfileMenu, receiveProfileMenu } from "../libs/menuArrangedAt";

const SURFACES: NavOrderSurface[] = ["menu", "bar", "home"];

function applyMenu(prefs: Record<string, unknown>) {
  for (const surface of SURFACES) {
    writeNavOrder(surface, sanitiseNavOrder(prefs[NAV_ORDER_PREF_KEYS[surface]]));
  }
  const layout = prefs[MENU_LAYOUT_PREF_KEY];
  setAppPref("menuLayout", isMenuLayout(layout) ? layout : DEFAULT_MENU_LAYOUT);
  writeMenuGroupMoves(sanitiseMenuGroupMoves(prefs[MENU_GROUP_MOVES_PREF_KEY]));
  writeMenuGroupOrder(sanitiseMenuGroupOrder(prefs[MENU_GROUP_ORDER_PREF_KEY]));
  writeMenuFavorites(sanitiseMenuFavorites(prefs[MENU_FAVORITES_PREF_KEY]));
}

/**
 * Whose menu is on. Kept outside Home: a new theme builds Home again, and the
 * app opens with the menu this phone last saved, so neither has to clear it.
 */
let menuOf: string | null = null;

export function useNavOrderServerSync(): void {
  const user = useUser() as any;
  const wallet = ((user?.walletAddress || user?.address || "") as string).toLowerCase();
  // Home is frozen under every page opened over it, and a layout effect runs
  // again each time it comes back. Only a change of profile clears the menu,
  // and the reading below stays in a plain effect, which a freeze leaves alone.
  useLayoutEffect(() => {
    if (!wallet || menuOf === wallet) return;
    const switched = menuOf !== null;
    menuOf = wallet;
    if (switched) applyMenu({});
  }, [wallet]);
  useEffect(() => {
    if (!wallet) return;
    let cancelled = false;
    const gifRevision = savedGifRevision(wallet);
    (async () => {
      try {
        const local = await readProfileMenu(wallet);
        if (cancelled) return;
        applyMenu({ ...local.saved, ...local.pending });
        const { data, error } = await withWalletHeader(
          supabase.from("user_display_preferences").select("preferences").eq("wallet_address", wallet).maybeSingle(),
          wallet,
        );
        if (cancelled || error) return;
        const serverPrefs = (data as { preferences?: Record<string, unknown> } | null)?.preferences ?? {};
        const current = await readProfileMenu(wallet);
        if (cancelled) return;
        // A write can complete while the server snapshot is in flight.
        if (current === local) applyMenu(receiveProfileMenu(wallet, serverPrefs));
        const prefs = serverPrefs;
        const adopt: Record<string, unknown> = current === local ? { ...current.pending } : {};
        // Hearted radio stations, saved on riftn.com or another phone.
        const radioFavorites = prefs[RADIO_FAVORITES_PREF_KEY];
        if (Array.isArray(radioFavorites)) writeRadioFavorites(sanitiseRadioFavorites(radioFavorites));
        else if (getRadioFavorites().length) adopt[RADIO_FAVORITES_PREF_KEY] = [...getRadioFavorites()];
        // A save or removal during startup takes precedence over this snapshot.
        if (gifRevision === savedGifRevision(wallet)) {
          const savedGifs = prefs[SAVED_GIFS_PREF_KEY];
          if (Array.isArray(savedGifs)) writeSavedGifs(savedGifs, wallet);
          else if (getSavedGifs(wallet).length) adopt[SAVED_GIFS_PREF_KEY] = [...getSavedGifs(wallet)];
        }
        // Home's view (posts / list / grid), picked on the web or another phone.
        const feedView = prefs[FEED_VIEW_PREF_KEY];
        if (feedView && typeof feedView === "object") writeFeedViewModes(normaliseFeedViewModes(feedView));
        else {
          const mine = getFeedViewModes();
          if (mine.home !== DEFAULT_FEED_VIEW_MODES.home || mine.videos !== DEFAULT_FEED_VIEW_MODES.videos) adopt[FEED_VIEW_PREF_KEY] = mine;
        }
        if (Object.keys(adopt).length) await saveAccountPrefs(wallet, adopt);
      } catch {
        /* the device copy stands */
      }
    })();
    return () => { cancelled = true; };
  }, [wallet]);
}
