// Supabase Auth identity layer — mirrors cosmic-echo-hero's use of Supabase
// purely as an identity/OTP provider. The Riftn backend handshake (sign a
// message with the local wallet, POST /mobile/auth) stays unchanged; this
// module only establishes *who the person is* before a local wallet is
// provisioned/reused for them.
import * as WebBrowser from "expo-web-browser";
import * as Linking from "expo-linking";
import { Platform } from "react-native";
import { supabase } from "../supabase";
import { createLogger } from "../../libs/logger";
import { advanceAuthTrace, beginAuthTrace } from '../../libs/auth-trace';
import { translateCopy as _translateCopy } from '../../i18n/copy';
import { serverAuthText } from "../../libs/auth-error-text";
import { clearSignInPageOpened, markSignInPageOpened } from "../../libs/oauth-cold-start";

const log = createLogger("supabaseAuth");

/** OAuth redirect URI — must not depend on Constants.linkingUri being set. */
function getOAuthRedirectUri(): string {
  try {
    return Linking.createURL("auth-callback");
  } catch (e) {
    log.warn("getOAuthRedirectUri:createURL:error", e);
  }
  // Bare/dev-client fallback when expo-linking can't resolve hostUri
  // (Constants.linkingUri undefined → removeScheme(undefined).replace(...) crash).
  return "dehub://auth-callback";
}

/** Faster than anyone can close a sign-in page they were shown. */
const INSTANT_CLOSE_MS = 1200;

async function preferredBrowserPackage(): Promise<string | undefined> {
  try {
    const browsers = await WebBrowser.getCustomTabsSupportingBrowsersAsync?.();
    if (!browsers) return undefined;
    if (browsers.browserPackages?.includes("com.android.chrome")) return "com.android.chrome";
    return browsers.preferredBrowserPackage ?? undefined;
  } catch {
    return undefined;
  }
}

/**
 * Opens a sign-in page and waits for it to come back to `redirectTo`.
 *
 * On some Android phones the page closes the instant it opens, before anyone
 * could see it, and comes back as a "cancel": the logs show Google and Apple
 * both "cancelled" in the same second they started, attempt after attempt.
 * That is the phone's default browser failing to host the page, so try once
 * more in Chrome (or the best Custom Tabs browser) inside the app's own task,
 * and if that closes instantly too, say so instead of looking like a tap that
 * did nothing.
 */
async function openSignInPage(url: string, redirectTo: string, label: string): Promise<WebBrowser.WebBrowserAuthSessionResult> {
  // Lets a fresh launch finish this page if Android closes the app while it
  // is open, and nothing else (libs/oauth-cold-start).
  await markSignInPageOpened();
  try {
    return await openSignInPageOnce(url, redirectTo, label);
  } finally {
    await clearSignInPageOpened();
  }
}

async function openSignInPageOnce(url: string, redirectTo: string, label: string): Promise<WebBrowser.WebBrowserAuthSessionResult> {
  const started = Date.now();
  const result = await WebBrowser.openAuthSessionAsync(url, redirectTo);
  if (Platform.OS !== "android" || result.type === "success" || Date.now() - started > INSTANT_CLOSE_MS) {
    return result;
  }
  log.warn(`signIn:${label}:closed-instantly`, { result: result.type, ms: Date.now() - started });
  const browserPackage = await preferredBrowserPackage();
  const retried = Date.now();
  const retry = await WebBrowser.openAuthSessionAsync(url, redirectTo, {
    createTask: false,
    ...(browserPackage ? { browserPackage } : {}),
  });
  if (retry.type !== "success" && Date.now() - retried <= INSTANT_CLOSE_MS) {
    log.error(`signIn:${label}:closed-instantly-again`, { result: retry.type, browserPackage });
    throw new Error(_translateCopy("auth.signInPageWouldNotOpen", {
      defaultValue: "The sign-in page closed before it opened. Try again, or continue with email.",
    }));
  }
  return retry;
}

/** Supabase lets one email code go to an address per minute. */
export const EMAIL_CODE_RESEND_SECONDS = 60;

