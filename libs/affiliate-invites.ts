/**
 * Email invites from the Affiliate screen. The API (riftn-backend
 * `affiliate/invites`) owns every limit; this file only reads a paste the
 * same way the server will, so the count on screen matches what is sent.
 *
 * Mirrored on the web at src/lib/affiliate-invites.ts; keep both in sync.
 */
import { apiClient } from "./api.client";

export const AFFILIATE_INVITE_MAX = 50;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type ParsedInvitePaste = { emails: string[]; invalid: string[] };

/** One address per line, commas, semicolons or "Name <a@b.co>" — all fine. */
export function parseInvitePaste(text: string): ParsedInvitePaste {
  const seen = new Set<string>();
  const emails: string[] = [];
  const invalid: string[] = [];
  for (const part of text.split(/[\s,;]+/)) {
    const piece = part.replace(/^[<("'[]+|[>)"'\].]+$/g, "").trim();
    if (!piece || !piece.includes("@")) continue;
    const email = piece.toLowerCase();
    const [local = ""] = email.split("@");
    if (!EMAIL_RE.test(email) || local.length > 64 || email.length > 254) {
      invalid.push(piece);
      continue;
    }
    if (seen.has(email)) continue;
    seen.add(email);
    emails.push(email);
  }
  return { emails, invalid };
}

export type AffiliateInviteRow = { email: string; sentAt: string | null; joinedAt: string | null };

export type AffiliateInviteState = {
  /** False until the invite mailer is live: the screen shows "coming shortly". */
  available: boolean;
  limit: number;
  remaining: number;
  total: number;
  joined: number;
  invites: AffiliateInviteRow[];
};

export type AffiliateInviteSkipReason = "invalid" | "unavailable" | "over_limit" | "failed";

export type AffiliateInviteSendResult = {
  sent: string[];
  skipped: Array<{ email: string; reason: AffiliateInviteSkipReason }>;
  remaining: number;
};

export async function loadAffiliateInvites(): Promise<AffiliateInviteState> {
  const res = await apiClient.get<{ status: boolean; result: AffiliateInviteState }>("/affiliate/invites", {
    isAuthRequired: true,
    quiet: true,
  });
  return res.result;
}

export async function sendAffiliateInvites(emails: string[], lang: string): Promise<AffiliateInviteSendResult> {
  const res = await apiClient.post<{ status: boolean; result: AffiliateInviteSendResult }>(
    "/affiliate/invites",
    { emails, lang },
    // Up to 50 emails go out in one request.
    { isAuthRequired: true, timeoutMs: 90_000 },
  );
  return res.result;
}
