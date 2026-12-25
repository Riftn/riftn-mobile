/**
 * Builder apps on the Arcade. Mirrors riftn-web src/lib/builder/arcade.ts.
 *
 * Builds start private: only their owner can open them. "Publish to Arcade"
 * makes the app public, lists it in the app store (builder-api `publish`) and
 * marks that listing for the Arcade (set_builder_app_arcade). Unpublishing
 * takes the listing out of `live`, so the Arcade drops it too.
 */
import { supabase } from "./supabase";
import { withWalletHeader } from "../libs/supabase-wallet-client";
import { builderApi } from "./builder.service";

export interface ArcadeBuild {
  id: string;
  slug: string;
  name: string;
  icon_url: string | null;
  description: string | null;
  owner_wallet: string | null;
  arcade_at: string;
}

export interface BuildListingState {
  slug: string;
  arcade: boolean;
}

// arcade_at and set_builder_app_arcade are newer than the generated types.
const db = supabase as any;

export async function fetchArcadeBuilds(limit = 24): Promise<ArcadeBuild[]> {
  const { data, error } = await db
    .from("miniapp_apps")
    .select("id, slug, name, icon_url, description, owner_wallet, arcade_at")
    .eq("status", "live")
    .not("arcade_at", "is", null)
    .order("arcade_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as ArcadeBuild[];
}

/** Live listings by id. A listing missing here is not published. */
export async function fetchBuildListings(ids: string[]): Promise<Record<string, BuildListingState>> {
  if (!ids.length) return {};
  const { data, error } = await db
    .from("miniapp_apps")
    .select("id, slug, arcade_at")
    .in("id", ids)
    .eq("status", "live");
  if (error) throw error;
  const out: Record<string, BuildListingState> = {};
  for (const row of (data ?? []) as { id: string; slug: string; arcade_at: string | null }[]) {
    out[row.id] = { slug: row.slug, arcade: !!row.arcade_at };
  }
  return out;
}

export async function setBuildOnArcade(projectId: string, wallet: string, on: boolean): Promise<void> {
  const { error } = await withWalletHeader(
    db.rpc("set_builder_app_arcade", { p_project: projectId, p_on: on }),
    wallet.toLowerCase(),
  );
  if (error) throw new Error(error.message || "Could not update the Arcade");
}

/** Make the app public, list it, and put it on the Arcade. */
export async function publishToArcade(projectId: string, wallet: string): Promise<void> {
  await builderApi.publish(projectId);
  await setBuildOnArcade(projectId, wallet, true);
}