/**
 * Sends the 6-digit email code. `alreadySent` means one went to this address
 * under a minute ago and is still the live one: Supabase answers "you can only
 * request this after N seconds". That used to show as an error and leave
 * people tapping again until a NEW code went out, which silently killed the
 * code already on its way, so the code "only arrived on the third try".
 */
export async function sendEmailOtp(email: string): Promise<{ alreadySent: boolean; retryInSeconds: number }> {
  beginAuthTrace('email');
  log.trace?.('identity-start');
  const { error } = await supabase.auth.signInWithOtp({
    email: email.trim(),
    options: { shouldCreateUser: true },
  });
  if (error) {
    const wait = String(error.message ?? "").match(/request this after (\d+) seconds?/i);
    if ((error as { code?: string }).code === "over_email_send_rate_limit" || wait) {
      log.trace?.('otp-already-sent');
      return { alreadySent: true, retryInSeconds: wait ? Math.max(1, Number(wait[1])) : EMAIL_CODE_RESEND_SECONDS };
    }
    log.warn("sendEmailOtp:error", error.message);
    throw new Error(serverAuthText(error.message, _translateCopy("copy.b5b241f9894b", { defaultValue: "Failed to send code" })));
  }
  log.trace?.('otp-sent');
  return { alreadySent: false, retryInSeconds: EMAIL_CODE_RESEND_SECONDS };
}

/**
 * Password sign-in for an email identity that has one set.
 *
 * Every other email path here is passwordless (a 6-digit code), which no
 * reviewer or support agent can complete on someone else's behalf. Accounts
 * created by OTP simply have no password, so this grant fails for them with
 * "Invalid login credentials" and the caller falls back to the code flow.
 */
export async function signInWithEmailPassword(
  email: string,
  password: string,
): Promise<string> {
  beginAuthTrace('email-password');
  log.trace?.('identity-start');
  const { data, error } = await supabase.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) {
    log.warn("signInWithEmailPassword:error", error.message);
    throw new Error(serverAuthText(error.message, _translateCopy("copy.4d4ff2e3b9f6", { defaultValue: "Invalid email or password" })));
  }
  const userId = data?.user?.id;
  if (!userId) throw new Error(_translateCopy("copy.d067d2d39ef1", { defaultValue: "Sign-in failed. Please try again." }));
  return userId;
}

/** Verifies the emailed code and returns the Supabase user id. */
export async function verifyEmailOtp(email: string, token: string): Promise<string> {
  log.trace?.('otp-verify-start');
  const { data, error } = await supabase.auth.verifyOtp({
    email: email.trim(),
    token: token.trim(),
    type: "email",
  });
  if (error) {
    log.warn("verifyEmailOtp:error", error.message);
    throw new Error(serverAuthText(error.message, _translateCopy("copy.b7873bf19d98", { defaultValue: "Invalid or expired code" })));
  }
  const userId = data?.user?.id;
  if (!userId) throw new Error(_translateCopy("copy.d067d2d39ef1", { defaultValue: "Sign-in failed. Please try again." }));
  return userId;
}

/**
 * Phone login step 1 — send a 6-digit code.
 *
 * Not supabase.auth.signInWithOtp({ phone }), which is what this used to call.
 * That path needs Supabase's native Phone provider, and the provider is off
 * because routing it to CloudTalk requires Authentication -> Hooks -> Send SMS,
 * a toggle this project's management surface doesn't expose. GoTrue rejects the
 * phone grant outright while it is off, so every mobile phone sign-in failed
 * with "Unsupported phone provider" no matter what the SMS side was doing.
 *
 * The web app hit the same wall and answered it with the request-phone-otp /
 * verify-phone-otp edge functions, which generate, store and check the code
 * themselves and send it through CloudTalk directly. Mobile now uses the same
 * pair, so both clients share one implementation, one rate limit and one
 * message template.
 *
 * `phone` must be E.164 — the function rejects anything else. PhoneLoginFlow
 * enforces the identical regex before we get here.
 */
