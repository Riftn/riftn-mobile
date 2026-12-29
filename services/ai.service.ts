import { keepChatTurn } from './keep-chat-turn';
import env from '../config/env';
import { getDhbPricePayload } from '../libs/dhbPrice';
import { createLogger } from '../libs/logger';
import { getAuthToken } from '../libs/auth.utils';
import { tokenRefreshManager } from '../libs/token-refresh';
import { requiresImageGeneration, requiresVideoGeneration } from './ai-intent';
import type { CreatorStudioSettings } from '../libs/creatorStudio';
import { translateCopy as _translateCopy } from '../i18n/copy';
import { isImageProviderUnavailable } from '../libs/image-provider-error';
import { AI_CONSENT_DECLINED, aiConsentDeclinedMessage, ensureAiConsent, hasAiConsent } from '../libs/ai-consent';

const log = createLogger('ai.service');

const EDGE_BASE = env.SUPABASE_EDGE_BASE_URL;

/**
 * Asks for permission to use third-party AI (App Store build only) before a
 * request the user started. Throws when the answer is no, so the caller's
 * normal error path shows a short note instead of sending anything.
 */
async function requireAiConsent(): Promise<void> {
  if (hasAiConsent() || (await ensureAiConsent())) return;
  throw new AIServiceError(aiConsentDeclinedMessage(), 0, AI_CONSENT_DECLINED);
}

/**
 * Headers the paid AI functions authenticate against.
 *
 * `generate-image`, `generate-video` and `fal-ai-tools` all run
 * through `_shared/ai-payment-guard.ts`, which requires a Riftn token in
 * `x-dehub-token` and answers 401 without one. Until this existed, mobile paid
 * DHB to the treasury from the paywall sheet and then got a 401 from the
 * generation itself — the money went and nothing came back.
 *
 * The wallet header is only a cross-check; the server takes the address off the
 * verified token, so a mismatch is a 403 rather than a silent substitution.
 */
export async function dehubAuthHeaders(
  walletAddress?: string | null,
): Promise<Record<string, string>> {
  await tokenRefreshManager.ensureFreshToken();
  const token = await getAuthToken();
  if (!token) return {};
  // x-dehub-client tells the server this is a store app, which never gets
  // the web-only (adult-capable) models.
  const headers: Record<string, string> = { 'x-dehub-token': token, 'x-dehub-client': 'app' };
  if (walletAddress) headers['x-wallet-address'] = walletAddress.toLowerCase();
  return headers;
}

/**
 * Who is asking, for the free text tools. When the creator saved their own AI
 * key in Settings the server runs the job on it; signed out sends nothing.
 */
export async function ownKeyHeaders(): Promise<Record<string, string>> {
  const token = await getAuthToken();
  return token ? { 'x-dehub-token': token, 'x-dehub-client': 'app' } : {};
}

export interface AIChatMessage {
  lyricsPostId?: number;
  /**
   * Stable id for turns that get patched in place later — a video render or an
   * async fal.ai tool finishing. Web keys every message; here it is optional so
   * conversations saved before this existed still load.
   */
  id?: string;
  role: 'user' | 'assistant';
  content: string;
  /** Set on the reply that is still streaming in (never saved). */
  isStreaming?: boolean;
  imageUrl?: string;
  videoUrl?: string;
  audioUrl?: string;
  modelUrl?: string;
  /** Base64 or file URI of an image the user attached to this turn. */
  attachedImage?: string;
  /** The turn being made right now, before there is anything to save (never saved). */
  making?: { kind: 'image' | 'video' | 'model3d'; prompt: string; maker: string };
  /** True while a video is still rendering; `videoPredictionId` polls it. */
  isVideoGenerating?: boolean;
  videoPredictionId?: string;
  videoProvider?: string;
  videoFalAppId?: string;
  /** True while an async fal.ai tool is still running. */
  isToolProcessing?: boolean;
  toolRequestId?: string;
  toolAppId?: string;
  toolType?: string;
  /** Creator library id the server archived this result under, so the app skips its own copy. */
  libraryId?: string;
  /** Set on a failed turn so the bubble can offer a retry. */
  isError?: boolean;
  /**
   * Creator template this turn was sent under (`libs/creatorTemplates`).
   * `content` holds only the subject the person typed; the scaffold is applied
   * when the turn is routed, so a retry routes it the same way.
   */
  templateId?: string;
  creatorSettings?: CreatorStudioSettings;
  /** Account that submitted a Creator turn; prevents stale history being saved into a different library. */
  creatorOwner?: string;
  creatorAssetScheme?: 'results-v1';
  /** A swap the assistant read out of the request, confirmed by the user on a card. */
  swapAction?: AssistantSwapAction;
}

/** general-ai-chat's swap intent: token addresses on Base (`0x0` is native ETH). */
export interface AssistantSwapAction {
  tokenIn: string;
  tokenOut: string;
  tokenInSymbol: string;
  tokenOutSymbol: string;
  amount: string;
  amountType: 'input' | 'output';
}

export interface AIPostContext {
  type?: 'image' | 'video' | 'live' | 'post';
  author?: string;
  authorUsername?: string;
  caption?: string;
  title?: string;
  game?: string;
  viewers?: string;
  thumbnail?: string;
  imageUrl?: string;
  categories?: string[];
  views?: number;
  likes?: number;
  dislikes?: number;
  comments?: number;
  tips?: number;
  reposts?: number;
  duration?: string;
  createdAt?: string;
  isPayPerView?: boolean;
  ppvAmount?: number;
  ppvCurrency?: string;
  isLockContent?: boolean;
  lockAmount?: number;
  lockCurrency?: string;
  isBounty?: boolean;
  bountyAmount?: number;
  bountyCurrency?: string;
  isLive?: boolean;
  imageCount?: number;
}

