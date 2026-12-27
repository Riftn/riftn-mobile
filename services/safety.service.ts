/** Link and file checks, and reports (/api/safety). A server without them answers nothing, never an error. */
import { apiClient } from '../libs/api.client';

export interface LinkCheck {
  url: string;
  host: string;
  state: 'ok' | 'danger' | 'program';
  reason: 'reported' | 'scam_list' | 'google' | 'program' | null;
  /** A big site everyone knows: opens without asking. */
  trusted: boolean;
  /** Tapping it saves a file instead of opening a page. */
  download: boolean;
}

export interface FileCheck {
  state: 'clean' | 'checking' | 'unchecked' | 'blocked';
  reason: 'virus' | 'program' | 'reported' | 'archive_program' | 'locked_archive' | 'suspicious' | 'careful' | 'too_big' | 'scanner_off' | null;
  archive?: boolean;
}

export type SafetyReason = 'malware' | 'scam' | 'child_abuse' | 'illegal' | 'sexual_content' | 'copyright' | 'spam' | 'other';

const KEEP_MS = 5 * 60_000;
const links = new Map<string, { at: number; answer: Promise<LinkCheck | null> }>();

const ask = async <T,>(path: string, options: Parameters<typeof apiClient.fetch>[1]): Promise<T | null> => {
  const payload = await apiClient.fetch(`/safety/${path}`, { quiet: true, ...options });
  return (payload as { result?: T } | null)?.result ?? null;
};

/** What is known about an address right now. Null when it couldn't be asked. */
export function checkLink(url: string): Promise<LinkCheck | null> {
  const known = links.get(url);
  if (known && Date.now() - known.at < KEEP_MS) return known.answer;
  const answer = ask<LinkCheck[]>('links', { method: 'POST', body: { urls: [url] }, isAuthRequired: false })
    .then((r) => r?.[0] ?? null)
    .catch(() => null);
  if (links.size > 200) links.clear();
  links.set(url, { at: Date.now(), answer });
  // A failed ask is asked again next time.
  void answer.then((a) => { if (!a) links.delete(url); });
  return answer;
}

/** The check on a file sent in a chat, by its Riftn address. */
export const checkFile = (url: string, name: string): Promise<FileCheck | null> =>
  ask<FileCheck>(`file?url=${encodeURIComponent(url)}&name=${encodeURIComponent(name)}`, { method: 'GET', isAuthRequired: false }).catch(() => null);

export const sendSafetyReport = (body: { target: string; postId?: string; reason: SafetyReason; info?: string }) =>
  ask<{ hidden: boolean; already?: boolean }>('report', { method: 'POST', body, isAuthRequired: true });
