// Riftn affiliate / invite sharing for mobile.
//
// Mirrors the web app's `getOrCreateAffiliateCode` (cosmic-echo-hero/src/lib/affiliate.ts):
// each wallet owns a stable code in the shared Supabase `affiliate_codes` table.
// Sharing `https://riftn.com/r/{code}` lets the web SSR edge function unfurl the
// affiliate share image and attribute referrals (first-touch wins, 90-day cookie).

import { supabase } from "../services/supabase";
import { shareProfile } from "./misc";
import { withWalletHeader } from "./supabase-wallet-client";
import { setShareRefCode } from "./shareRef";
import { translateCopy as _translateCopy } from "../i18n/copy";
import { getMyAffiliateEarnings } from "../services/app-tokens.service";

export const AFFILIATE_COMMISSION_PCT = 20;
/** Direct (tier 1) commission — you invited them. */
export const AFFILIATE_L1_COMMISSION_PCT = 20;
/** Secondary (tier 2) commission — your invites invited them. */
export const AFFILIATE_L2_COMMISSION_PCT = 5;

export type AffiliateLandingCustomization = {
  headline: string;
  message: string;
  ctaLabel: string;
  destination: string;
  /** Extra destinations shown next to the primary button on the web invite page (0 to 5). */
  ctas: AffiliateLandingCta[];
};

export type AffiliateLandingCta = { label: string; destination: string };

export const MAX_AFFILIATE_LANDING_CTAS = 5;

/** Ready-made Riftn destinations an affiliate can add in one tap (mirrors web). */
export const AFFILIATE_CTA_PRESETS: Array<AffiliateLandingCta & { key: string }> = [
  { key: "edit", label: "Edit", destination: "/editor" },
  { key: "create", label: "Create", destination: "/creator" },
  { key: "build", label: "Build", destination: "/builder" },
  { key: "import", label: "Import", destination: "/converter" },
  { key: "explore", label: "Explore", destination: "/app" },
];

export const isSafeLandingDestination = (d: string) =>
  d.startsWith("/") && !d.startsWith("//") && !d.includes("\\") && !/^\/r\//i.test(d);

/** Normalise whatever is stored in `landing_ctas` into a clean, capped list. */
export function parseLandingCtas(raw: unknown): AffiliateLandingCta[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((c) => ({
      label: String((c as AffiliateLandingCta)?.label ?? "").trim().slice(0, 32),
      destination: String((c as AffiliateLandingCta)?.destination ?? "").trim().slice(0, 200),
    }))
    .filter((c) => c.label && isSafeLandingDestination(c.destination))
    .slice(0, MAX_AFFILIATE_LANDING_CTAS);
}

export const DEFAULT_AFFILIATE_LANDING: AffiliateLandingCustomization = {
  get headline() { return _translateCopy("copy.71e29772de4b", { defaultValue: "Join me on Riftn" }); },
  get message() { return _translateCopy("copy.d0c629a3ffe4", { defaultValue: "Create, share and earn on a platform built for creators and their communities." }); },
  get ctaLabel() { return _translateCopy("copy.71e29772de4b", { defaultValue: "Join me on Riftn" }); },
  destination: "/app",
  ctas: [],
};

// Stock lines people published without changing them, including the ones from
// before the rename. They read as "not set", so the invite page follows the
// current default in the visitor's language.
const STOCK_LANDING_TITLES = ["join me on dehub", "join me on riftn"];
const STOCK_LANDING_MESSAGES = ["create, share and earn on a platform built for creators and their communities"];
const landingKey = (v: string) => v.trim().replace(/[.!\s]+$/, "").toLowerCase();

function ownLandingText(raw: string | null | undefined, stock: string[], current: string): string | null {
  const value = String(raw ?? "").trim();
  if (!value) return null;
  const key = landingKey(value);
  return key === landingKey(current) || stock.includes(key) ? null : value;
}