export interface AIUserContext {
  username?: string;
  displayName?: string;
  walletAddress?: string;
  followers?: number;
  following?: number;
  postsCount?: number;
  likesReceived?: number;
  badgeBalance?: number;
  tipsReceived?: number;
  tipsSent?: number;
  staked?: number;
  leaderboardRank?: number;
  leaderboardBalance?: number;
}

export type AIStyle =
  | 'normal'
  | 'daddy'
  | 'mommy'
  | 'big-brother'
  | 'lil-bro'
  | 'big-sister'
  | 'little-sister'
  | 'old-english'
  | 'cockney'
  | 'celtic'
  | 'scouse'
  | 'wild-west'
  | 'asian-uncle'
  | 'russian-mafia'
  | 'pirate'
  | 'alien'
  | 'e-girl'
  | 'chad'
  | 'hopeless-romantic'
  | 'conservative'
  | 'liberal'
  | 'antifa'
  | 'capitalist'
  | 'socialist'
  | 'neocon'
  | 'feminist'
  | 'progressive'
  | 'nationalist'
  | 'communist';

/** Text-enhancement modes accepted by the shared `enhance-text` edge function. */
export type EnhanceMode = 'spellcheck' | 'grammar' | 'style' | 'build-request' | 'expand';

/**
 * Enhance post copy through the same `enhance-text` edge function dehubweb's
 * post composer uses, so both apps produce identical results for a given
 * mode/style. The function is public (IP rate-limited); the token only lets it
 * run on the creator's own AI key when they saved one.
 */
export async function enhanceText(
  text: string,
  mode: EnhanceMode = 'spellcheck',
  style?: string,
  signal?: AbortSignal,
): Promise<string> {
  await requireAiConsent();
  const res = await fetch(`${EDGE_BASE}/enhance-text`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await ownKeyHeaders()) },
    body: JSON.stringify({ text: text.trim(), mode, style }),
    signal,
  });

  const raw = await res.text();
  let data: any = null;
  try {
    data = JSON.parse(raw);
  } catch {
    log.error('enhanceText: unparseable response', res.status, raw.substring(0, 200));
  }

  if (!res.ok || data?.error) {
    // The function returns a human-readable `error` for rate limits (429) and
    // an unpaid job (402) — surface it rather than a generic failure.
    throw new Error(data?.error || `Failed to process text (${res.status})`);
  }

  // Older deployments silently spellcheck unknown modes.
  if ((mode === 'build-request' || mode === 'expand') && data?.mode !== mode) {
    const err = new Error('Expansion unavailable');
    (err as Error & { code?: string }).code = 'expand-unavailable';
    throw err;
  }
  const enhanced = data?.enhancedText;
  if (typeof enhanced !== 'string' || !enhanced.trim()) {
    throw new Error('Failed to process text');
  }
  return enhanced.trim();
}

export interface VideoSuggestions {
  titles: string[];
  description: string;
  hashtags: string[];
}

/**
 * Composer AI menu > "Suggest title & tags" for a video post: a few small
 * frames (JPEG data URLs) and the draft go to `enhance-text` mode video-meta,
 * the same call web makes, and 3 titles, a description and hashtags come back
 * in the poster's language.
 */
export async function suggestVideoMeta(
  draft: string,
  frames: string[],
  lang: string,
  signal?: AbortSignal,
  /** Seconds into the video for each frame, so the helper reads them in order. */
  frameTimes?: number[],
): Promise<VideoSuggestions> {
  await requireAiConsent();
  const res = await fetch(`${EDGE_BASE}/enhance-text`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(await ownKeyHeaders()) },
    body: JSON.stringify({ mode: 'video-meta', text: draft.trim(), frames, frameTimes, lang }),
    signal,
  });
  const data: any = await res.json().catch(() => null);
  if (!res.ok || !data || data.error) throw new Error(data?.error || `Failed to make suggestions (${res.status})`);
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()) : []);
  const out = { titles: list(data.titles), description: typeof data.description === 'string' ? data.description : '', hashtags: list(data.hashtags) };
  if (!out.titles.length && !out.description && !out.hashtags.length) throw new Error('Failed to make suggestions');
  return out;
}

export type CoachFlagKind = 'ad_hominem' | 'straw_man' | 'false_dilemma' | 'overgeneralisation' | 'hostile_tone';

export interface CoachFlag {
  kind: CoachFlagKind;
  /** The exact words from the draft the flag is about. May be empty. */
  quote: string;
  /** One sentence for the writer. */
  suggestion: string;
}

export type CoachMode = 'coach' | 'commonGround';

const COACH_KINDS: readonly CoachFlagKind[] = ['ad_hominem', 'straw_man', 'false_dilemma', 'overgeneralisation', 'hostile_tone'];
/** The function refuses longer drafts with a 400; the composer caps at this too. */
const COACH_MAX_CHARS = 2000;

/**
 * Tone check on a comment draft through the same `conversation-coach` edge
 * function dehubweb's composer uses. Up to three flags come back, each with
 * the phrase that triggered it and one sentence on how to keep the point
 * without the slip.
 *
 * Resolves to the flags, or null when the coach could not answer. Every
 * failure is silent by design: this is advice beside a Post button that stays
 * live, and a coach that cannot be reached must never look like a comment
 * that cannot be posted. Public (IP rate-limited), so no auth header.
 */