export async function sendPhoneOtp(
  phone: string,
  proof: { deviceId: string; turnstileToken: string },
  /** `email`: to the address linked to that number, for when the text never came. */
  channel?: 'email',
): Promise<void> {
  beginAuthTrace('phone');
  log.trace?.('identity-start');
  // These functions answer 200 with { error } rather than a non-2xx, because
  // functions.invoke() only surfaces a body on 2xx. Same check as
  // fetchAgoraToken: the transport error first, then the payload error.
  const { data, error } = await supabase.functions.invoke("request-phone-otp", {
    body: { phone: phone.trim(), ...proof, ...(channel ? { channel } : {}) },
  });
  if (error) {
    log.warn("sendPhoneOtp:invoke:error", error.message);
    throw new Error(serverAuthText(error.message, _translateCopy("copy.b5b241f9894b", { defaultValue: "Failed to send code" })));
  }
  if (data?.error) {
    log.warn("sendPhoneOtp:error", data.error);
    throw new Error(serverAuthText(data.error, _translateCopy("copy.b5b241f9894b", { defaultValue: "Failed to send code" })));
  }
}

/**
 * Phone login step 2 — verify the code and return the Supabase user id.
 *
 * verify-phone-otp hands back a real access/refresh pair rather than a user id
 * alone, so the session has to be installed on this client before the id means
 * anything to the callers that follow (wallet provisioning reads the signed-in
 * user). setSession also persists it through AsyncStorage, which is what keeps
 * the user signed in across app launches.
 */
export async function verifyPhoneOtp(phone: string, token: string,
  onVerified?: (userId: string, ticket?: string) => Promise<void>): Promise<string> {
  log.trace?.('otp-verify-start');
  const { data, error } = await supabase.functions.invoke("verify-phone-otp", {
    body: { phone: phone.trim(), code: token.trim() },
  });
  if (error) {
    log.warn("verifyPhoneOtp:invoke:error", error.message);
    throw new Error(serverAuthText(error.message, _translateCopy("copy.b7873bf19d98", { defaultValue: "Invalid or expired code" })));
  }
  if (data?.error) {
    log.warn("verifyPhoneOtp:error", data.error);
    throw new Error(serverAuthText(data.error, _translateCopy("copy.b7873bf19d98", { defaultValue: "Invalid or expired code" })));
  }

  const session = data?.session;
  if (!session?.access_token || !session?.refresh_token) {
    log.warn("verifyPhoneOtp:missing-session");
    throw new Error(_translateCopy("copy.d067d2d39ef1", { defaultValue: "Sign-in failed. Please try again." }));
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
  });
  const userId = sessionData?.session?.user?.id;
  if (sessionError || !userId) {
    log.warn("verifyPhoneOtp:setSession:error", sessionError?.message);
    throw new Error(serverAuthText(sessionError?.message, _translateCopy("copy.d067d2d39ef1", { defaultValue: "Sign-in failed. Please try again." })));
  }
  if (onVerified) await onVerified(userId, data.passkeyTicket);
  return userId;
}

/** Opens an OAuth browser flow for the given provider and returns the Supabase user id. */
async function signInWithOAuthProvider(
  provider: "google" | "apple",
  queryParams?: Record<string, string>,
  onReturned?: () => void
): Promise<string> {
  beginAuthTrace(provider);
  log.trace?.('identity-start');
  const redirectTo = getOAuthRedirectUri();
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider,
    options: {
      redirectTo,
      skipBrowserRedirect: true,
      ...(queryParams ? { queryParams } : {}),
    },
  });
  if (error || !data?.url) {
    log.warn(`signInWith:${provider}:start:error`, error?.message);
    throw new Error(serverAuthText(error?.message, _translateCopy("copy.05eaa93e0944", { defaultValue: "Could not start {{value1}} sign-in", value1: provider })));
  }

  const result = await openSignInPage(data.url, redirectTo, provider);
  log.trace?.('oauth-result', { result: result.type });
  if (result.type !== "success" || !result.url) {
    throw new Error(`${provider} sign-in was cancelled`);
  }
  return sessionFromRedirect(result.url, provider, onReturned);
}