/** The inviter's own headline, or null when it is blank or just the stock line. */
export const ownLandingHeadline = (raw: string | null | undefined) =>
  ownLandingText(raw, STOCK_LANDING_TITLES, DEFAULT_AFFILIATE_LANDING.headline);
export const ownLandingMessage = (raw: string | null | undefined) =>
  ownLandingText(raw, STOCK_LANDING_MESSAGES, DEFAULT_AFFILIATE_LANDING.message);
export const ownLandingCtaLabel = (raw: string | null | undefined) =>
  ownLandingText(raw, STOCK_LANDING_TITLES, DEFAULT_AFFILIATE_LANDING.ctaLabel);

/**
 * Share of link visitors who joined, never above 100%. Some joins arrive
 * without a counted visit (the visit was before visits were counted), so the
 * raw ratio could read 133%.
 */
export const joinedPercent = (joined: number, visitors: number): string =>
  visitors > 0 ? Math.min(100, (joined / visitors) * 100).toFixed(1) : "0.0";

export type AffiliateCtaClickStat = { destination: string; clicks: number; uniqueVisitors: number };

const randomCode = (len = 8) => {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let out = "";
  for (let i = 0; i < len; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
  return out;
};

export async function getOrCreateAffiliateCode(
  ownerAddress: string,
  shareName?: string | null,
): Promise<{ code: string; share_name: string | null } | null> {
  const addr = ownerAddress.toLowerCase();
  const cleanShareName = shareName?.trim().replace(/^@+/, "").slice(0, 32) || null;

  // @ts-ignore - affiliate_codes not in generated Database types
  const { data: existing } = await supabase
    .from("affiliate_codes" as never)
    .select("code,share_name")
    .ilike("owner_address", addr)
    .eq("active", true)
    .order("created_at", { ascending: true })
    .limit(1) as unknown as { data: Array<{ code: string; share_name: string | null }> | null };

  if (existing && existing.length > 0) {
    const current = existing[0];
    // Keep the stored share name in step with the profile display name, so the
    // /r/{code} share image renders the current name (matches web).
    if (cleanShareName && current.share_name !== cleanShareName) {
      const { data } = await withWalletHeader(
        // @ts-ignore
        supabase
          .from("affiliate_codes" as never)
          .update({ share_name: cleanShareName } as never)
          .ilike("owner_address", addr)
          .eq("code", current.code)
          .select("code,share_name")
          .maybeSingle(),
        addr,
      ) as unknown as { data: { code: string; share_name: string | null } | null };
      if (data) return data;
    }
    return current;
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const code = randomCode(8);
    const { data, error } = await withWalletHeader(
      // @ts-ignore
      supabase
        .from("affiliate_codes" as never)
        .insert({
          code,
          owner_address: addr,
          share_name: cleanShareName,
          commission_pct: AFFILIATE_COMMISSION_PCT,
        } as never)
        .select("code,share_name")
        .maybeSingle(),
      addr,
    ) as unknown as { data: { code: string; share_name: string | null } | null; error: { message?: string } | null };
    if (!error && data) return data;
  }
  return null;
}

// Per-wallet in-memory cache so repeat taps don't re-hit Supabase.
let _cache: { addr: string; code: string } | null = null;

/** Read-only lookup: unlike getOrCreateAffiliateCode it never mints a code. */
export async function findAffiliateCode(ownerAddress: string): Promise<string | null> {
  const addr = (ownerAddress || "").toLowerCase();
  if (!addr) return null;
  if (_cache && _cache.addr === addr) return _cache.code;
  // @ts-ignore - affiliate_codes not in generated Database types
  const { data } = await supabase
    .from("affiliate_codes" as never)
    .select("code")
    .ilike("owner_address", addr)
    .eq("active", true)
    .order("created_at", { ascending: true })
    .limit(1) as unknown as { data: Array<{ code: string }> | null };
  const code = data?.[0]?.code ?? null;
  if (code) _cache = { addr, code };
  return code;
}

/**
 * Short tag of the inviter's name for invite links (/r/<CODE>?n=<tag>).
 * X, Telegram and WhatsApp keep a link's preview card for days under the exact
 * URL shared, so after a rename the bare link kept showing the old name. The
 * tag changes with the name, so the platforms draw a fresh card. Mirrors
 * inviteLinkTag in the web app (src/lib/inviteLink.ts); keep both in sync.
 */
export function inviteLinkTag(name: string | null | undefined): string {
  const input = (name ?? "").trim().replace(/^@+/, "").toLowerCase();
  if (!input) return "";
  let h = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36).padStart(4, "0").slice(-4);
}