export async function checkConversationTone(text: string, mode: CoachMode = 'coach'): Promise<CoachFlag[] | null> {
  const draft = text.trim().slice(0, COACH_MAX_CHARS);
  if (!draft) return [];
  // Runs on its own beside the composer, so it never asks; without permission
  // it just stays quiet, like any other time the coach can't answer.
  if (!hasAiConsent()) return null;
  try {
    const res = await fetch(`${EDGE_BASE}/conversation-coach`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: draft, mode }),
    });
    if (!res.ok) return null;
    const data: any = await res.json().catch(() => null);
    if (!data || typeof data !== 'object' || !Array.isArray(data.flags)) return null;
    return (data.flags as unknown[])
      .filter((f): f is Record<string, unknown> => !!f && typeof f === 'object')
      .filter((f) => typeof f.kind === 'string' && COACH_KINDS.includes(f.kind as CoachFlagKind))
      .map((f) => ({
        kind: f.kind as CoachFlagKind,
        quote: typeof f.quote === 'string' ? f.quote.trim() : '',
        suggestion: typeof f.suggestion === 'string' ? f.suggestion.trim() : '',
      }))
      .filter((f) => f.suggestion.length > 0)
      .slice(0, 3);
  } catch {
    return null;
  }
}

export type AIModel =
  | 'auto'
  | 'gemini-4-hydrogen'
  | 'gemini-4-neon'
  | 'gemini-4-carbon'
  | 'gpt-5-mini'
  | 'grok-4';

/**
 * Which surface is asking. `assistant` gets the full tool set, including the
 * caller's own account data; `chat` is the public-room bot and is limited to
 * tools that read public data only.
 */
export type AISurface = 'assistant' | 'chat';

export interface AIChatRequest {
  messages: AIChatMessage[];
  style?: AIStyle;
  model?: AIModel;
  isAuthenticated?: boolean;
  userLanguage?: string;
  postContext?: AIPostContext;
  userContext?: AIUserContext;
  dehubToken?: string;
  surface?: AISurface;
  /** Wallet of the asking user — scopes the personal-data tools to them. */
  callerAddress?: string;
}

/** One tool the assistant ran while answering. */
export interface AIToolTraceEntry {
  tool: string;
  args: Record<string, unknown>;
  ok: boolean;
  ms: number;
}

export interface AIChatResponse {
  response: string;
  searchUsed: boolean;
  fallbackUsed: boolean;
  modelUsed: string;
  modelTier: string;
  modelReason: string;
  /** Present when the tool-calling agent handled the request. */
  toolTrace?: AIToolTraceEntry[];
  agentRounds?: number;
}

/**
 * Image model key. Deliberately a string keyed off
 * `config/ai-models.constants.ts` rather than a hand-kept union — the
 * catalogue is 16 models now and grows server-first, and a stale union here
 * only stops the client offering models that already work.
 *
 * The old union carried `grok-aurora` and `gpt-5`, neither of which
 * generate-image has ever accepted. The xAI model's real id is `grok-2-image`.
 */
export type AIImageModel = string;

export interface AIImageRequest {
  clientJobId?: string;
  referenceImageUrls?: string[];
  prompt: string;
  aspectRatio?: string;
  sourceImage?: string;
  conversationHistory?: AIChatMessage[];
  model?: AIImageModel;
  /** Base64 wordmark to composite — the poster studio's brand path. */
  logoImage?: string;
  /**
   * Explicit headline channel. An empty string means "the user chose no
   * headline", so the server must not regex-mine one out of the prompt.
   */
  headline?: string;
  /** 'template' forces the on-brand SM Template banner; 'scene' diffuses. */
  bannerRenderer?: 'template' | 'scene';
  bannerFormat?: 'landscape' | 'square' | 'portrait';
  /** Hash of the DHB transfer that paid for this job. */
  txHash?: string;
  /** Run on one of the wallet's free starter images instead of a transfer. */
  useFree?: boolean;
}

export interface AIImageResponse {
  imageUrl: string;
  text: string;
  success: boolean;
  error?: string;
  safetyBlocked?: boolean;
  clearHistory?: boolean;
  provider?: string;
  model?: string;
  requestedModel?: string;
  fallbackUsed?: boolean;
  /** Authoritative terminal recovery flags from the shared generation journal. */
  paymentRestored?: boolean;
  paymentNotTaken?: boolean;
  savePending?: boolean;
}

export type AIVideoModel = string;

export interface AIVideoRequest {
  clientJobId?: string;
  avatar?: import('../libs/creatorAvatar').AvatarSubmission;
  effect?: string;
  referenceImageUrls?: string[];
  videoUrls?: string[];
  prompt: string;
  model: AIVideoModel;
  sourceImage?: string;
  duration?: string;
  aspectRatio?: string;
  negativePrompt?: string;
  endFrameUrl?: string;
  resolution?: string;
  seed?: number;
  /** Hash of the DHB transfer that paid for this job. */
  txHash?: string;
}

export interface AIVideoResponse {
  status: 'starting' | 'processing' | 'succeeded' | 'failed';
  predictionId: string;
  videoUrl?: string;
  /** Which backend holds this prediction; must be handed back when polling. */
  provider?: string;
  falAppId?: string;
  /** Set once the server has archived the finished render to the creator library. */
  libraryId?: string;
  paymentRestored?: boolean;
  paymentNotTaken?: boolean;
  savePending?: boolean;
  error?: string;
  /** Why the model refused it, see libs/creatorRefusal. */
  reason?: string;
}

export interface AIErrorResponse {
  error: string;
  errorCode?:
    | 'RATE_LIMIT'
    | 'CREDITS_EXHAUSTED'
    | 'UPSTREAM_ERROR'
    | 'TIMEOUT'
    | 'INTERNAL_ERROR'
    | 'UNAUTHENTICATED';
  /** What `_shared/ai-payment-guard.ts` calls it: 'PAYMENT_REQUIRED'. */
  code?: string;
  /** Price of the refused job, returned alongside a 402. */
  priceDhb?: number;
  safetyBlocked?: boolean;
  clearHistory?: boolean;
}

