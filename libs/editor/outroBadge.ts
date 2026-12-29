import { Asset } from "expo-asset";
import * as FileSystem from "expo-file-system/legacy";
import { apiClient } from "../api.client";
import { badgeHoverArt } from "../badgeHoverArt";
import { getBadgeName, getBadgeUrlFor, resolveBadgeBalance, resolveBadgeLock, resolveBadgeUsername } from "../misc";
import { getPremiumAmong } from "../../services/premium.service";
import { premiumMarkUrl } from "../premiumTick";
import { RIFTN_GOLD_BADGE } from "../riftnGoldBadge";
import { outroUsername } from "./brandOutro";

/** The still the app draws beside this account's name, or undefined when there is none or it is hidden. */
export function outroBadgeArt(account: Record<string, any> | null | undefined): number | undefined {
  if (!account || account.hideBadgeAndBalance) return undefined;
  const source = getBadgeUrlFor(account);
  if (!source || source === RIFTN_GOLD_BADGE) return source;
  const tier = getBadgeName(resolveBadgeBalance(account), { lock: resolveBadgeLock(account), username: resolveBadgeUsername(account) });
  // Killer Whale keeps its original still, as it does beside names.
  return tier === "Killer Whale" ? source : badgeHoverArt(tier)?.poster ?? source;
}

async function load(username: string): Promise<string | undefined> {
  const res: any = await apiClient.get(`/account_info/${encodeURIComponent(username)}`, { isAuthRequired: false });
  const account = res?.data?.result ?? res?.result ?? res;
  // The Premium mark takes the animal badge's place, and is not hidden with it.
  const look = account?.address && (await getPremiumAmong([account.address]).catch(() => null))?.get(String(account.address).toLowerCase());
  if (look) return premiumMarkUrl(look);
  const source = outroBadgeArt(account);
  if (!source) return undefined;
  const asset = Asset.fromModule(source);
  await asset.downloadAsync();
  const uri = asset.localUri || asset.uri;
  const base64 = await FileSystem.readAsStringAsync(uri, { encoding: FileSystem.EncodingType.Base64 });
  return `data:image/png;base64,${base64}`;
}

/** The creator's holder badge for the hidden canvas, as a data URL. A slow or failed lookup never blocks the video. */
export async function outroBadgeUrl(value?: string | null): Promise<string | undefined> {
  const username = outroUsername(value);
  if (!username) return undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      load(username),
      new Promise<undefined>((resolve) => { timer = setTimeout(() => resolve(undefined), 2500); }),
    ]);
  } catch {
    return undefined;
  } finally {
    clearTimeout(timer);
  }
}
