/** The app half of the website's src/lib/file-safety.ts: asking before a file somebody else posted lands on this device. */
import type { FileCheck } from '../services/safety.service';

export interface FileToSave {
  name: string;
  /** Its Riftn address, when the check still has to be asked for. */
  url?: string;
  /** What the server already said about it. */
  check?: FileCheck | null;
  /** End-to-end encrypted: nobody but the two of them can look inside. */
  sealed?: boolean;
  /** What a report is about: `post:<id>`, `share:<slug>` or an address. */
  reportTarget?: string;
  postId?: string;
  save: () => void;
}

/** Shows as itself and can't run anything. */
const PLAIN = /\.(?:jpe?g|png|gif|webp|avif|heic|bmp|mp4|m4v|mov|webm|mkv|mp3|m4a|aac|wav|flac|ogg|opus|txt|md|csv|srt|vtt|pdf|epub)$/i;
export const isPlainFile = (name: string) => PLAIN.test(name.trim());

type Ask = { file: FileToSave } | { report: SafetyReportTarget };
export interface SafetyReportTarget { target: string; postId?: string; name: string }

let host: ((ask: Ask) => void) | null = null;
export function setSafetyHost(fn: typeof host): void { host = fn; }

/** Saves a file that is known to be fine, and asks about any other. */
export function saveWithCare(file: FileToSave): void {
  if ((file.check?.state === 'clean' && !file.check.reason && isPlainFile(file.name)) || !host) file.save();
  else host({ file });
}

export const openSafetyReport = (report: SafetyReportTarget): void => { host?.({ report }); };