async function edgeFetch<T>(
  functionName: string,
  body: Record<string, unknown>,
  extraHeaders?: Record<string, string>,
): Promise<T> {
  const url = `${EDGE_BASE}/${functionName}`;
  // Serialised once: an image job carries megabytes of base64, and doing it a
  // second time just to log the size blocked the tap for as long again.
  const payload = JSON.stringify(body);
  const payloadSize = payload.length;
  const msgCount = Array.isArray(body.messages) ? body.messages.length : 0;
  const hasPostCtx = !!body.postContext;
  log.debug(`POST ${functionName} | msgs=${msgCount} postCtx=${hasPostCtx} payload=${payloadSize}B`);

  const t0 = Date.now();

  const res = await fetch(url, {
    method: 'POST',
    // Tells the server this is the store app, so web-only models (Venice) are refused.
    headers: { 'Content-Type': 'application/json', 'x-dehub-client': 'app', ...(extraHeaders || {}) },
    body: payload,
  });

  const tNetwork = Date.now() - t0;
  const data = await res.json();
  const tTotal = Date.now() - t0;

  log.debug(`${functionName} | status=${res.status} network=${tNetwork}ms total=${tTotal}ms`);

  if (!res.ok) {
    const err = data as AIErrorResponse;
    log.error(`${functionName} failed (${res.status}) after ${tTotal}ms:`, err.error);
    if (isImageProviderUnavailable(err.error, err.code)) {
      throw providerUnavailable(data);
    }
    throw new AIServiceError(
      err.error || _translateCopy("copy.a2bdedd473a3", { defaultValue: "AI request failed ({{value1}})", value1: res.status }),
      res.status,
      // The payment guard answers `code`, the older functions answer
      // `errorCode`. Read both, or a 402 arrives as an unlabelled failure and
      // the retry loop hammers a charge that will never succeed.
      err.errorCode || err.code || inferErrorCode(res.status),
      err.safetyBlocked,
      err.clearHistory,
      err.priceDhb,
    );
  }

  if (isImageProviderUnavailable(data?.error, data?.code)) {
    throw providerUnavailable(data);
  }
  return data as T;
}

/** The provider is down. When the server put the payment back, say so. */
function providerUnavailable(body: { paymentRestored?: boolean; restoredDhb?: number } | null | undefined): AIServiceError {
  const restored = body?.paymentRestored ? Number(body.restoredDhb) || 0 : 0;
  return new AIServiceError(
    restored > 0
      ? _translateCopy('assistant.errorPaymentReturned', {
        defaultValue: 'This isn’t working right now, and the fault is on our side. Your {{amount}} tokens were not spent. They go toward your next creation, so you won’t pay twice.',
        amount: restored.toLocaleString(),
      })
      : _translateCopy('assistant.errorGeneric', { defaultValue: 'That didn\'t work. Try again.' }),
    503, 'IMAGE_PROVIDER_UNAVAILABLE',
  );
}

function inferErrorCode(status: number): string | undefined {
  if (status === 429) return 'RATE_LIMIT';
  if (status === 402) return 'CREDITS_EXHAUSTED';
  if (status === 401 || status === 403) return 'UNAUTHENTICATED';
  return undefined;
}

/**
 * `edgeFetch` with the paid-endpoint auth headers attached.
 *
 * Status polls go through here too. Polls are not charged — the functions
 * return before the debit when a predictionId is present — but they still have
 * to authenticate.
 */
async function paidEdgeFetch<T>(
  functionName: string,
  body: Record<string, unknown>,
  walletAddress?: string | null,
): Promise<T> {
  return edgeFetch<T>(functionName, body, await dehubAuthHeaders(walletAddress));
}

export class AIServiceError extends Error {
  status: number;
  errorCode?: string;
  safetyBlocked?: boolean;
  clearHistory?: boolean;
  priceDhb?: number;

  constructor(
    message: string,
    status: number,
    errorCode?: string,
    safetyBlocked?: boolean,
    clearHistory?: boolean,
    priceDhb?: number,
  ) {
    super(message);
    this.name = 'AIServiceError';
    this.status = status;
    this.errorCode = errorCode;
    this.safetyBlocked = safetyBlocked;
    this.clearHistory = clearHistory;
    this.priceDhb = priceDhb;
  }
}

/**
 * True when a call was refused over payment rather than a broken request, so
 * callers can send the user back to the paywall instead of a generic error.
 * Mirrors web's `isPaymentRequired`.
 */
export function isPaymentRequired(error: unknown): boolean {
  if (error instanceof AIServiceError) {
    if (error.status === 402) return true;
    if (
      error.errorCode === 'PAYMENT_REQUIRED' ||
      error.errorCode === 'PAYMENT_EXHAUSTED' ||
      error.errorCode === 'PAYMENT_UNVERIFIED' ||
      error.errorCode === 'CREDITS_EXHAUSTED'
    ) {
      return true;
    }
  }
  const message = error instanceof Error ? error.message : String(error ?? '');
  return (
    message.includes('PAYMENT_REQUIRED') ||
    message.includes('PAYMENT_EXHAUSTED') ||
    message.includes('PAYMENT_UNVERIFIED') ||
    message.includes('costs DHB')
  );
}

/**
 * Strip a thread down to what the model is given.
 *
 * Only `role` and `content` travel, exactly as web does it. Sending the stored
 * objects would put every generated image URL — and worse, the base64 data URL
 * of anything the user attached — into the prompt payload on every turn.
 */
export function toChatTurns(messages: AIChatMessage[]): AIChatMessage[] {
  return messages.filter(keepChatTurn).map(({ role, content }) => ({ role, content }));
}

export async function sendAIChat(request: AIChatRequest): Promise<AIChatResponse> {
  await requireAiConsent();
  // The server gives the full model and higher limit only to a verified
  // Riftn token, so every signed-in caller sends it, not just the assistant.
  return edgeFetch<AIChatResponse>('general-ai-chat', {
    ...request,
    dehubToken: request.dehubToken || (await getAuthToken()) || undefined,
    messages: toChatTurns(request.messages),
  } as unknown as Record<string, unknown>);
}

