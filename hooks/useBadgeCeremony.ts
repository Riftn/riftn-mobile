/**
 * Decides when the badge ascension ceremony plays.
 *
 * Not at the moment the balance crosses a threshold — a holder who tips over
 * while scrolling, or with the app backgrounded, would spend the animation
 * somewhere it cannot be seen and never get it again. It plays on the first
 * visit to their own profile after the tier went up, which is the one screen
 * where the badge is large, still, and beside their name.
 *
 * What is stored is the highest tier the holder has seen a ceremony for, not
 * a flag. Someone who climbs two tiers between visits gets one ceremony, for
 * the tier they landed on. Demotions never play and never lower the marker:
 * the ladder moves with the token price, so a holder near a threshold can
 * flip between two tiers from one visit to the next, and moving the marker
 * down replayed the same ceremony every time they came back.
 *
 * The marker is written before the showcase opens, and a tier is also
 * remembered in memory for the session, so the ceremony can never reopen
 * itself, even if storage is slow or fails.
 *
 * A phone with no marker yet (a new phone, or a reinstall) only notes the
 * badge. It used to play the ceremony for a badge held for months, on top of
 * the profile that was opened. `none` is noted for an account without a
 * badge, so a real first badge still gets its moment.
 *
 * Changing account hands this the new address with the last account's badge, or
 * no badge, for a moment. So a tier has to hold still before it is compared, and
 * "no badge" for longer still before it is noted.
 *
 * @module hooks/useBadgeCeremony
 */
import { useCallback, useEffect, useRef, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { canonicalTierName } from "../libs/misc";
import { isPromotion } from "../libs/badgeMotion";

const KEY_PREFIX = "dehub.badgeCeremonySeen.";
/** `address:tier` pairs already played this session. */
const played = new Set<string>();
/** The marker of an account seen without a badge. */
const NO_BADGE = "no-badge";
/** Noted too early by older versions, so it says nothing. */
const OLD_NO_BADGE = "none";
const HOLD_MS = 1200;
const NO_BADGE_HOLD_MS = 10_000;

function storageKey(address: string | null | undefined): string | null {
  const a = address?.trim().toLowerCase();
  return a ? `${KEY_PREFIX}${a}` : null;
}

export interface Ceremony {
  /** The tier being left behind — undefined when this is the first badge. */
  from: string | undefined;
  to: string;
}

interface Args {
  /** Own profile only. */
  enabled: boolean;
  address: string | null | undefined;
  tier: string | null | undefined;
  /** The account is loaded, so no tier means no badge rather than not yet. */
  settled?: boolean;
}

export function useBadgeCeremony({ enabled, address, tier, settled = false }: Args) {
  const [ceremony, setCeremony] = useState<Ceremony | null>(null);
  // The storage read is async, so without this a re-render mid-read can start
  // a second one and show the ceremony twice.
  const checking = useRef(false);
  const current = canonicalTierName(tier);

  useEffect(() => {
    if (!enabled || (!current && !settled) || !address || ceremony || checking.current) return;
    const key = storageKey(address);
    if (!key) return;
    const playedKey = `${key}:${current}`;
    if (played.has(playedKey)) return;

    let cancelled = false;
    const timer = setTimeout(() => {
      checking.current = true;
      AsyncStorage.getItem(key)
        .then((raw) => {
          if (cancelled) return;
          if (!raw || raw === OLD_NO_BADGE) {
            AsyncStorage.setItem(key, current ?? NO_BADGE).catch(() => undefined);
            return;
          }
          const seen = raw === NO_BADGE ? undefined : canonicalTierName(raw);
          if (!current || seen === current) return;
          // A demotion, or a tier already shown: nothing plays, and the marker
          // stays on the highest tier seen.
          if (!isPromotion(seen, current)) return;
          played.add(playedKey);
          AsyncStorage.setItem(key, current).catch(() => undefined);
          setCeremony({ from: seen, to: current });
        })
        .catch(() => {
          // Storage unavailable. The ceremony simply does not play, which is
          // quieter than playing on every profile visit forever.
        })
        .finally(() => {
          checking.current = false;
        });
    }, current ? HOLD_MS : NO_BADGE_HOLD_MS);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [enabled, address, current, ceremony, settled]);

  /** Call once the ceremony has been handed to the badge showcase. The marker
   *  is already written, so one skipped or closed early is not replayed. */
  const dismiss = useCallback(() => setCeremony(null), []);

  return { ceremony, dismiss };
}
