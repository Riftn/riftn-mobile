import { Platform } from "react-native";
import Constants from "expo-constants";
import env from "../config/env";
import { createAuthHeaders } from "../libs/auth.utils";
import { tokenRefreshManager } from "../libs/token-refresh";
import { translateCopy as _translateCopy } from "../i18n/copy";
import { checkBufferedUploadSize } from "./upload-limits";
import { CONNECTION_LOST } from "./upload-again";

const APP_VERSION = Constants.expoConfig?.version ?? "1.0.0";
const PLATFORM = Platform.OS;
const API_BASE_URL = env.API_URL;

const UPLOAD_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes

/** A failed upload, carrying the HTTP status and the body's `code` when there was one. */
export type XhrUploadError = Error & { status?: number; code?: string };

export interface XhrUploadOptions {
  endpoint: string;
  formData: FormData;
  onProgress?: (fraction: number) => void;
  abortRef?: { current: boolean };
  /** Recheck a queued upload after asynchronous preparation. */
  canStart?: () => boolean;
  /** Unwrap `{ result: … }` envelopes — mirrors dehubweb authedUpload. Default true. */
  unwrapResult?: boolean;
}

/** Normalize mint/upload API payloads (`{ result }`, `{ data }`, or flat). */
export function unwrapUploadResponse<T = any>(res: unknown, unwrapResult = true): T {
  const raw = (res as any)?.data ?? res;
  if (!unwrapResult) return raw as T;
  return ((raw as any)?.result ?? raw) as T;
}

/** What an upstream Solana RPC 429 is reported as. Also recognised by `isRateLimitUploadError`. */
const solanaRateLimitMessage = () =>
  _translateCopy("copy.f69016ffb3fc", { defaultValue: "Posting to Solana is busy right now. Try again in a few minutes, or pick Base or BNB to post now." });

/** True when a thrown/rejected upload error looks like an upstream Solana RPC 429. */
export function isRateLimitUploadError(message?: string): boolean {
  if (!message) return false;
  const lower = message.toLowerCase();
  return (
    lower.includes("429") ||
    lower.includes("rate limit") ||
    lower.includes("too many requests") ||
    lower.includes("busy right now") ||
    // The message below in the reader's language, so retries still fire outside English.
    message.includes(solanaRateLimitMessage())
  );
}

/** Turn backend mint/upload error bodies into a user-facing message. */
export function formatUploadErrorMessage(body: any, fallback: string): string {
  if (body?.code === "UPLOAD_CAPACITY" || body?.code === "UPLOAD_TOO_LARGE") {
    return typeof body.message === "string" ? body.message : fallback;
  }
  const parts = [body?.message, body?.msg, body?.error_msg, body?.error]
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0)
    .join(" ");

  const lower = parts.toLowerCase();
  if (isRateLimitUploadError(lower)) {
    return solanaRateLimitMessage();
  }
  if (lower.includes("insufficient") && lower.includes("sol")) {
    return _translateCopy("copy.8545ef1f05c7", { defaultValue: "Insufficient SOL for transaction fees. Add a small amount of SOL to your wallet and try again." });
  }

  return body?.msg || body?.error_msg || body?.message || fallback;
}

export async function xhrUploadFormData<T = any>(
  opts: XhrUploadOptions,
): Promise<T> {
  if (opts.abortRef?.current || opts.canStart?.() === false) throw new Error("Upload cancelled");
  await checkBufferedUploadSize(opts.formData);
  await tokenRefreshManager.ensureFreshToken();
  const authHeaders = await createAuthHeaders();

  if (opts.abortRef?.current || opts.canStart?.() === false) throw new Error("Upload cancelled");
  const url = `${API_BASE_URL}${opts.endpoint}`;

  return new Promise<T>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    let settled = false;
    let abortTimer: ReturnType<typeof setInterval> | undefined;

    const settle = (fn: () => void) => {
      if (settled) return;
      settled = true;
      if (abortTimer) clearInterval(abortTimer);
      fn();
    };

    xhr.open("POST", url);
    xhr.setRequestHeader("Accept", "application/json");
    xhr.setRequestHeader("X-Client-Type", "mobile");
    xhr.setRequestHeader("X-Platform", PLATFORM);
    xhr.setRequestHeader("X-App-Version", APP_VERSION);

    for (const [key, value] of Object.entries(authHeaders)) {
      xhr.setRequestHeader(key, value);
    }

    xhr.timeout = UPLOAD_TIMEOUT_MS;
    xhr.responseType = "text";

    if (xhr.upload && opts.onProgress) {
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && opts.onProgress) {
          const frac = Math.min(e.loaded / e.total, 1);
          opts.onProgress(frac);
        }
      };
    }

    xhr.onload = () => {
      settle(() => {
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const parsed = JSON.parse(xhr.responseText);
            resolve(unwrapUploadResponse<T>(parsed, opts.unwrapResult !== false));
          } catch {
            reject(new Error("Invalid JSON response from server"));
          }
        } else {
          let msg = _translateCopy("copy.c5fcf1849ea8", { defaultValue: "Upload failed ({{value1}})", value1: xhr.status });
          let body: any;
          try {
            body = JSON.parse(xhr.responseText);
            msg = formatUploadErrorMessage(body, msg);
          } catch {}
          // msg is a one-line summary; the rest of the body is usually where
          // the actual cause (a validation error, a chain-specific reason) is.
          console.error(`[xhr-upload] ${opts.endpoint} failed (${xhr.status})`, body ?? xhr.responseText);
          const err: XhrUploadError = new Error(msg);
          err.status = xhr.status;
          if (typeof body?.code === "string") err.code = body.code;
          reject(err);
        }
      });
    };

    xhr.onerror = () => {
      settle(() => {
        const err: XhrUploadError = new Error(_translateCopy("copy.ad73ec994362", { defaultValue: "Network error during upload" }));
        err.code = CONNECTION_LOST;
        reject(err);
      });
    };

    xhr.ontimeout = () => {
      settle(() => reject(new Error(_translateCopy("copy.4415167f2cdc", { defaultValue: "The upload took too long" }))));
    };

    if (opts.abortRef || opts.canStart) {
      abortTimer = setInterval(() => {
        if (opts.abortRef?.current || opts.canStart?.() === false) {
          settle(() => reject(new Error("Upload cancelled")));
          xhr.abort();
        }
      }, 500);
    }

    try {
      xhr.send(opts.formData);
    } catch (error) {
      settle(() => reject(error));
    }
  });
}