export type InviteLayout = "wide" | "square" | "story";

export function getAffiliateShareImageUrl(code: string, layout: InviteLayout | "welcome" = "wide", version = "1"): string {
  return `https://riftn.com/_og/invite/v1/${encodeURIComponent(code.toUpperCase())}/${layout}.png?v=${encodeURIComponent(version)}`;
}

/** Only a short revision travels with the link. The server resolves both images from the code. */
export function inviteProfileTag(name: string | null | undefined, profile: unknown) {
  const user = profile as { username?: string; avatarImageUrl?: string; coverImageUrl?: string; avatarUrl?: string; coverUrl?: string } | null;
  return "g1" + inviteLinkTag(name) + inviteLinkTag(["pass-2", user?.username, user?.avatarImageUrl || user?.avatarUrl, user?.coverImageUrl || user?.coverUrl].join("|"));
}

export function buildInviteLink(code: string, name?: string | null, profile?: unknown): string {
  const tag = profile === undefined ? inviteLinkTag(name) : inviteProfileTag(name, profile);
  return tag ? `https://riftn.com/r/${code}?n=${tag}` : `https://riftn.com/r/${code}`;
}

export function buildInviteMessage(code: string, link: string, message?: string | null): string {
  const note = ownLandingMessage(message);
  if (note) return `${note}\n\n${link}`;
  return `${_translateCopy("copy.3cb89ca24818", { defaultValue: "Use invite code {{value1}} to join Riftn — the decentralised creator network for video, music, social, jobs and Web3.", value1: code })}\n\n${link}`;
}

export async function resolveInviteCode(
  ownerAddress: string,
  shareName?: string | null,
): Promise<string | null> {
  const addr = (ownerAddress || "").toLowerCase();
  if (!addr) return null;
  if (_cache && _cache.addr === addr) return _cache.code;
  const res = await getOrCreateAffiliateCode(addr, shareName);
  const code = res?.code ?? null;
  if (code) {
    _cache = { addr, code };
    setShareRefCode(code);
  }
  return code;
}

// ── Stats ───────────────────────────────────────────────────────────────────
// Ported from the web app's lib/affiliate.ts so both clients read the same
// Supabase tables (affiliate_referrals) with identical tier maths. Earnings
// come from the server, which pays them in app tokens.

/** A single account you referred — the "who", not just the count. */
export type AffiliateReferralEntry = {
  subId?: string | null;
  /** referred wallet address */
  address: string;
  /** when they were attributed to you */
  createdAt: string | null;
  /** the invite code they came through */
  code: string | null;
};

export type AffiliateStats = {
  code: string | null;
  shareName: string | null;
  /** L1 — directly invited */
  referrals: number;
  /** L2 — invited by your L1s */
  l2Referrals: number;
  l1List: AffiliateReferralEntry[];
  l2List: AffiliateReferralEntry[];
  totalEarnedCents: number;
  l1EarnedCents: number;
  l2EarnedCents: number;
  currency: string;
  totalViews: number;
  uniqueVisitors: number;
  views30d: number;
  ctaClicks: AffiliateCtaClickStat[];
  landing: AffiliateLandingCustomization;
};

// Most-recent referrals returned for the "who" list. The exact total still
// comes from the query's count, so the counter stays accurate past this cap.
const REFERRAL_LIST_CAP = 500;

type ReferralRow = { referred_address: string | null; created_at: string | null; code: string | null };

