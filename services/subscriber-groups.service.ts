/**
 * Subscriber group chats
 * ======================
 * A creator can make one group chat per subscription plan. The group is a
 * normal private group (a community with kind "group") carrying the plan's id
 * in `subscriber_plan_id`. The API adds everyone with a live subscription to
 * that plan, and takes them out when it ends. Same as the web's
 * src/lib/subscriber-groups.ts.
 */

import { supabase } from "./supabase";
import { withWalletHeader } from "../libs/supabase-wallet-client";

export interface SubscriberGroup {
  id: string;
  slug: string;
  name: string;
  subscriber_plan_id: string;
}

/** The plan id the API uses (numeric string), or "" when the plan has none yet. */
export function subscriberPlanKey(plan: { id?: string | number | null }): string {
  const id = String(plan?.id ?? "");
  return /^[0-9]{1,12}$/.test(id) ? id : "";
}

/** Every subscriber group a creator has, keyed by plan id. */
export async function fetchSubscriberGroups(creatorAddress: string): Promise<Record<string, SubscriberGroup>> {
  const { data, error } = await (supabase as any)
    .from("communities")
    .select("id, slug, name, subscriber_plan_id")
    .eq("creator_wallet_address", creatorAddress.toLowerCase())
    .not("subscriber_plan_id", "is", null);
  if (error) throw error;
  const byPlan: Record<string, SubscriberGroup> = {};
  for (const row of (data ?? []) as SubscriberGroup[]) byPlan[row.subscriber_plan_id] = row;
  return byPlan;
}

/** A free slug: `base`, else `base2`, `base3`... */
async function freeSlug(base: string): Promise<string> {
  const { data } = await (supabase as any).from("communities").select("slug").ilike("slug", `${base}%`);
  const taken = new Set(((data ?? []) as { slug: string }[]).map((d) => d.slug.toLowerCase()));
  if (!taken.has(base)) return base;
  for (let i = 2; i < 100; i++) if (!taken.has(`${base}${i}`)) return `${base}${i}`;
  return `${base}${Date.now()}`;
}

/** Make the group for one plan. Private, so nobody else can walk in. */
export async function createSubscriberGroup(
  walletAddress: string,
  plan: { id?: string | number | null; name: string },
  description: string,
): Promise<SubscriberGroup> {
  const planId = subscriberPlanKey(plan);
  if (!planId) throw new Error("plan_not_saved");
  const base = plan.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "subscribers";
  const slug = await freeSlug(`${base}-subs`.slice(0, 40));
  const { data, error } = await withWalletHeader(
    (supabase as any)
      .from("communities")
      .insert({
        name: plan.name.trim().slice(0, 60) || "Subscribers",
        slug,
        description,
        creator_wallet_address: walletAddress.toLowerCase(),
        is_private: true,
        rules: [],
        kind: "group",
        subscriber_plan_id: planId,
      })
      .select("id, slug, name, subscriber_plan_id")
      .single(),
    walletAddress,
  );
  if (error) throw error;
  return data as SubscriberGroup;
}