export async function generateImage(
  request: AIImageRequest,
  walletAddress?: string | null,
): Promise<AIImageResponse> {
  await requireAiConsent();
  return paidEdgeFetch<AIImageResponse>(
    'generate-image',
    {
      ...request,
      ...(request.conversationHistory
        ? { conversationHistory: toChatTurns(request.conversationHistory) }
        : {}),
    } as unknown as Record<string, unknown>,
    walletAddress,
  );
}

/**
 * Free starter images left for the signed-in wallet, and the models they run
 * on. The server claims one per job when the request carries `useFree`.
 */
export async function getFreeImages(
  walletAddress?: string | null,
): Promise<{ remaining: number; limit: number; models: string[] }> {
  return paidEdgeFetch<{ remaining: number; limit: number; models: string[] }>('ai-free', {}, walletAddress);
}

export async function startVideoGeneration(
  request: AIVideoRequest,
  walletAddress?: string | null,
): Promise<AIVideoResponse> {
  await requireAiConsent();
  return paidEdgeFetch<AIVideoResponse>(
    'generate-video',
    { ...request, prompt: request.avatar?.prompt ?? request.prompt, clientJobId: request.avatar?.clientJobId ?? request.clientJobId } as unknown as Record<string, unknown>,
    walletAddress,
  );
}
export async function avatarJobState(clientJobId: string): Promise<{ txHash?: string; canStartNew: boolean }> {
  return paidEdgeFetch('generate-video', { avatarStatus: clientJobId });
}

/**
 * Poll a render. `provider` and `falAppId` come back from the start call and
 * have to be handed back — generate-video routes across Replicate, fal and kie,
 * and without them it cannot tell which one holds this prediction.
 */
export async function pollVideoGeneration(
  predictionId: string,
  opts?: { provider?: string; falAppId?: string; walletAddress?: string | null },
): Promise<AIVideoResponse> {
  return paidEdgeFetch<AIVideoResponse>(
    'generate-video',
    {
      predictionId,
      ...(opts?.provider ? { provider: opts.provider } : {}),
      ...(opts?.falAppId ? { falAppId: opts.falAppId } : {}),
    },
    opts?.walletAddress,
  );
}

/* ── fal.ai tools (music, TTS, upscale, background removal, Whisper) ─────── */

export interface AiToolRequest {
  clientJobId?: string;
  sourceAssetId?: string;
  sourceDigest?: string;
  acceptedPriceDhb?: number;
  /** Tool key from `AI_TOOL_MODELS`, e.g. 'minimax-music'. */
  tool: string;
  prompt?: string;
  /** TTS reads this rather than `prompt`. */
  text?: string;
  /** Lyrics for the music tools, kept separate from the style prompt. */
  lyrics?: string;
  tags?: string;
  /** Public URL of the source image for upscale / background removal. */
  image_url?: string;
  /** Public URL of the audio for Whisper. */
  audio_url?: string;
  /** Hash of the DHB transfer that paid for this run. */
  txHash?: string;
  /** 'voice' draws one exchange from a prepaid voice session. */
  purpose?: 'job' | 'voice';
}

export interface AiToolResponse {
  status?: 'succeeded' | 'failed' | 'processing' | 'in_queue' | 'starting';
  /** Present on async tools — poll with `pollAiTool`. */
  requestId?: string;
  appId?: string;
  statusUrl?: string;
  responseUrl?: string;
  imageUrl?: string;
  audioUrl?: string;
  modelUrl?: string;
  /** Whisper transcript. */
  text?: string;
  /** Set once the server has archived the result to the creator library. */
  libraryId?: string;
  error?: string;
  /** Why the model refused it (libs/creatorRefusal), and whether the tokens are back. */
  reason?: string;
  paymentRestored?: boolean;
}

export async function startAiTool(
  request: AiToolRequest,
  walletAddress?: string | null,
): Promise<AiToolResponse> {
  await requireAiConsent();
  return paidEdgeFetch<AiToolResponse>(
    'fal-ai-tools',
    request as unknown as Record<string, unknown>,
    walletAddress,
  );
}

export async function pollAiTool(
  args: { requestId: string; appId: string; statusUrl?: string; responseUrl?: string },
  walletAddress?: string | null,
): Promise<AiToolResponse> {
  return paidEdgeFetch<AiToolResponse>(
    'fal-ai-tools',
    args as unknown as Record<string, unknown>,
    walletAddress,
  );
}

interface Model3dResponse {
  status?: AiToolResponse['status'];
  predictionId?: string;
  falAppId?: string;
  statusUrl?: string;
  responseUrl?: string;
  modelUrl?: string;
  previewImageUrl?: string;
  error?: string;
  reason?: string;
  paymentRestored?: boolean;
}

/** Keep mesh jobs on the same authenticated payment and durable polling path. */
export async function runModel3d(
  args: { model?: string; prompt?: string; sourceImage?: string; textureQuality?: CreatorStudioSettings['textureQuality']; txHash?: string; predictionId?: string; falAppId?: string },
  walletAddress?: string | null,
): Promise<AiToolResponse> {
  if (!args.predictionId) await requireAiConsent();
  const result = await paidEdgeFetch<Model3dResponse>('generate-3d', args, walletAddress);
  return {
    ...result, requestId: result.predictionId, appId: result.falAppId,
    imageUrl: result.previewImageUrl,
  };
}

/* ── Job pricing ─────────────────────────────────────────────────────────── */

export type AiJobKind = 'image' | 'video' | 'model3d' | 'tool';

export interface AiQuoteRequest {
  avatar?: import('../libs/creatorAvatar').AvatarSubmission;
  avatarPrompt?: string;
  kind: AiJobKind;
  modelId: string;
  durationSeconds?: number;
  quality?: 'none' | 'standard' | 'HD';
  quantity?: number;
  resolution?: string;
  hasEndFrame?: boolean;
  hasAudioReferences?: boolean;
  hasVideoReferences?: boolean;
  hasInlineMedia?: boolean;
}

