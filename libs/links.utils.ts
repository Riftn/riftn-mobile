import i18n from 'i18next';
import { withDeHubLanguage } from './localized-url';
import { Linking } from "react-native";
import * as WebBrowser from "expo-web-browser";
import { supportedNetworks } from "../config/web3.constants";
import { normalizeSocialUrl } from './social-links';
import { parseDehubLink } from './dehub-links';
import { inAppDehubUrl } from './in-app-dehub-url';
import { emitMomentLink, emitStageDeepLink } from './deeplink.events';
import { askBeforeLeaving } from './outside-links';
import { translateCopy as _translateCopy } from '../i18n/copy';

/** Open a Riftn link on its app screen. True when it was handled. */
function openDehubLinkInApp(url: string): boolean {
  const moment = url.trim().match(/^(?:https?:\/\/)?(?:www\.)?(?:dehub\.io|riftn\.com)\/(?:app\/)?moment\/([a-f0-9]{24})\/?(?:\?([^#]*))?(?:#.*)?$/i);
  if (moment && emitMomentLink({ id: moment[1], reply: new URLSearchParams(moment[2] ?? '').get('reply') === '1' })) return true;
  // Voice rooms are sheets, not a page: open them right here, like a moment.
  const room = parseDehubLink(url.trim());
  if (room?.kind === 'stage' && (room.stageId || room.stageShortId)) {
    const seconds = url.match(/[?&]t=(\d{1,6})(?:&|#|$)/)?.[1];
    emitStageDeepLink({
      ...(room.stageId ? { id: room.stageId } : { shortId: Number(room.stageShortId) }),
      ...(seconds ? { startSeconds: Number(seconds) } : {}),
    });
    return true;
  }
  const inApp = inAppDehubUrl(url);
  if (!inApp) return false;
  Linking.openURL(inApp).catch((e) => console.warn('[openDehubLinkInApp] failed', e));
  return true;
}

/**
 * Normalize a raw social input (username or partial/full link) into a full https URL for a given host.
 * @param rawLink username or link (may start with @) e.g. @user, user, https://x.com/user
 * @param host domain host e.g. x.com, instagram.com, t.me
 */
export const getSocialLink = (rawLink: string, host: string): string => {
  const keys: Record<string, string> = {
    'x.com': 'twitterLink', 'twitter.com': 'twitterLink',
    'instagram.com': 'instagramLink', 'youtube.com': 'youtubeLink',
    'tiktok.com': 'tiktokLink', 'facebook.com': 'facebookLink',
    't.me': 'telegramLink', 'discord.com': 'discordLink',
  };
  if (keys[host]) return normalizeSocialUrl(keys[host], rawLink);
  if (!rawLink) return '#';
  let trimmed = rawLink.trim();
  // If already a full URL containing host, just normalize scheme and encode spaces
  if (trimmed.includes(host)) {
    if (!/^https?:\/\//i.test(trimmed)) trimmed = `https://${trimmed}`;
    // Replace spaces with %20
    return trimmed.replace(/\s/g, '%20');
  }
  // Remove protocol remnants if user pasted partial
  trimmed = trimmed.replace(/^https?:\/\//i, '');
  // For discord usernames like name#1234 keep only name portion since discriminator not resolvable without user id
  if (host === 'discord.com' && /#/.test(trimmed)) {
    trimmed = trimmed.split('#')[0];
  }
  // Strip leading @ (except tiktok where we will add one explicitly)
  if (trimmed.startsWith('@')) trimmed = trimmed.slice(1);
  // Remove internal spaces
  trimmed = trimmed.replace(/\s+/g, '');
  // Build segment; for tiktok prefix @ in URL path
  const segment = host === 'tiktok.com' ? `@${trimmed}` : trimmed;
  if (!segment) return '#';
  return `https://${host}/${encodeURIComponent(segment)}`;
};

/** Open an external URL, adding https scheme if absent. */
export async function openExternalLink(rawUrl?: string) {
  if (!rawUrl) return;
  try {
    let url = rawUrl.trim();
    if (url === '#' || url.length < 2) return;
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    if (openDehubLinkInApp(url)) return;
    // Encode any spaces that slipped through
    url = withDeHubLanguage(url.replace(/\s/g, '%20'), i18n.language || 'en');
    await askBeforeLeaving(url, () => Linking.openURL(url).catch((e) => console.warn('[openExternalLink] failed', e)));
  } catch (e) {
    console.warn('[openExternalLink] failed', e);
  }
}

/**
 * Sites people almost always have their own app for. The in-app browser hands
 * these straight to that app, which on Android left an empty browser card
 * behind in recents (a second, black Riftn). Open them directly instead.
 */
const OWN_APP_HOSTS = /(^|\.)(youtube\.com|youtu\.be|youtube-nocookie\.com|tiktok\.com|instagram\.com|spotify\.com|music\.apple\.com|twitch\.tv)$/i;

export function opensInOwnApp(url: string): boolean {
  try {
    return OWN_APP_HOSTS.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

/** Open a URL inside the in-app browser (Expo WebBrowser), falling back to OS if needed. */
export async function openInApp(rawUrl?: string) {
  if (!rawUrl) return;
  try {
    let url = rawUrl.trim();
    if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
    if (openDehubLinkInApp(url)) return;
    url = withDeHubLanguage(url.replace(/\s/g, '%20'), i18n.language || 'en');
    await askBeforeLeaving(url, () => openInAppNow(url));
  } catch (e) {
    console.warn('[openInApp] failed', e);
  }
}

/** A second tap while the page is on its way up is not a stuck one. */
const STUCK_AFTER_MS = 1_500;
let lastOpenAt = 0;

async function openInAppNow(url: string) {
  const sinceLast = Date.now() - lastOpenAt;
  lastOpenAt = Date.now();
  try {
    if (opensInOwnApp(url)) {
      await Linking.openURL(url);
      return;
    }
    try {
      const result = await WebBrowser.openBrowserAsync(url, {
        enableBarCollapsing: true,
        dismissButtonStyle: 'done',
        // Android: keep the browser inside Riftn's own card in recents.
        createTask: false,
      } as any);
      // iPhone: a page that never made it onto the screen still counts as open,
      // and every link after it went nowhere until the app was restarted.
      if (result?.type === 'locked' && sinceLast > STUCK_AFTER_MS) await Linking.openURL(url);
    } catch (e) {
      // Fallback to system browser
      const ok = await Linking.canOpenURL(url);
      if (ok) await Linking.openURL(url);
    }
  } catch (e) {
    console.warn('[openInApp] failed', e);
  }
}

export function getTransactionLink(chainId: number, txHash: string) {
  const chainData = (supportedNetworks as any[]).find(
    (network: any) => network.chainId?.toString() === chainId?.toString()
  );
  if (!chainData) return null;
  if (txHash) {
    return `${chainData.explorerUrl}/tx/${txHash}`;
  }
  return `${chainData.explorerUrl}`;
}

export type SocialPlatform = "facebook" | "instagram" | "twitter" | "x" | "discord" | "tiktok" | "youtube" | "telegram";

/**
 * Trim, and give a pasted link without https:// its protocol back
 * ("t.me/@name", "www.instagram.com/name"), so it is checked as a link
 * instead of being glued onto the site address as a handle. Also drops an
 * @ right after the site ("t.me/@name" -> "t.me/name"); TikTok keeps it.
 */
const trimInput = (v: string) => {
  let out = (v || "").trim();
  if (!/^https?:\/\//i.test(out) && /^(www\.|m\.|mobile\.)?[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}\//i.test(out)) out = `https://${out}`;
  if (!/tiktok\.com/i.test(out)) out = out.replace(/^(https?:\/\/[^/]+\/)@+/i, "$1");
  return out;
};
const stripAtAndSlash = (v: string) => trimInput(v).replace(/^@+/, "").replace(/^\/+/, "").replace(/\/+$/, "");
const hasProtocol = (v: string) => /^https?:\/\//i.test(v);

const asUrl = (base: string, handle: string) => `${base}/${stripAtAndSlash(handle)}`;

const validators = {
  facebook(urlOrHandle: string) {
    const v = trimInput(urlOrHandle);
    if (!v) return { valid: true, normalized: "" };
    const normalized = hasProtocol(v) ? v : asUrl("https://facebook.com", v);
    const re = /^https?:\/\/(www\.|m\.|mobile\.)?facebook\.com\/[A-Za-z0-9\.]{3,}(?:\/?|$)/i;
    return re.test(normalized)
      ? { valid: true, normalized }
      : { valid: false, normalized: v, reason: _translateCopy("copy.eeb22fa8250a", { defaultValue: "Enter a Facebook page or profile link" }) };
  },
  instagram(urlOrHandle: string) {
    const v = trimInput(urlOrHandle);
    if (!v) return { valid: true, normalized: "" };
    const normalized = hasProtocol(v) ? v : asUrl("https://instagram.com", v);
    const re = /^https?:\/\/(www\.|m\.)?instagram\.com\/[A-Za-z0-9._]{1,30}(?:\/?|$)/i;
    return re.test(normalized)
      ? { valid: true, normalized }
      : { valid: false, normalized: v, reason: _translateCopy("copy.fcf6c0caef78", { defaultValue: "Enter a valid instagram.com username or handle" }) };
  },
  twitter(urlOrHandle: string) {
    const v = trimInput(urlOrHandle);
    if (!v) return { valid: true, normalized: "" };
    const normalized = hasProtocol(v) ? v : asUrl("https://x.com", v);
    const re = /^https?:\/\/(www\.|m\.|mobile\.)?(x\.com|twitter\.com)\/[A-Za-z0-9_]{1,15}(?:\/?|$)/i;
    return re.test(normalized)
      ? { valid: true, normalized }
      : { valid: false, normalized: v, reason: _translateCopy("copy.8a97e490255b", { defaultValue: "Enter a valid x.com/twitter.com username or handle" }) };
  },
  discord(urlOrCode: string) {
    const v = trimInput(urlOrCode);
    if (!v) return { valid: true, normalized: "" };
    let normalized = v;
    if (!hasProtocol(v)) {
      const code = stripAtAndSlash(v);
      normalized = `https://discord.gg/${code}`;
    }
    const re = /^https?:\/\/(www\.)?discord\.(gg|com)\/(invite\/)?[A-Za-z0-9-]{2,}|^https?:\/\/discord\.com\/users\/[0-9]+$/i;
    return re.test(normalized)
      ? { valid: true, normalized }
      : { valid: false, normalized: v, reason: _translateCopy("copy.b584d48db4f3", { defaultValue: "Enter a valid discord.gg invite or discord.com/users link" }) };
  },
  tiktok(urlOrHandle: string) {
    const v = trimInput(urlOrHandle);
    if (!v) return { valid: true, normalized: "" };
    let handle = stripAtAndSlash(v);
    const normalized = hasProtocol(v) ? v : `https://tiktok.com/@${handle}`;
    const re = /^https?:\/\/(www\.|m\.|vm\.)?tiktok\.com\/@[A-Za-z0-9_.]{1,24}(?:\/?|$)/i;
    return re.test(normalized)
      ? { valid: true, normalized }
      : { valid: false, normalized: v, reason: _translateCopy("copy.bbcf8a431fb3", { defaultValue: "Enter a TikTok username or profile link" }) };
  },
  youtube(urlOrHandle: string) {
    const v = trimInput(urlOrHandle);
    if (!v) return { valid: true, normalized: "" };
    const normalized = hasProtocol(v) ? v : asUrl("https://youtube.com", v);
    const re = /^https?:\/\/(www\.|m\.)?(youtube\.com|youtu\.be)\/(channel\/|c\/|@)?[A-Za-z0-9_-]{1,}(?:\/?|$)/i;
    return re.test(normalized)
      ? { valid: true, normalized }
      : { valid: false, normalized: v, reason: _translateCopy("copy.06cbf3db335f", { defaultValue: "Enter a YouTube channel link or @name" }) };
  },
  telegram(urlOrHandle: string) {
    const v = trimInput(urlOrHandle);
    if (!v) return { valid: true, normalized: "" };
    const normalized = hasProtocol(v) ? v : asUrl("https://t.me", v);
    const re = /^https?:\/\/(www\.)?(t\.me|telegram\.me)\/[A-Za-z0-9_]{3,32}(?:\/?|$)/i;
    return re.test(normalized)
      ? { valid: true, normalized }
      : { valid: false, normalized: v, reason: _translateCopy("copy.ef1c9dfc5e83", { defaultValue: "Enter a valid Telegram username or t.me link" }) };
  },
} as const;

export const validateSocial = (platform: SocialPlatform, value: string) => {
  switch (platform) {
    case "facebook":
      return validators.facebook(value);
    case "instagram":
      return validators.instagram(value);
    case "twitter":
    case "x":
      return validators.twitter(value);
    case "discord":
      return validators.discord(value);
    case "tiktok":
      return validators.tiktok(value);
    case "youtube":
      return validators.youtube(value);
    case "telegram":
      return validators.telegram(value);
    default:
      return { valid: true, normalized: trimInput(value) };
  }
};


export default { getSocialLink, openExternalLink, openInApp, getTransactionLink };