/** Signs in with the session a provider's page sent back to the redirect. */
async function sessionFromRedirect(url: string, provider: string, onReturned?: () => void): Promise<string> {
  // Supabase returns tokens in the URL fragment (#access_token=...&refresh_token=...).
  const fragment = url.split("#")[1] || url.split("?")[1] || "";
  const params = new URLSearchParams(fragment);
  const access_token = params.get("access_token");
  const refresh_token = params.get("refresh_token");
  if (params.get("error") === "access_denied") {
    throw new Error(`${provider} sign-in was cancelled`);
  }
  if (!access_token || !refresh_token) {
    // Supabase sends its reason back the same way (#error_description=...),
    // e.g. when the provider refused or the account could not be saved.
    const reason = params.get("error_description") ?? params.get("error");
    log.warn(`signInWith:${provider}:no-session`, reason);
    throw new Error(serverAuthText(reason, _translateCopy("copy.062a0fdcee55", { defaultValue: "Could not establish session" })));
  }

  onReturned?.();
  const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
    access_token,
    refresh_token,
  });
  if (sessionError || !sessionData?.user?.id) {
    log.warn(`signInWith:${provider}:setSession:error`, sessionError?.message);
    throw new Error(serverAuthText(sessionError?.message, _translateCopy("copy.062a0fdcee55", { defaultValue: "Could not establish session" })));
  }
  advanceAuthTrace('identity-established', sessionData.user.id);
  log.trace?.('identity-established');
  return sessionData.user.id;
}

export async function signInWithGoogle(opts?: { onReturned?: () => void }): Promise<string> {
  // The system browser keeps Google's cookies across app sign-outs, so
  // without this Google silently reuses the last-chosen account —
  // "signing in with a different account" would quietly re-authenticate
  // the previous identity instead of showing the account picker.
  return signInWithOAuthProvider("google", { prompt: "select_account" }, opts?.onReturned);
}

export async function signInWithApple(): Promise<string> {
  beginAuthTrace('apple');
  log.trace?.('identity-start');
  if (Platform.OS === "ios") {
    const AppleAuthentication: typeof import("expo-apple-authentication") = require("expo-apple-authentication");
    const Crypto: typeof import("expo-crypto") = require("expo-crypto");
    const nonce = Crypto.randomUUID();
    const hashedNonce = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce);
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
      ],
      nonce: hashedNonce,
    });
    if (!credential.identityToken) throw new Error(_translateCopy("copy.07933e2265ee", { defaultValue: "Apple sign-in did not return an identity token" }));
    const { data, error } = await supabase.auth.signInWithIdToken({
      provider: "apple",
      token: credential.identityToken,
      nonce,
    });
    if (error || !data.session?.user.id) {
      throw new Error(serverAuthText(error?.message, _translateCopy("copy.e9087037ce05", { defaultValue: "Could not establish Apple sign-in session" })));
    }
    // Apple supplies the name only on the first authorization.
    const fullName = [credential.fullName?.givenName, credential.fullName?.familyName]
      .filter(Boolean).join(" ");
    if (fullName) {
      try {
        const { error: nameError } = await supabase.auth.updateUser({ data: { full_name: fullName } });
        if (nameError) log.warn("apple:name-update:failed", nameError.message);
      } catch {
        // The identity exchange already succeeded. Optional profile metadata
        // must not send a newly authenticated user back to the login screen.
        log.warn("apple:name-update:failed");
      }
    }
    return data.session.user.id;
  }
  return signInWithOAuthProvider("apple");
}

/* ── Telegram ─────────────────────────────────────────────────────────────
 * Telegram is not a Supabase Auth provider — it has no OAuth 2 endpoint at
 * all. What it has is oauth.telegram.org, which authenticates the person and
 * hands back a blob of profile fields signed with the bot token. The
 * telegram-auth edge function is the only thing holding that token, so it is
 * the only thing that can verify the blob and turn it into a session.
 *
 * The awkward part is the return address. Telegram will only redirect to the
 * domain registered against the bot with BotFather, which rules out sending it
 * straight at `dehub://`. So it comes back to riftn.com/auth/telegram?app=1 —
 * a page whose whole job is to bounce the payload at the app's scheme — and
 * openAuthSessionAsync catches that. Both halves have to agree on the path and
 * on the scheme below; the web page is dehubweb src/pages/TelegramAuth.tsx.
 */