/**
 * What a job will cost, priced by the same code that takes the money.
 *
 * The client deliberately does not work this out: the figure a paywall shows
 * has to be the figure that gets charged, and only the server knows the
 * pricing table. `config/ai-models.constants.ts` keeps indicative numbers for
 * the picker rows and nothing else.
 *
 * No wallet is needed — the price of a model is not private.
 */
export async function quoteAiJob(
  request: AiQuoteRequest,
): Promise<{ priceDhb: number; priceUsd: number }> {
  return paidEdgeFetch<{ priceDhb: number; priceUsd: number }>(
    'ai-quote',
    { ...request } as unknown as Record<string, unknown>,
  );
}



/* ── Payment receipts ────────────────────────────────────────────────────── */

export interface AiPaymentReceipt {
  txHash: string;
  chain: string;
  paidDhb: number;
  remainingDhb: number;
  purpose: string;
  createdAt: string;
}

/**
 * Write a mined transfer down before anything tries to spend it.
 *
 * Until `ai-payment-record` existed, a receipt was only created inside the
 * generation function's payment guard — so a transfer that was signed and
 * mined, but whose generation request never arrived, left DHB in the treasury
 * with no row anywhere saying whose it was. Four payments went that way in the
 * first week of pay-per-job.
 *
 * Idempotent on the hash, and safe to call on a transfer we are not sure
 * landed: the server verifies it against the chain and refuses one it cannot
 * find.
 */
export async function recordAiPayment(
  txHash: string,
  walletAddress?: string | null,
  purpose: 'job' | 'voice' = 'job',
): Promise<AiPaymentReceipt> {
  return paidEdgeFetch<AiPaymentReceipt>('ai-payment-record', { txHash, purpose }, walletAddress);
}

/**
 * DHB this wallet has already paid and not yet spent, newest first.
 *
 * The authority is the server, not the device — which is what makes a payment
 * survive the app being killed, reinstalled, or opened on another phone.
 */
export async function listUnspentAiPayments(
  walletAddress?: string | null,
): Promise<AiPaymentReceipt[]> {
  const res = await paidEdgeFetch<{ payments?: AiPaymentReceipt[] }>(
    'ai-payment-record',
    { action: 'list' },
    walletAddress,
  );
  return res.payments ?? [];
}
/* ── Streaming chat ──────────────────────────────────────────────────────── */

export interface StreamChatHandlers {
  onDelta: (text: string) => void;
  onMeta?: (meta: {
    modelUsed?: string;
    modelTier?: string;
    modelReason?: string;
    fallbackUsed?: boolean;
    toolTrace?: AIToolTraceEntry[];
  }) => void;
  /**
   * Fired while the assistant is looking things up, before any text arrives —
   * so the UI can say what it is doing instead of showing a bare spinner.
   */
  onTool?: (event: { status: 'running' | 'done'; tools: string[] }) => void;
  /** A swap intent. The server answers those with plain JSON instead of a stream. */
  onSwapAction?: (action: AssistantSwapAction) => void;
  onDone: () => void;
  onError: (error: AIServiceError) => void;
}

/** Handle returned by `streamAIChat` so a caller can abandon a stream. */
export interface StreamHandle {
  abort: () => void;
}

/**
 * Token-by-token chat, matching dehubweb's `src/lib/stream-chat.ts`.
 *
 * This is XHR rather than `fetch` on purpose. React Native's fetch is a
 * whatwg-fetch shim over XHR and never populates `response.body`, so the
 * web client's `resp.body.getReader()` loop cannot be ported directly — it
 * would resolve with the whole answer at once, which is exactly the
 * non-streaming behaviour this replaces. XHR's `onprogress` does expose the
 * partial `responseText`, so the SSE frames are parsed out of the growing
 * buffer instead.
 */