function mapReferralRows(rows: ReferralRow[] | null): AffiliateReferralEntry[] {
  return (rows ?? [])
    .filter((r): r is ReferralRow & { referred_address: string } => !!r.referred_address)
    .map((r) => ({
      address: r.referred_address.toLowerCase(),
      createdAt: r.created_at ?? null,
      code: r.code ?? null,
    }));
}

export async function loadAffiliateStats(
  ownerAddress: string,
  shareName?: string | null,
): Promise<AffiliateStats> {
  const addr = ownerAddress.toLowerCase();

  // All four queries only depend on the address — run them in parallel.
  // The referral queries select the rows with an exact count, so a single
  // round-trip yields both the "who" list and the counter total.
  const [codeRes, refRes, l2RefRes, earnRes, viewRes, ctaRes, subRes] = await Promise.all([
    getOrCreateAffiliateCode(addr, shareName),
    // @ts-ignore - affiliate_referrals not in generated Database types
    supabase
      .from("affiliate_referrals" as never)
      .select("referred_address,created_at,code", { count: "exact" })
      .ilike("owner_address", addr)
      .order("created_at", { ascending: false })
      .limit(REFERRAL_LIST_CAP) as unknown as Promise<{ data: ReferralRow[] | null; count: number | null }>,
    // @ts-ignore
    supabase
      .from("affiliate_referrals" as never)
      .select("referred_address,created_at,code", { count: "exact" })
      .ilike("l2_owner_address", addr)
      .order("created_at", { ascending: false })
      .limit(REFERRAL_LIST_CAP) as unknown as Promise<{ data: ReferralRow[] | null; count: number | null }>,
    // Commissions are paid in app tokens by the server; a failed read shows
    // nothing earned rather than blocking the page.
    Promise.resolve()
      .then(() => getMyAffiliateEarnings())
      .then((data) => ({ data, error: null }))
      .catch(() => ({ data: null, error: null })) as Promise<{ data: { l1UsdCents: number; l2UsdCents: number } | null; error: null }>,
    withWalletHeader(
      // @ts-ignore - RPC is introduced by the shared affiliate migration
      supabase.rpc("get_affiliate_page_stats" as never),
      addr,
    ) as unknown as Promise<{ data: Array<{ total_views: number; unique_visitors: number; views_30d: number }> | null }>,
    withWalletHeader(
      // @ts-ignore - RPC introduced with multi-destination landing pages
      supabase.rpc("get_affiliate_cta_stats" as never),
      addr,
    ) as unknown as Promise<{ data: Array<{ destination: string; clicks: number; unique_visitors: number }> | null }>,
    (async () => {
      if (!await ensureWalletSession(addr)) return { data: null };
      return withWalletHeader(supabase.rpc('get_affiliate_sub_referrals' as never), addr) as unknown as Promise<{
        data: Array<{ referred_address: string; sub_id: string }> | null;
      }>;
    })(),
  ]);

  // A failed query resolves with `error` set instead of rejecting. When the
  // code is missing too, the zeros below would be made up: throw so the caller
  // keeps what it had and reports the failure.
  const failed = (res: unknown) => !!(res as { error?: unknown } | null)?.error;
  if (failed(refRes) || failed(l2RefRes) || (!codeRes && (failed(earnRes) || failed(viewRes)))) {
    throw new Error("affiliate stats unavailable");
  }

  const subByAddress = new Map((subRes.data ?? []).map(row => [row.referred_address.toLowerCase(), row.sub_id]));
  const l1List = mapReferralRows(refRes.data).map(row => ({ ...row, subId: subByAddress.get(row.address) ?? null }));
  const l2List = mapReferralRows(l2RefRes.data);

  const l1EarnedCents = Math.max(0, Number(earnRes.data?.l1UsdCents) || 0);
  const l2EarnedCents = Math.max(0, Number(earnRes.data?.l2UsdCents) || 0);
  const code = codeRes?.code ?? null;
  if (code) setShareRefCode(code);
  // @ts-ignore - customization columns are introduced by the shared migration
  const { data: landingRow } = code ? await supabase
    .from("affiliate_codes" as never)
    .select("landing_headline,landing_message,landing_cta_label,landing_destination,landing_ctas")
    .eq("code", code)
    .maybeSingle() as unknown as { data: { landing_headline: string | null; landing_message: string | null; landing_cta_label: string | null; landing_destination: string | null; landing_ctas: unknown } | null } : { data: null };
  const view = viewRes.data?.[0];

  return {
    code,
    shareName: codeRes?.share_name ?? null,
    // Prefer the exact server count; fall back to the fetched rows so a missing
    // count header never silently collapses the counter to zero.
    referrals: refRes.count ?? l1List.length,
    l2Referrals: l2RefRes.count ?? l2List.length,
    l1List,
    l2List,
    totalEarnedCents: l1EarnedCents + l2EarnedCents,
    l1EarnedCents,
    l2EarnedCents,
    currency: "USD",
    totalViews: Number(view?.total_views ?? 0),
    uniqueVisitors: Number(view?.unique_visitors ?? 0),
    views30d: Number(view?.views_30d ?? 0),
    ctaClicks: (ctaRes?.data ?? []).map((r) => ({
      destination: r.destination,
      clicks: Number(r.clicks ?? 0),
      uniqueVisitors: Number(r.unique_visitors ?? 0),
    })),
    landing: {
      headline: ownLandingHeadline(landingRow?.landing_headline) || DEFAULT_AFFILIATE_LANDING.headline,
      message: ownLandingMessage(landingRow?.landing_message) || DEFAULT_AFFILIATE_LANDING.message,
      ctaLabel: ownLandingCtaLabel(landingRow?.landing_cta_label) || DEFAULT_AFFILIATE_LANDING.ctaLabel,
      destination: landingRow?.landing_destination || DEFAULT_AFFILIATE_LANDING.destination,
      ctas: parseLandingCtas(landingRow?.landing_ctas),
    },
  };
}