/** Registered with BotFather. Not window.location.origin — there is none here. */
const TELEGRAM_WEB_ORIGIN = "https://riftn.com";

/**
 * Hardcoded rather than Linking.createURL, because the bridge page has to name
 * the same scheme and it cannot ask the app what it is. Matches app.json's
 * "scheme": "dehub", so this is the redirect every release build resolves to.
 */
const TELEGRAM_REDIRECT_URI = "dehub://auth-callback";

interface TelegramLoginConfig {
  enabled: boolean;
  botId: string | null;
}

async function fetchTelegramConfig(): Promise<TelegramLoginConfig> {
  const { data, error } = await supabase.functions.invoke("telegram-auth", { method: "GET" });
  if (error) {
    log.warn("telegram:config:error", error.message);
    return { enabled: false, botId: null };
  }
  if (!data?.enabled || !data?.botId) return { enabled: false, botId: null };
  return { enabled: true, botId: String(data.botId) };
}

/** Whether to offer the Telegram row at all — false until a bot is configured. */
export async function isTelegramLoginAvailable(): Promise<boolean> {
  try {
    return (await fetchTelegramConfig()).enabled;
  } catch {
    return false;
  }
}

async function telegramPageUrl(): Promise<string> {
  const config = await fetchTelegramConfig();
  if (!config.enabled || !config.botId) {
    throw new Error(_translateCopy("copy.433f0fdee240", { defaultValue: "Telegram login is not available right now." }));
  }

  const returnTo = `${TELEGRAM_WEB_ORIGIN}/auth/telegram?app=1`;
  return (
    "https://oauth.telegram.org/auth" +
    `?bot_id=${encodeURIComponent(config.botId)}` +
    `&origin=${encodeURIComponent(TELEGRAM_WEB_ORIGIN)}` +
    `&return_to=${encodeURIComponent(returnTo)}` +
    "&embed=0&request_access=write"
  );
}

export async function signInWithTelegram(): Promise<string> {
  beginAuthTrace('telegram');
  log.trace?.('identity-start');
  const result = await openSignInPage(await telegramPageUrl(), TELEGRAM_REDIRECT_URI, "telegram");
  if (result.type !== "success" || !result.url) {
    throw new Error("Telegram sign-in was cancelled");
  }
  return sessionFromTelegramRedirect(result.url);
}

/**
 * Telegram's signed answer, for adding Telegram to the account that is signed
 * in. Null when the page was closed. Opened without marking a sign-in as
 * started: if Android closes the app meanwhile, the answer must be dropped and
 * not finished as a sign-in to whatever account that Telegram opens.
 */
export async function requestTelegramPayload(): Promise<string | null> {
  const result = await openSignInPageOnce(await telegramPageUrl(), TELEGRAM_REDIRECT_URI, "telegram-link");
  if (result.type !== "success" || !result.url) return null;
  return new URLSearchParams(result.url.split("#")[1] || "").get("tgAuthResult");
}

async function sessionFromTelegramRedirect(url: string): Promise<string> {
  // The bridge page puts the payload in the FRAGMENT, the way Telegram hands
  // it over — it never belongs in a query string, where it would be written to
  // every server log between here and there.
  const fragment = url.split("#")[1] || "";
  const tgAuthResult = new URLSearchParams(fragment).get("tgAuthResult");
  if (!tgAuthResult) {
    throw new Error("Telegram sign-in was cancelled");
  }

  const { data, error } = await supabase.functions.invoke("telegram-auth", {
    body: { tgAuthResult },
  });
  if (error) {
    log.warn("telegram:exchange:invoke:error", error.message);
    throw new Error(serverAuthText(error.message, _translateCopy("copy.79c2eecb4e83", { defaultValue: "Telegram sign-in failed. Please try again." })));
  }
  if (data?.error) {
    log.warn("telegram:exchange:error", data.error);
    throw new Error(serverAuthText(data.error, _translateCopy("copy.79c2eecb4e83", { defaultValue: "Telegram sign-in failed. Please try again." })));
  }

  const session = data?.session;
  if (!session?.access_token || !session?.refresh_token) {
    log.warn("telegram:missing-session");
    throw new Error(_translateCopy("copy.79c2eecb4e83", { defaultValue: "Telegram sign-in failed. Please try again." }));
  }

  const { data: sessionData, error: sessionError } = await supabase.auth.setSession({
    access_token: session.access_token,
    refresh_token: session.refresh_token,
  });
  const userId = sessionData?.session?.user?.id;
  if (sessionError || !userId) {
    log.warn("telegram:setSession:error", sessionError?.message);
    throw new Error(serverAuthText(sessionError?.message, _translateCopy("copy.79c2eecb4e83", { defaultValue: "Telegram sign-in failed. Please try again." })));
  }
  return userId;
}