export function streamAIChat(
  request: AIChatRequest,
  handlers: StreamChatHandlers,
): StreamHandle {
  const { onDelta, onMeta, onTool, onSwapAction, onDone, onError } = handlers;
  const xhr = new XMLHttpRequest();
  let consumed = 0;
  let carry = '';
  let finished = false;

  const finish = (fn: () => void) => {
    if (finished) return;
    finished = true;
    fn();
  };

  /** Consume whole `data:` lines out of the buffer; keep any partial tail. */
  const drain = (chunk: string) => {
    carry += chunk;
    let newlineIndex: number;
    while ((newlineIndex = carry.indexOf('\n')) !== -1) {
      let line = carry.slice(0, newlineIndex);
      carry = carry.slice(newlineIndex + 1);
      if (line.endsWith('\r')) line = line.slice(0, -1);
      if (!line.startsWith('data: ')) continue;

      const payload = line.slice(6).trim();
      if (payload === '[DONE]') continue;
      try {
        const parsed = JSON.parse(payload);
        if (parsed.__meta) {
          onMeta?.(parsed.__meta);
          continue;
        }
        if (parsed.__tool) {
          onTool?.(parsed.__tool);
          continue;
        }
        const content = parsed?.choices?.[0]?.delta?.content;
        if (typeof content === 'string' && content) onDelta(content);
      } catch {
        // A frame split across two progress events. Put it back and wait for
        // the rest rather than dropping a token.
        carry = `${line}\n${carry}`;
        return;
      }
    }
  };

  xhr.open('POST', `${EDGE_BASE}/general-ai-chat`);
  xhr.timeout = 180_000;
  xhr.setRequestHeader('Content-Type', 'application/json');
  xhr.setRequestHeader('Accept', 'text/event-stream');
  xhr.setRequestHeader('x-dehub-client', 'app');

  xhr.onprogress = () => {
    // A non-200 streams its JSON error body through the same channel; leave it
    // for onload to parse rather than trying to read it as SSE.
    if (xhr.status !== 200) return;
    const text = xhr.responseText || '';
    if (text.length <= consumed) return;
    const chunk = text.slice(consumed);
    consumed = text.length;
    drain(chunk);
  };

  xhr.onload = () => {
    if (xhr.status !== 200) {
      let parsed: AIErrorResponse | null = null;
      try {
        parsed = JSON.parse(xhr.responseText || '{}');
      } catch {
        parsed = null;
      }
      finish(() =>
        onError(
          new AIServiceError(
            parsed?.error || _translateCopy("copy.a2bdedd473a3", { defaultValue: "AI request failed ({{value1}})", value1: xhr.status }),
            xhr.status,
            parsed?.errorCode || parsed?.code || inferErrorCode(xhr.status),
            parsed?.safetyBlocked,
            parsed?.clearHistory,
            parsed?.priceDhb,
          ),
        ),
      );
      return;
    }

    // Flush whatever arrived between the last progress event and completion.
    const text = xhr.responseText || '';
    if (text.length > consumed) {
      drain(text.slice(consumed));
      consumed = text.length;
    }
    // A lenient last pass over the tail. `drain` stops at anything it cannot
    // parse, on the assumption the rest is still coming; nothing is coming now,
    // so a final frame with no trailing newline is read here or lost.
    if (carry.trim()) {
      for (let raw of carry.split('\n')) {
        if (raw.endsWith('\r')) raw = raw.slice(0, -1);
        if (!raw.startsWith('data: ')) continue;
        const payload = raw.slice(6).trim();
        if (payload === '[DONE]') continue;
        try {
          const parsed = JSON.parse(payload);
          if (parsed.__meta) {
            onMeta?.(parsed.__meta);
            continue;
          }
          if (parsed.__tool) {
            onTool?.(parsed.__tool);
            continue;
          }
          const content = parsed?.choices?.[0]?.delta?.content;
          if (typeof content === 'string' && content) onDelta(content);
        } catch {
          // Genuinely truncated. Nothing left to wait for.
        }
      }
      carry = '';
    }

    // A swap intent comes back as one JSON body, not SSE, even on a stream
    // request; without this the reply was empty and the swap lost.
    if (!text.includes('data: ')) {
      try {
        const body = JSON.parse(text) as { response?: string; swapAction?: AssistantSwapAction };
        if (typeof body.response === 'string' && body.response) onDelta(body.response);
        if (body.swapAction) onSwapAction?.(body.swapAction);
      } catch {
        // Not JSON either; nothing more to read.
      }
    }

    finish(onDone);
  };

  xhr.onerror = () => {
    finish(() => onError(new AIServiceError(_translateCopy("copy.3f64cf58aa44", { defaultValue: "Network error talking to the assistant" }), 0)));
  };

  xhr.ontimeout = () => {
    finish(() => onError(new AIServiceError(_translateCopy("copy.264b16cff6be", { defaultValue: "The assistant took too long to answer" }), 0, 'TIMEOUT')));
  };

  const send = () =>
    xhr.send(
      JSON.stringify({ ...request, messages: toChatTurns(request.messages), stream: true }),
    );
  if (hasAiConsent()) {
    send();
  } else {
    ensureAiConsent().then((allowed) => {
      if (finished) return;
      if (allowed) send();
      else finish(() => onError(new AIServiceError(aiConsentDeclinedMessage(), 0, AI_CONSENT_DECLINED)));
    });
  }

  return {
    abort: () => {
      if (finished) return;
      finished = true;
      try {
        xhr.abort();
      } catch {
        // Already settled.
      }
    },
  };
}

/** One turn of chat context handed to the reply drafter. */
export interface SmartReplyTurn {
  from: 'me' | 'them';
  name?: string;
  text: string;
}

export interface SmartReplySuggestion {
  /** 2-4 words naming the move — "Turn it back". This is what users read. */
  label: string;
  /** The reply itself, inserted into the composer on tap. */
  text: string;
}

export interface SmartReplyResponse {
  suggestions: SmartReplySuggestion[];
  /** 'awaiting-reply' when the user sent last — an empty list, not a failure. */
  reason?: string;
}

/**
 * Drafts two replies to the newest incoming message.
 *
 * Shares the `suggest-replies` edge function with dehubweb, so both apps
 * suggest the same thing for the same thread. Trimming and the safety rails
 * live server side; callers just hand over the tail of the conversation,
 * oldest first.
 */
export async function suggestReplies(
  thread: SmartReplyTurn[],
  peerName?: string,
): Promise<SmartReplyResponse> {
  // Fires on its own as messages arrive, so it never asks. Turning smart
  // replies on is where permission is asked for.
  if (!hasAiConsent()) return { suggestions: [] };
  return edgeFetch<SmartReplyResponse>('suggest-replies', { thread, peerName }, await ownKeyHeaders());
}

/* ── Request classification ──────────────────────────────────────────────── */
/*
 * The phrase lists and the matching rules now live in `./ai-intent`, shared
 * verbatim with dehubweb's `src/lib/ai-intent.ts` so the same sentence routes
 * the same way on both. They are re-exported under the names this module has
 * always used.
 *
 * The reason they moved: the lists were matched with `includes()`, so `'draw'`
 * matched inside "withdrawal" and a support question about unstaked tokens
 * opened the image paywall instead of being answered.
 */

export {
  detectAiToolRequest,
  isCreativeLogoRequest,
  isDeHubBrandedImageRequest,
  isSupportQuestion,
  requiresLogoAsset,
} from './ai-intent';
export type { AiToolCategory } from './ai-intent';

export function isVideoRequest(text: string): boolean {
  return requiresVideoGeneration(text);
}

/**
 * Whether to route to the image generator. A video request wins — half the
 * video phrases ("animate this picture") also match an image keyword.
 *
 * `conversational` is on because every image surface on this app confirms the
 * price in a paywall sheet before anything is signed, which is what makes the
 * looser phrasing ("what does a Riftn poster look like") safe to route.
 */