export async function saveAffiliateLanding(
  ownerAddress: string,
  code: string,
  value: AffiliateLandingCustomization,
): Promise<void> {
  const addr = ownerAddress.toLowerCase();
  const destination = value.destination.trim();
  if (!isSafeLandingDestination(destination)) {
    throw new Error(_translateCopy("copy.ae5a88fbe8b8", { defaultValue: "Choose a Riftn destination beginning with /" }));
  }
  const ctas = (value.ctas ?? []).map((c) => ({ label: c.label.trim(), destination: c.destination.trim() }));
  if (ctas.some((c) => !c.label || !isSafeLandingDestination(c.destination))) {
    throw new Error(_translateCopy("copy.e602fff0b674", { defaultValue: "Every extra button needs text and a Riftn destination beginning with /" }));
  }
  const { error } = await withWalletHeader(
    // @ts-ignore - customization columns are introduced by the shared migration
    supabase.from("affiliate_codes" as never).update({
      landing_headline: ownLandingHeadline(value.headline)?.slice(0, 80) || null,
      landing_message: ownLandingMessage(value.message)?.slice(0, 280) || null,
      landing_cta_label: ownLandingCtaLabel(value.ctaLabel)?.slice(0, 32) || null,
      landing_destination: destination.slice(0, 200),
      landing_ctas: parseLandingCtas(ctas),
    } as never).eq("code", code).ilike("owner_address", addr),
    addr,
  ) as unknown as { error: { message?: string } | null };
  if (error) throw new Error(error.message || _translateCopy("copy.375b0bb85e71", { defaultValue: "Could not save invite page" }));
}

/** Resolve the wallet's invite code and open the native share sheet. Returns false if unavailable. */
export async function shareInvite(ownerAddress: string, shareName?: string | null): Promise<boolean> {
  const code = await resolveInviteCode(ownerAddress, shareName);
  if (!code) return false;
  const link = buildInviteLink(code, shareName);
  await shareProfile(link, buildInviteMessage(code, link), "invite");
  return true;
}
import { ensureWalletSession } from './wallet-session';