/**
 * Finishes a sign-in page that came back to a fresh launch, after Android
 * closed the app while the page was open (libs/oauth-cold-start). Same steps
 * as the sign-in that opened it, which is gone with the old launch.
 */
export async function finishSignInCallback(url: string): Promise<string> {
  const telegram = !!new URLSearchParams(url.split("#")[1] || "").get("tgAuthResult");
  beginAuthTrace(telegram ? "telegram" : "oauth-resumed");
  log.trace?.('identity-resumed');
  return telegram ? sessionFromTelegramRedirect(url) : sessionFromRedirect(url, "oauth");
}

/** The current Supabase session's access token, or null if not signed in. */
export async function getSupabaseAccessToken(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token ?? null;
  } catch (e) {
    log.warn("getSupabaseAccessToken:error", e);
    return null;
  }
}

/** The current Supabase session's user id, or null if not signed in. */
export async function getSupabaseUserId(): Promise<string | null> {
  try {
    const { data } = await supabase.auth.getSession();
    return data?.session?.user?.id ?? null;
  } catch (e) {
    log.warn("getSupabaseUserId:error", e);
    return null;
  }
}

/**
 * web3AuthMeta for the current Supabase user — the join key the Riftn
 * backend stores (as web3AuthMeta.verifierId) to recognize this identity on
 * a future login without a wallet signature. Must match dehubweb's
 * getSupabaseAuthMeta() (verifier: 'dehub-supabase') so an account linked
 * from one platform is recognized from the other.
 */
export async function getSupabaseAuthMeta(): Promise<Record<string, any> | undefined> {
  try {
    const { data } = await supabase.auth.getUser();
    const u = data?.user;
    if (!u) return undefined;
    const md = (u.user_metadata ?? {}) as Record<string, unknown>;
    // Phone and Telegram accounts get a synthetic *.dehub.internal email so
    // they can sign in via password (verify-phone-otp, telegram-auth) — never
    // a real address, so it must never surface as "the user's email". Matched
    // on the suffix, not the one hostname, same as dehubweb.
    const realEmail = u.email?.endsWith(".dehub.internal") ? undefined : u.email;
    // Both sign in through the password grant, so app_metadata says "email"
    // for them; the metadata the edge function stamped is the truth.
    const typeOfLogin =
      (md.provider as string | undefined) ??
      (u.email?.endsWith("@phone.dehub.internal") ? "phone" : undefined) ??
      (u.app_metadata?.provider as string) ??
      "email";
    return {
      typeOfLogin,
      verifier: "dehub-supabase",
      verifierId: u.id,
      email: realEmail ?? (md.email as string | undefined),
      name: (md.full_name as string) ?? (md.name as string) ?? undefined,
      profileImage: (md.avatar_url as string) ?? (md.picture as string) ?? undefined,
    };
  } catch (e) {
    log.warn("getSupabaseAuthMeta:error", e);
    return undefined;
  }
}

/**
 * The name the sign-in provider already gave us, cut to what a display name
 * may hold. For Sign in with Apple it is the name Apple sends only on the first
 * authorization, kept by signInWithApple; App Review rejects asking for it again.
 */
export async function getSignInDisplayName(): Promise<string> {
  const name = (await getSupabaseAuthMeta())?.name;
  return typeof name === "string" ? name.trim().slice(0, 50).trim() : "";
}