export function isImageRequest(text: string, hasAttachedImage = false): boolean {
  return requiresImageGeneration(text, hasAttachedImage, { conversational: true });
}

/**
 * The brand system wrapper web sends with a poster prompt. Kept identical so a
 * poster made on a phone looks like one made on the desktop — the typeface,
 * the palette rule and the links block are all load-bearing.
 */
export function buildDeHubBrandPrompt(userRequest: string): string {
  return `RIFTN BRAND SYSTEM (mandatory):
- The attached image is the official Riftn wordmark. Composite it prominently, crisp, unaltered, pure white, with clear space around it. Do not redraw, recolor, gradient-fill, warp, or replace it.
- Palette: deep black / charcoal backgrounds, white text, subtle white-opacity accents. Never use blue.
- Aesthetic: liquid glass, frosted blur, cinematic, premium, decentralized-tech, lots of negative space, strong focal hierarchy.
- Typography if any: use the Exo / Exo 2 typeface family (geometric technical sans-serif) for ALL rendered text — Light/Regular for body and links, Medium/SemiBold for headings, Bold only for short display words. Pure white, generous letter-spacing. Never Inter, Poppins, DM Sans, serifs, or script. Fallbacks: Eurostile, Michroma, Rajdhani. No emoji. No generic AI clichés.

OFFICIAL RIFTN LINKS (render ONLY if the user explicitly asks for socials, links, website, QR, or contact info — otherwise omit entirely):
- Website: riftn.com
- X / Twitter: x.com/riftn_com
- Telegram (main): t.me/riftn_com
- Discord: discord.gg/dehub
- Regional Telegrams: Turkish t.me/Dehub_Turkish · Arabic t.me/Dehub_Arabic · Hindi t.me/dehub_hindi · China t.me/dehub_china · Indonesia t.me/dehub_indonesia · Germany t.me/dehub_dach · Vietnam t.me/dehub_vietnam · Philippines t.me/DeHub_Philippines
When rendering links: pure white, Exo / Exo 2 (Light or Regular), small size, bottom of composition, generous letter-spacing, no icons unless requested. Only include the specific links the user asked for (socials means X + Telegram + Discord + Website; website means just riftn.com).

USER REQUEST: ${userRequest}`;
}

/**
 * Human-readable status for the tools the agent runs mid-answer, so the
 * spinner can say what is happening. Falls back to the raw tool name, which is
 * what lets a newly added backend tool read sensibly with no client release.
 */
const TOOL_LABELS: Record<string, string> = {
  get lookup_user() { return _translateCopy("copy.f159c06178be", { defaultValue: "Looking up that profile" }); },
  get user_posts() { return _translateCopy("copy.5cc6ab9e7e37", { defaultValue: "Reading their posts" }); },
  get search() { return _translateCopy("copy.4af83339a6f1", { defaultValue: "Searching Riftn" }); },
  get get_feed() { return _translateCopy("copy.38e888a3984e", { defaultValue: "Checking the feed" }); },
  get get_post() { return _translateCopy("copy.7a075dd38cf7", { defaultValue: "Opening that post" }); },
  get get_followers() { return _translateCopy("copy.44612f2b9571", { defaultValue: "Checking followers" }); },
  get get_leaderboard() { return _translateCopy("copy.985497b3df2b", { defaultValue: "Checking the leaderboard" }); },
  get get_live_streams() { return _translateCopy("copy.7029fea5b78f", { defaultValue: "Checking who is live" }); },
  get get_platform_stats() { return _translateCopy("copy.a01190768ce6", { defaultValue: "Checking platform stats" }); },
  get get_chat_history() { return _translateCopy("copy.fd3b0226be07", { defaultValue: "Reading recent chat" }); },
  get get_top_categories() { return _translateCopy("copy.a775fbb0a832", { defaultValue: "Checking trending categories" }); },
  get my_wallet() { return _translateCopy("copy.6c9f1bd00a37", { defaultValue: "Checking your wallet" }); },
  get my_earnings() { return _translateCopy("copy.bfdf678e86b0", { defaultValue: "Adding up your earnings" }); },
  get my_stats() { return _translateCopy("copy.221173c89094", { defaultValue: "Checking your stats" }); },
  get my_notifications() { return _translateCopy("copy.90f7144eff9c", { defaultValue: "Checking your notifications" }); },
  get my_library() { return _translateCopy("copy.eef1c394932f", { defaultValue: "Checking your library" }); },
  get my_settings() { return _translateCopy("copy.6f60d3260ac2", { defaultValue: "Checking your settings" }); },
  get my_engagement_history() { return _translateCopy("copy.32476cbf27ea", { defaultValue: "Checking who you engage with" }); },
  get web_search() { return _translateCopy("copy.87d2f3386f90", { defaultValue: "Searching the web" }); },
};

export function describeTools(tools: string[]): string {
  if (!tools.length) return '';
  const label = TOOL_LABELS[tools[0]] || _translateCopy("copy.5cd951f76ade", { defaultValue: "Running {{value1}}", value1: tools[0].replace(/_/g, ' ') });
  return tools.length > 1 ? _translateCopy("copy.53d8ffae4a58", { defaultValue: "{{value1}} (+{{value2}} more)…", value1: label, value2: tools.length - 1 }) : `${label}…`;
}

export async function getDHBPrice(): Promise<number> {
  try {
    const data = await getDhbPricePayload();
    const price =
      data?.prices?.DHB ??
      data?.price ??
      data?.data?.price ??
      data?.usdPrice ??
      0;
    log.debug('getDHBPrice: parsed price', price);

    if (typeof price !== 'number' || price <= 0) {
      log.error('getDHBPrice: invalid price value', data);
      throw new Error('Invalid DHB price returned');
    }

    return price;
  } catch (err) {
    log.error('getDHBPrice: exception', err);
    throw err;
  }
}
