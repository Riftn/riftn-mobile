import { dmActions, dmState } from "../../store/dm.store";
import { lockDhbForUsd } from "../../libs/dmLocked";
import { DMSocketEvent } from "../enums/dm-socket-events.enum";
import { uploadDmMedia, tipNotify, forwardDmMessage } from "./dm.api";
import { beginDmUpload, dmUploadTracking, endDmUpload, isUploadAbort } from "../../libs/dm-upload-progress";
import { guessMime } from "../../libs/assets.util";
import { createLogger } from "../../libs/logger";
import { supportedTokens } from "../../config/constants";
import type {
  ID,
  DmMessage,
  DmFee,
  DmMsgType,
  OptimisticMessage,
  ReplyPreview,
  DmMediaUrl,
} from "./dm.types";
import { DM_VIDEO_MAX_SIZE } from "./dm.types";
import { randomUUID } from "expo-crypto";
import * as FileSystem from "expo-file-system/legacy";
import { decryptMessageInPlace, prepareOutgoing, prepareSession } from "../../libs/dm-e2ee/keys";
import { chatWantsEncryption, wantsEncryptionTo } from "../../libs/dm-e2ee/encrypt-choice";
import { isTranslateOutOn, translateOutgoing } from "../../libs/dm-translate-out";
import { encodeMediaDescriptor, MAX_ENVELOPE_CHARS, photoMediaKey, type MediaDescriptor, type MediaKind, type PhotoDescriptor } from "../../libs/dm-e2ee/media";
import { isEncryptedContent } from "../../libs/dm-e2ee/crypto";
import { prepareMediaDescriptor } from "../../libs/dm-e2ee/media-send";
import type { DmVideoOptions } from "../../libs/dm-video-options";
import { destructFromChoice, isPrivatePhoto, isSeenOnce, seenOnceKind, type DmDestructChoice } from "../../libs/dm-destruct";
import { deleteQuietly, encryptFileToCache, encryptedMediaUrl, openEncryptedMedia, rememberLocalPlaintext } from "../../libs/dm-e2ee/media-files";
import { peerAddressForConversation } from "../../libs/dm-e2ee/peer";
import { confirmDmSend, isUnconfirmedSend, type DmSendPayload, type DmSendTransport } from "../../libs/dm-send-confirmation";
import { forgetUnsent, loadUnsent, saveUnsent } from "../../libs/dm-unsent-store";

const log = createLogger("DmSendQueue");


const UPLOAD_TIMEOUT_IMAGE = 60_000; // 60s
const UPLOAD_TIMEOUT_FILE = 8 * 60_000;
const UPLOAD_TIMEOUT_VIDEO = 120_000; // 120s
const FEE_PAYMENT_TIMEOUT = 30_000; // 30s
const MAX_UPLOAD_RETRIES = 2;
/** Extra tries when the server never confirmed a line (weak signal, socket swap). */
const UNCONFIRMED_RESENDS = 2;


/** Minimal WebSocket interface — matches WebSocketContextValue */
interface WsRef {
  emitAuthed: (event: string, payload?: any) => void;
  on: (event: string, handler: (data: any) => void) => () => void;
  off: (event: string, handler: (data: any) => void) => void;
  whenDmReady?: (address: string) => Promise<void>;
}


/** `ref` names the line being paid for, so a retry never pays for it twice. */
type FeePayer = (feeAmount: number, ref: string) => Promise<string>;


type ConversationResolver = () => Promise<ID>;


interface BaseSendJob {
  tempId: string;
  conversationId: ID;
  userId: string;
  address: string;
  replyTo?: DmMessage | null;
  dmFee?: DmFee | null;
  tipAmount?: number;
  /** Set once the fee/tip went through, so a retry never charges twice. */
  paid?: { txHash?: string; tipTxHash?: string };
}

interface TextSendJob extends BaseSendJob {
  kind: "text";
  content: string;
  /** Held by the server until the other person next comes online (free one-to-one text). */
  whenOnline?: boolean;
  /** Client-side forward of an encrypted message: cite the original, re-encrypt the text. */
  forwardedFrom?: { messageId: ID };
}

interface GifSendJob extends BaseSendJob {
  kind: "gif";
  gifUrl: string;
  caption?: string;
}

type PhotoFile = { uri: string; mimeType?: string };
type PhotoBatch = { id: string; files: PhotoFile[] };

interface MediaSendJob extends BaseSendJob {
  photoBatch?: PhotoBatch;
  kind: "media";
  uri: string;
  thumbnailUri?: string;
  mediaType: "image" | "video" | "audio" | "file";
  mimeType: string;
  caption?: string;
  msgType?: DmMsgType;
  voiceDuration?: number;
  /**
   * Documents only. The server validates a document by its **extension**, so
   * the real filename has to survive the trip — the synthesised
   * `${Date.now()}.jpg` used for photos would be rejected as a type mismatch.
   */
  fileName?: string;
  fileSize?: number;
  /** Video length in seconds, when the picker reported one. */
  duration?: number;
  /** Pay-to-unlock price. A locked file is never sealed; the caption still is. */
  lockPrice?: number;
  /** Video trim, cover, mirror, rotation and hide choices. */
  mediaOptions?: DmVideoOptions;
  destruct?: DmDestructChoice;
}

interface TipSendJob extends BaseSendJob {
  kind: "tip";
  tipAmount: number;
}

type FastJob = TextSendJob | GifSendJob;
type SlowJob = MediaSendJob | TipSendJob;
type SendJob = FastJob | SlowJob;


/** Race a promise against a timeout. */
function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms / 1000}s`)), ms);
    promise
      .then((v) => { clearTimeout(timer); resolve(v); })
      .catch((e) => { clearTimeout(timer); reject(e); });
  });
}

/** Retry an async fn up to `retries` times with exponential backoff. */
async function withRetry<T>(fn: () => Promise<T>, retries: number, label: string): Promise<T> {
  let lastErr: any;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (e: any) {
      lastErr = e;
      // Cancelled with the X on the photo: never sent again.
      if (isUploadAbort(e)) throw e;
      if (attempt < retries) {
        const delay = 1000 * 2 ** attempt; // 1s, 2s
        log.warn(`${label} attempt ${attempt + 1} failed, retrying in ${delay}ms:`, e?.message);
        await new Promise((r) => setTimeout(r, delay));
      }
    }
  }
  throw lastErr;
}


class DmSendQueue {
  private ws: WsRef | null = null;
  private feePayer: FeePayer | null = null;
  private conversationResolver: ConversationResolver | null = null;

  // Two independent lanes
  private fastQueue: FastJob[] = [];
  private slowQueue: SlowJob[] = [];
  private fastProcessing = false;
  private slowProcessing = false;

  private counter = 0;
  /** Jobs whose send failed, kept so the bubble's Retry can resend them as they were. */
  private failedJobs = new Map<string, { job: SendJob; lane: "fast" | "slow" }>();
  private deliveryWaiters = new Map<string, (sent: boolean) => void>();

  /** Call immediately after enqueueing; resolves only after server confirmation. */
  waitForDelivery(tempId: string): Promise<boolean> {
    return new Promise(resolve => { this.deliveryWaiters.set(tempId, resolve); });
  }

  private settleDelivery(tempId: string, sent: boolean): void {
    this.deliveryWaiters.get(tempId)?.(sent);
    this.deliveryWaiters.delete(tempId);
  }

  /** Resend a failed line in place: same bubble, same job (a paid fee is reused). */
  retry(tempId: string): boolean {
    const failed = this.failedJobs.get(tempId);
    if (!failed) return false;
    this.failedJobs.delete(tempId);
    dmActions.retryOptimistic(failed.job.conversationId, tempId);
    if (failed.lane === "fast") saveUnsent(tempId, failed.job);
    if (failed.lane === "fast") this.enqueueFast(failed.job as FastJob);
    else this.enqueueSlow(failed.job as SlowJob);
    return true;
  }

  /** Drop a failed line the sender no longer wants. */
  discard(conversationId: ID, tempId: string): void {
    this.failedJobs.delete(tempId);
    forgetUnsent(tempId);
    dmActions.removeOptimistic(conversationId, tempId);
  }

  canRetry(tempId: string): boolean {
    return this.failedJobs.has(tempId);
  }

  /** Call once from a top-level provider to inject WebSocket reference. */
  init(ws: WsRef): void {
    this.ws = ws;
    log.debug("init: ws injected");
    this.restoreUnsent();
  }

  private restored = false;

  /**
   * Bring back lines that never got confirmed before the app was closed, as
   * "Not sent" with Retry, where they were. Runs once per app launch.
   */
  restoreUnsent(): void {
    if (this.restored) return;
    this.restored = true;
    for (const { tempId, job } of loadUnsent<FastJob>()) {
      if (!job?.conversationId || job.conversationId === "temp" || this.failedJobs.has(tempId)) continue;
      if (job.kind !== "text" && job.kind !== "gif") continue;
      this.failedJobs.set(tempId, { job, lane: "fast" });
      const shown = (dmState?.optimisticByConversation?.[job.conversationId] || []).some(m => m._tempId === tempId);
      if (shown) continue;
      const optimistic = this.buildOptimistic({
        tempId,
        conversationId: job.conversationId,
        userId: job.userId,
        content: job.kind === "text" ? job.content : job.caption || "",
        msgType: job.kind === "text" ? "msg" : "gif",
        replyTo: job.replyTo,
        mediaUrls: job.kind === "gif" ? [{ url: job.gifUrl, type: "gif", mimeType: "image/gif" }] : undefined,
        uploadStatus: "failed",
      });
      const at = Number(tempId.split("-")[1]);
      if (Number.isFinite(at) && at > 0) optimistic.createdAt = new Date(at).toISOString();
      dmActions.addOptimistic(job.conversationId, optimistic);
    }
  }

  setFeePayer(fn: FeePayer | null): void {
    this.feePayer = fn;
  }

  setConversationResolver(fn: ConversationResolver | null): void {
    this.conversationResolver = fn;
  }


  sendText(params: {
    conversationId: ID;
    userId: string;
    address: string;
    content: string;
    replyTo?: DmMessage | null;
    dmFee?: DmFee | null;
    tipAmount?: number;
    forwardedFrom?: { messageId: ID };
    whenOnline?: boolean;
  }): string {
    const tempId = this.makeTempId();
    const { conversationId, userId, content, replyTo, dmFee, address, tipAmount, forwardedFrom, whenOnline } = params;

    const feeRequired = !!dmFee?.required && !dmFee?.hasFreeAccess;
    const paymentAmount = tipAmount || (feeRequired ? dmFee?.fee : undefined) || undefined;
    const optimistic = this.buildOptimistic({
      tempId,
      conversationId,
      userId,
      content,
      msgType: "msg",
      replyTo,
      tipAmount: paymentAmount,
      paymentStatus: paymentAmount ? "pending" : undefined,
    });
    if (forwardedFrom) optimistic.isForwarded = true;
    if (whenOnline) optimistic.whenOnline = true;
    dmActions.addOptimistic(conversationId, optimistic);

    this.enqueueFast({
      kind: "text",
      tempId,
      conversationId,
      userId,
      address,
      content,
      replyTo,
      dmFee,
      tipAmount,
      forwardedFrom,
      ...(whenOnline ? { whenOnline: true } : {}),
    });

    return tempId;
  }

  sendGif(params: {
    conversationId: ID;
    userId: string;
    address: string;
    gifUrl: string;
    caption?: string;
    replyTo?: DmMessage | null;
    dmFee?: DmFee | null;
    tipAmount?: number;
  }): string {
    const tempId = this.makeTempId();
    const { conversationId, userId, gifUrl, caption, replyTo, dmFee, address, tipAmount } = params;

    const feeRequired = !!dmFee?.required && !dmFee?.hasFreeAccess;
    const paymentAmount = tipAmount || (feeRequired ? dmFee?.fee : undefined) || undefined;
    const optimistic = this.buildOptimistic({
      tempId,
      conversationId,
      userId,
      content: caption || "",
      msgType: "gif",
      replyTo,
      mediaUrls: [{ url: gifUrl, type: "gif", mimeType: "image/gif" }],
      tipAmount: paymentAmount,
      paymentStatus: paymentAmount ? "pending" : undefined,
    });
    dmActions.addOptimistic(conversationId, optimistic);

    this.enqueueFast({
      kind: "gif",
      tempId,
      conversationId,
      userId,
      address,
      gifUrl,
      caption,
      replyTo,
      dmFee,
      tipAmount,
    });

    return tempId;
  }

  sendMedia(params: {
    conversationId: ID;
    userId: string;
    address: string;
    uri: string;
    thumbnailUri?: string;
    mediaType: "image" | "video" | "audio" | "file";
    mimeType?: string;
    caption?: string;
    replyTo?: DmMessage | null;
    dmFee?: DmFee | null;
    tipAmount?: number;
    msgType?: DmMsgType;
    voiceDuration?: number;
    fileName?: string;
    fileSize?: number;
    duration?: number;
    lockPrice?: number;
    mediaOptions?: DmVideoOptions;
    destruct?: DmDestructChoice;
    photoBatch?: PhotoBatch;
  }): string {
    const tempId = this.makeTempId();
    const {
      conversationId, userId, uri, thumbnailUri, mediaType,
      caption, replyTo, dmFee, address, tipAmount,
    } = params;
    const effectiveMsgType = params.msgType || "media";

    const mime = params.mimeType || guessMime(
      uri,
      mediaType === "video" ? "video/mp4" : mediaType === "audio" ? "audio/mpeg" : mediaType === "file" ? "application/octet-stream" : "image/jpeg",
    );

    const feeRequired = !!dmFee?.required && !dmFee?.hasFreeAccess;
    const paymentAmount = tipAmount || (feeRequired ? dmFee?.fee : undefined) || undefined;
    const optimistic = this.buildOptimistic({
      tempId,
      conversationId,
      userId,
      content: caption || "",
      msgType: effectiveMsgType,
      replyTo,
      mediaUrls: params.photoBatch ? params.photoBatch.files.map(photo => ({
        url: photo.uri,
        type: "image",
        mimeType: photo.mimeType || guessMime(photo.uri, "image/jpeg"),
      })) : [{
        url: uri,
        type: mediaType,
        mimeType: mime,
        ...((mediaType === "file" || mediaType === "audio") && { name: params.fileName, size: params.fileSize }),
      }],
      // A document has no local preview to show, so it must not seed
      // localMediaUri — the bubble would try to render the file as an image.
      localMediaUri: params.photoBatch || effectiveMsgType === "voice" || mediaType === "file" || mediaType === "audio"
        ? undefined
        : (mediaType === "video" ? (thumbnailUri || uri) : uri),
      uploadStatus: "pending",
      tipAmount: paymentAmount,
      paymentStatus: paymentAmount ? "pending" : undefined,
      voiceDuration: params.voiceDuration,
    });
    const lockPrice = params.lockPrice && params.lockPrice > 0 && (mediaType === "image" || mediaType === "video" || mediaType === "file") && effectiveMsgType === "media"
      ? params.lockPrice
      : undefined;
    if (lockPrice) {
      // The sender sees their own photo (or file card) tagged with its price while it uploads.
      optimistic.lock = {
        price: lockDhbForUsd(lockPrice), priceUsd: lockPrice, symbol: "DHB", kind: mediaType as "image" | "video" | "file",
        previewUrl: null, unlocked: true, mine: true, ready: false,
        ...(mediaType === "file"
          ? { fileName: params.fileName || null, fileSize: params.fileSize || null }
          : { mediaUrl: mediaType === "video" ? (thumbnailUri || uri) : uri }),
      };
    }
    if (params.mediaOptions) optimistic.mediaOptions = params.mediaOptions;
    if (params.destruct) optimistic.destruct = destructFromChoice(params.destruct);
    dmActions.addOptimistic(conversationId, optimistic);

    this.enqueueSlow({
      kind: "media",
      photoBatch: params.photoBatch,
      tempId,
      conversationId,
      userId,
      address,
      uri,
      thumbnailUri,
      mediaType,
      mimeType: mime,
      caption,
      replyTo,
      dmFee,
      tipAmount,
      msgType: effectiveMsgType,
      voiceDuration: params.voiceDuration,
      fileName: params.fileName,
      fileSize: params.fileSize,
      duration: params.duration,
      lockPrice,
      mediaOptions: params.mediaOptions,
      destruct: params.destruct,
    });

    return tempId;
  }

  sendPhotos(params: Omit<Parameters<DmSendQueue["sendMedia"]>[0], "uri" | "mediaType"> & { files: PhotoFile[] }): string {
    const { files, ...rest } = params;
    return this.sendMedia({
      ...rest,
      uri: files[0].uri,
      mediaType: "image",
      photoBatch: { id: randomUUID().replace(/-/g, ""), files },
    });
  }

  sendTip(params: {
    conversationId: ID;
    userId: string;
    address: string;
    tipAmount: number;
    dmFee?: DmFee | null;
  }): string {
    const tempId = this.makeTempId();
    const { conversationId, userId, tipAmount, address, dmFee } = params;

    const optimistic = this.buildOptimistic({
      tempId,
      conversationId,
      userId,
      content: "",
      msgType: "tip",
      tipAmount,
      paymentStatus: "pending",
    });
    dmActions.addOptimistic(conversationId, optimistic);

    this.enqueueSlow({
      kind: "tip",
      tempId,
      conversationId,
      userId,
      address,
      tipAmount,
      dmFee,
    });

    return tempId;
  }


  /**
   * Forward an encrypted attachment. Its descriptor is sealed to the source
   * conversation, so it is re-sealed for the target and handed to the server,
   * which copies the ciphertext's URL — nothing is re-uploaded. When the
   * target cannot be encrypted, the file is opened here and sent to it as an
   * ordinary attachment, the way an encrypted text forwards as plain text.
   */
  async forwardEncryptedMedia(params: {
    message: DmMessage;
    targetConversationId: ID;
    userId: string;
    address: string;
  }): Promise<void> {
    const { message, targetConversationId, userId, address } = params;
    const d = message.encMedia;
    if (!d) throw new Error("Not an encrypted attachment");
    const peer = peerAddressForConversation(targetConversationId, address);
    const sealed = peer ? await prepareOutgoing(peer, encodeMediaDescriptor(d)) : null;
    if (sealed?.encrypted) {
      const res = await forwardDmMessage({
        conversationId: targetConversationId,
        messageId: message._id,
        content: sealed.content,
      });
      if (res?._id) {
        dmActions.upsertMessages(targetConversationId, [{
          ...res,
          content: d.caption || "",
          encrypted: true,
          undecryptable: false,
          encMedia: d,
          author: "me",
          isRead: false,
        }]);
      }
      return;
    }

    if (d.photos?.length) {
      const files: PhotoFile[] = [];
      for (const [index, photo] of [d, ...d.photos].entries()) {
        const entry = message.mediaUrls?.[index];
        const url = entry?.encrypted ? encryptedMediaUrl(entry.url) : null;
        if (!url) throw new Error("Photo not available");
        files.push({ uri: await openEncryptedMedia({ url, descriptor: photo, messageId: photoMediaKey(message._id, index) }), mimeType: photo.mime });
      }
      const sentId = this.sendPhotos({
        conversationId: targetConversationId, userId, address, files, caption: d.caption,
      });
      if (!(await this.waitForDelivery(sentId))) throw new Error("Could not forward photos");
      return;
    }

    const entry = message.mediaUrls?.find((mu) => typeof mu === "object" && mu.encrypted);
    if (!entry?.url) throw new Error("Attachment not available");
    const url = encryptedMediaUrl(entry.url);
    if (!url) throw new Error("Attachment not available");
    const file = await openEncryptedMedia({ url, descriptor: d, messageId: message._id });
    this.sendMedia({
      conversationId: targetConversationId,
      userId,
      address,
      uri: file,
      mediaType: d.kind === "video" ? "video" : d.kind === "file" ? "file" : "image",
      mimeType: d.mime,
      caption: d.caption,
      msgType: d.kind === "audio" ? "voice" : undefined,
      voiceDuration: d.kind === "audio" && d.dur ? Math.round(d.dur) : undefined,
      fileName: d.name,
      fileSize: d.size,
      duration: d.dur,
    });
  }


  private enqueueFast(job: FastJob): void {
    saveUnsent(job.tempId, job);
    this.fastQueue.push(job);
    this.processFast();
  }

  private enqueueSlow(job: SlowJob): void {
    this.slowQueue.push(job);
    this.processSlow();
  }


  private async processFast(): Promise<void> {
    if (this.fastProcessing || this.fastQueue.length === 0) return;
    this.fastProcessing = true;

    while (this.fastQueue.length > 0) {
      const job = this.fastQueue.shift()!;
      try {
        await this.executeFastJob(job);
        forgetUnsent(job.tempId);
        this.settleDelivery(job.tempId, true);
      } catch (e: any) {
        log.error(`fast send failed [${job.kind}]:`, e?.message || e);
        this.failedJobs.set(job.tempId, { job, lane: "fast" });
        saveUnsent(job.tempId, job);
        dmActions.failOptimistic(job.conversationId, job.tempId, e?.message);
        this.settleDelivery(job.tempId, false);
      }
    }

    this.fastProcessing = false;
  }


  private async processSlow(): Promise<void> {
    if (this.slowProcessing || this.slowQueue.length === 0) return;
    this.slowProcessing = true;

    while (this.slowQueue.length > 0) {
      const job = this.slowQueue.shift()!;
      try {
        await this.executeSlowJob(job);
        this.settleDelivery(job.tempId, true);
      } catch (e: any) {
        if (isUploadAbort(e)) {
          // Cancelled: the line goes, nothing to retry.
          this.discard(job.conversationId, job.tempId);
          this.settleDelivery(job.tempId, false);
          continue;
        }
        log.error(`slow send failed [${job.kind}]:`, e?.message || e);
        this.failedJobs.set(job.tempId, { job, lane: "slow" });
        dmActions.failOptimistic(job.conversationId, job.tempId, e?.message);
        this.settleDelivery(job.tempId, false);
      }
    }

    this.slowProcessing = false;
  }


  private async executeFastJob(job: FastJob): Promise<void> {
    if (!this.ws) throw new Error("WebSocket not initialised");

    const convId = await this.resolveConversation(job);

    const { txHash, tipTxHash } = await this.payFeeIfNeeded(job);

    switch (job.kind) {
      case "text":
        await this.emitText(job, convId, txHash, tipTxHash);
        break;
      case "gif":
        await this.emitGif(job, convId, txHash, tipTxHash);
        break;
    }

    dmActions.removeOptimistic(convId, job.tempId);
  }


  private async executeSlowJob(job: SlowJob): Promise<void> {
    if (!this.ws) throw new Error("WebSocket not initialised");

    const convId = await this.resolveConversation(job);

    const { txHash, tipTxHash } = await this.payFeeIfNeeded(job);

    switch (job.kind) {
      case "media":
        await this.uploadMedia(job, convId, txHash, tipTxHash);
        break;
      case "tip":
        await this.executeTip(job, convId);
        break;
    }

    dmActions.removeOptimistic(convId, job.tempId);
  }


  private async resolveConversation(job: SendJob): Promise<ID> {
    let convId = job.conversationId;
    if (!convId || convId === "temp") {
      if (!this.conversationResolver) {
        throw new Error("No conversation resolver set — are you on the Chat screen?");
      }
      convId = await this.conversationResolver();
      if (job.conversationId === "temp") {
        dmActions.migrateOptimistic(job.conversationId, convId);
      }
      job.conversationId = convId;
    }
    return convId;
  }

  private async payFeeIfNeeded(job: SendJob): Promise<{ txHash?: string; tipTxHash?: string }> {
    if (job.paid) return job.paid;
    const result = await this.payFee(job);
    if (result.txHash || result.tipTxHash) job.paid = result;
    return result;
  }

  private async payFee(job: SendJob): Promise<{ txHash?: string; tipTxHash?: string }> {
    let txHash: string | undefined;
    let tipTxHash: string | undefined;
    const feeRequired = !!job.dmFee?.required && !job.dmFee?.hasFreeAccess;
    const hasTip = job.kind !== "tip" && (job.tipAmount ?? 0) > 0;

    if (feeRequired && hasTip) {
      if (!this.feePayer) throw new Error("Wallet not connected");
      const amount = job.tipAmount!;
      log.debug("paying combined tip+fee:", amount, "DHB");
      const hash = await withTimeout(this.feePayer(amount, job.tempId), FEE_PAYMENT_TIMEOUT, "fee+tip payment");
      log.debug("combined tip+fee paid, hash:", hash);
      txHash = hash;
      tipTxHash = hash;
    } else if (feeRequired && job.kind !== "tip") {
      if (!this.feePayer) throw new Error("Wallet not connected");
      log.debug("paying fee:", job.dmFee!.fee, "DHB");
      txHash = await withTimeout(this.feePayer(job.dmFee!.fee, job.tempId), FEE_PAYMENT_TIMEOUT, "fee payment");
      log.debug("fee paid, txHash:", txHash);
    } else if (hasTip) {
      if (!this.feePayer) throw new Error("Wallet not connected");
      log.debug("paying attached tip:", job.tipAmount, "DHB");
      tipTxHash = await withTimeout(this.feePayer(job.tipAmount!, job.tempId), FEE_PAYMENT_TIMEOUT, "tip payment");
      log.debug("tip paid, tipTxHash:", tipTxHash);
    }

    return { txHash, tipTxHash };
  }


  /**
   * Text travels encrypted when both sides have keys. The peer is resolved
   * from the conversation, not the message, because the session key is the
   * same in both directions; when it cannot be resolved (or the peer has no
   * key) the plaintext goes as before.
   */
  private async wireContent(convId: ID, myAddress: string, text: string): Promise<string> {
    if (!text) return text;
    const peer = peerAddressForConversation(convId, myAddress);
    const wire = await prepareOutgoing(peer, text);
    return wire.content;
  }

  /**
   * Emit and wait for the server's saved copy. When the confirmation is lost
   * (timeout, socket dropped or swapped) the same line is sent again a couple
   * of times: it carries its own id, so the server answers a resend of a line
   * it already saved with that copy instead of storing it twice.
   */
  private async sendConfirmed(job: FastJob, payload: DmSendPayload & Record<string, unknown>): Promise<DmMessage> {
    payload.clientId = job.tempId;
    const transport: DmSendTransport = {
      senderAddress: job.address,
      // `disconnected` is the core socket's event; `disconnect` routes to /dm.
      on: (event, handler) => event === "disconnected" ? () => {} : this.ws!.on(event, handler),
      emit: () => this.ws!.emitAuthed(DMSocketEvent.SendMessage, payload),
    };
    for (let attempt = 0; ; attempt++) {
      try {
        // Right after an account switch or a trip to the background chat is
        // still reconnecting: wait for it, the line keeps its spinner.
        await this.ws!.whenDmReady?.(job.address);
        return await confirmDmSend<DmMessage>(transport, payload);
      } catch (e) {
        if (!isUnconfirmedSend(e) || attempt >= UNCONFIRMED_RESENDS) throw e;
        log.warn(`send not confirmed, resending (${attempt + 1}/${UNCONFIRMED_RESENDS})`);
        await new Promise(resolve => setTimeout(resolve, 1500 * (attempt + 1)));
      }
    }
  }

  private async emitText(job: TextSendJob, convId: ID, txHash?: string, tipTxHash?: string): Promise<void> {
    // "Send in their language": translated before it would be sealed, so the
    // line they get (and their push) reads in their language. Forwards go as
    // they were.
    const translated = !job.forwardedFrom && isTranslateOutOn(String(convId))
      ? await translateOutgoing(String(convId), job.content)
      : null;
    const payload: DmSendPayload & Record<string, unknown> = {
      dmId: convId,
      content: translated ? translated.content : await this.wireContent(convId, job.address, job.content),
      type: "msg",
    };
    if (translated) {
      payload.original = translated.original;
      payload.translatedTo = translated.lang;
    }
    if (job.replyTo) payload.replyTo = job.replyTo._id;
    if (job.forwardedFrom) payload.forwardedFrom = job.forwardedFrom;
    if (job.whenOnline) payload.whenOnline = true;
    if (txHash) payload.txHash = txHash;
    if (tipTxHash) payload.tipTxHash = tipTxHash;

    const sent = await this.sendConfirmed(job, payload);
    dmActions.upsertMessages(convId, [translated ? {
      ...sent, _clientKey: job.tempId, content: translated.content, author: "me", isRead: false,
      original: { content: translated.original, lang: translated.lang },
      ...(job.whenOnline ? { whenOnline: true } : {}),
    } : {
      ...sent, _clientKey: job.tempId, content: job.content, author: "me", isRead: false,
      ...(job.whenOnline ? { whenOnline: true } : {}),
      ...(sent.content !== job.content ? { encrypted: true } : {}),
    }]);
    log.debug("emitText sent:", convId);
  }

  private async emitGif(job: GifSendJob, convId: ID, txHash?: string, tipTxHash?: string): Promise<void> {
    const payload: DmSendPayload & Record<string, unknown> = {
      dmId: convId,
      content: await this.wireContent(convId, job.address, job.caption || ""),
      type: "gif",
      gif: job.gifUrl,
    };
    if (job.replyTo) payload.replyTo = job.replyTo._id;
    if (txHash) payload.txHash = txHash;
    if (tipTxHash) payload.tipTxHash = tipTxHash;

    const sent = await this.sendConfirmed(job, payload);
    dmActions.upsertMessages(convId, [{
      ...sent, _clientKey: job.tempId, content: job.caption || "", author: "me", isRead: false,
      ...(sent.content !== (job.caption || "") ? { encrypted: true } : {}),
    }]);
    log.debug("emitGif sent:", convId);
  }


  private async executeTip(job: TipSendJob, convId: ID): Promise<void> {
    if (!this.feePayer) throw new Error("Wallet not connected");

    log.debug("paying tip:", job.tipAmount, "DHB");
    const txHash = await withTimeout(this.feePayer(job.tipAmount, job.tempId), FEE_PAYMENT_TIMEOUT, "tip payment");
    log.debug("tip paid, txHash:", txHash);

    const token = supportedTokens.find((t) => t.symbol === "DHB");
    const chainIdVal = token?.chainId ?? 0;
    const tokenAddr = token?.address ?? "";

    await tipNotify({
      txHash,
      conversationId: convId as string,
      senderAddress: job.address,
      chainId: chainIdVal,
      tokenAddress: tokenAddr,
      amount: String(job.tipAmount),
    });
    log.debug("tipNotify sent:", convId, txHash);
  }


  private async uploadMedia(job: MediaSendJob, convId: ID, txHash?: string, tipTxHash?: string): Promise<void> {
    beginDmUpload(job.tempId);
    try {
      await this.uploadMediaTracked(job, convId, txHash, tipTxHash);
    } finally {
      endDmUpload(job.tempId);
    }
  }

  private async uploadMediaTracked(job: MediaSendJob, convId: ID, txHash?: string, tipTxHash?: string): Promise<void> {
    if (job.photoBatch) {
      await this.uploadPhotoBatch(job, job.photoBatch, convId, txHash, tipTxHash);
      return;
    }

    // Size check for videos only (images are pre-compressed by the picker)
    if (job.mediaType === "video") {
      try {
        const info = await FileSystem.getInfoAsync(job.uri);
        const size = (info as any)?.size as number | undefined;
        if (size && size > DM_VIDEO_MAX_SIZE) {
          throw new Error(
            `Video too large (${(size / 1024 / 1024).toFixed(1)} MB). Max: ${DM_VIDEO_MAX_SIZE / 1024 / 1024} MB.`,
          );
        }
      } catch (e: any) {
        if (e?.message?.includes("too large")) throw e;
      }
    }

    if (!job.lockPrice && (await this.uploadMediaEncrypted(job, convId, txHash, tipTxHash))) return;

    const isVoice = job.msgType === "voice";
    const ext = isVoice ? "m4a" : job.mediaType === "video" ? "mp4" : "jpg";
    const file = {
      uri: job.uri,
      // Documents keep the name the user picked — the server reads the
      // extension off it to decide whether the file is allowed at all.
      name: job.mediaType === "file" || job.mediaType === "audio"
        ? (job.fileName || (job.mediaType === "audio" ? `${Date.now()}.mp3` : "file"))
        : `${Date.now()}.${ext}`,
      type: job.mimeType,
    };

    const timeout = job.mediaType === "file" ? UPLOAD_TIMEOUT_FILE : job.mediaType === "image" ? UPLOAD_TIMEOUT_IMAGE : UPLOAD_TIMEOUT_VIDEO;

    // Only the caption is encrypted; the file itself goes to the CDN as-is.
    const wireCaption = await this.wireContent(convId, job.address, job.caption || "");
    const captionEncrypted = !!job.caption && wireCaption !== job.caption;

    const serverMsg = await withRetry(
      () =>
        withTimeout(
          uploadDmMedia({
            conversationId: convId,
            senderId: job.address,
            files: [file],
            timeoutMs: timeout,
            msgType: job.msgType || "media",
            voiceDuration: job.voiceDuration,
            content: wireCaption || undefined,
            replyTo: job.replyTo?._id,
            txHash,
            tipTxHash,
            lockPrice: job.lockPrice,
            mediaOptions: job.mediaOptions,
            destruct: job.destruct,
            ...dmUploadTracking(job.tempId),
          }),
          timeout,
          `${job.mediaType} upload`,
        ),
      MAX_UPLOAD_RETRIES,
      `${job.mediaType} upload`,
    );

    if (serverMsg?._id) {
      // Force isRead:false — receiver hasn't seen it yet. The echo carries the
      // caption as sent (ciphertext); the store must hold the plaintext.
      dmActions.upsertMessages(convId, [{
        ...serverMsg,
        _clientKey: job.tempId,
        ...(captionEncrypted ? { content: job.caption, encrypted: true } : {}),
        author: "me",
        isRead: false,
      }]);
    }
    log.debug("uploadMedia complete:", convId, serverMsg?._id);
  }

  private async uploadPhotoBatch(job: MediaSendJob, batch: PhotoBatch, convId: ID, txHash?: string, tipTxHash?: string) {
    const peer = peerAddressForConversation(convId, job.address);
    const encryptionWanted = await chatWantsEncryption(convId, peer);
    const encrypted = encryptionWanted && !!peer && await prepareSession(peer);
    if (encryptionWanted && !encrypted) throw new Error("Could not encrypt the photo batch.");
    const caption = job.caption || "";
    const files: Parameters<typeof uploadDmMedia>[0]["files"] = [];
    const ciphertextUris: string[] = [];
    const plainUris: string[] = [];
    const descriptors: PhotoDescriptor[] = [];
    let keepPlaintext = false;

    try {
      for (const [index, photo] of batch.files.entries()) {
        const type = photo.mimeType || guessMime(photo.uri, "image/jpeg");
        if (!encrypted) {
          files.push({ uri: photo.uri, name: `photo-${index}.jpg`, type });
          continue;
        }
        const prepared = await prepareMediaDescriptor({ uri: photo.uri, kind: "image", mime: type });
        plainUris.push(prepared.plainUri);
        const cipher = await encryptFileToCache(prepared.plainUri, prepared.fileKey);
        ciphertextUris.push(cipher.uri);
        const { k, mime, w, h } = prepared.descriptor;
        descriptors.push({ k, kind: "image", mime, w, h, size: cipher.plainSize });
        files.push({ uri: cipher.uri, name: "media.bin", type: "application/octet-stream" });
      }

      const [first, ...photos] = descriptors;
      const descriptor: MediaDescriptor | undefined = first ? { ...first, photos, caption } : undefined;
      const content = descriptor
        ? (await prepareOutgoing(peer!, encodeMediaDescriptor(descriptor))).content
        : await this.wireContent(convId, job.address, caption);
      if (descriptor ? !isEncryptedContent(content) || content.length > MAX_ENVELOPE_CHARS : isEncryptedContent(content)) {
        throw new Error("Could not encrypt the photo batch.");
      }
      const timeout = UPLOAD_TIMEOUT_IMAGE * 3;
      const sent = await withRetry(() => uploadDmMedia({
        conversationId: convId,
        senderId: job.address,
        files,
        batchId: batch.id,
        timeoutMs: timeout,
        msgType: "media",
        content: content || undefined,
        replyTo: job.replyTo?._id,
        txHash,
        tipTxHash,
        ...(descriptor && { encryptedKind: "image" as const }),
        ...dmUploadTracking(job.tempId),
      }), MAX_UPLOAD_RETRIES, "photo batch upload");
      if (!sent?._id) throw new Error("Photo batch did not return a message.");
      const currentEnvelope = sent.content === content;
      if (descriptor && currentEnvelope) {
        plainUris.forEach((uri, index) => rememberLocalPlaintext(photoMediaKey(sent._id, index), uri));
        keepPlaintext = true;
      }
      const opened = currentEnvelope ? {
        ...sent, content: caption, ...(isEncryptedContent(content) && { encrypted: true }),
        ...(descriptor && { encMedia: descriptor, undecryptable: false }),
      } : await decryptMessageInPlace(sent, peer);
      const ready = dmState.messagesByConversation[convId]?.find(message => message._id === sent._id && message.uploadStatus === "success");
      if (ready) {
        dmActions.upsertMessages(convId, [{ ...ready, _clientKey: job.tempId }]);
        return;
      }
      dmActions.upsertMessages(convId, [{
        ...opened,
        _clientKey: job.tempId,
        ...(opened.uploadStatus === "pending" && !opened.encMedia && !opened.mediaUrls?.length && {
          mediaUrls: files.map(photo => ({ url: photo.uri, type: "image", mimeType: photo.type })),
        }),
        author: "me",
        isRead: false,
      }]);
    } finally {
      await Promise.all(ciphertextUris.map(deleteQuietly));
      if (!keepPlaintext) {
        await Promise.all(plainUris.map((uri, index) => uri === batch.files[index].uri ? undefined : deleteQuietly(uri)));
      }
    }
  }

  /**
   * End-to-end encrypted attachment, when the conversation encrypts text.
   *
   * The file is sealed with a fresh key and uploaded as opaque bytes; the key,
   * real type, layout, placeholder and caption go in a descriptor sealed into
   * `content` exactly like a text message. Returns false — and the caller
   * sends the plain upload it always has — whenever the chat cannot be
   * encrypted or anything before the upload fails. A descriptor is never sent
   * unless it came back sealed.
   */
  private async uploadMediaEncrypted(
    job: MediaSendJob,
    convId: ID,
    txHash?: string,
    tipTxHash?: string,
  ): Promise<boolean> {
    const peer = peerAddressForConversation(convId, job.address);
    if (!peer) return false;
    try {
      if (!(await wantsEncryptionTo(peer))) return false;
      if (!(await prepareSession(peer))) return false;
    } catch {
      return false;
    }

    const isVoice = job.msgType === "voice";
    const kind: MediaKind = isVoice ? "audio" : job.mediaType;
    let cipher: { uri: string; size: number; plainSize: number } | null = null;
    let wire: string;
    let plainUri: string;
    let descriptor: MediaDescriptor;
    try {
      const prepared = await prepareMediaDescriptor({
        uri: job.uri,
        kind,
        mime: job.mimeType,
        caption: job.caption || undefined,
        name: job.mediaType === "file" || job.mediaType === "audio" ? job.fileName || "file" : undefined,
        duration: isVoice ? job.voiceDuration : job.duration,
        thumbnailUri: job.thumbnailUri,
      });
      plainUri = prepared.plainUri;
      cipher = await encryptFileToCache(prepared.plainUri, prepared.fileKey, { scrubMp4: kind === "video" || kind === "audio" });
      descriptor = {
        ...prepared.descriptor,
        size: cipher.plainSize,
        ...(job.mediaOptions && kind === "video" ? { opts: job.mediaOptions } : {}),
      };
      const sealed = await prepareOutgoing(peer, encodeMediaDescriptor(descriptor));
      if (!sealed.encrypted) {
        await deleteQuietly(cipher.uri);
        return false;
      }
      wire = sealed.content;
    } catch (e: any) {
      log.warn("encrypted media: falling back to plain upload:", e?.message || e);
      await deleteQuietly(cipher?.uri);
      return false;
    }

    const timeout = kind === "file" ? UPLOAD_TIMEOUT_FILE : job.mediaType === "image" && !isVoice ? UPLOAD_TIMEOUT_IMAGE : UPLOAD_TIMEOUT_VIDEO;
    let serverMsg: DmMessage;
    try {
      serverMsg = await withRetry(
        () =>
          withTimeout(
            uploadDmMedia({
              conversationId: convId,
              senderId: job.address,
              files: [{ uri: cipher!.uri, name: "media.bin", type: "application/octet-stream" }],
              msgType: isVoice ? "voice" : "media",
              voiceDuration: isVoice ? job.voiceDuration : undefined,
              content: wire,
              replyTo: job.replyTo?._id,
              txHash,
              tipTxHash,
              encryptedKind: kind,
              timeoutMs: timeout,
              destruct: job.destruct,
              ...dmUploadTracking(job.tempId),
            }),
            timeout,
            `${kind} upload`,
          ),
        MAX_UPLOAD_RETRIES,
        `${kind} upload`,
      );
    } finally {
      await deleteQuietly(cipher.uri);
    }

    if (serverMsg?._id) {
      rememberLocalPlaintext(serverMsg._id, plainUri);
      dmActions.upsertMessages(convId, [{
        ...serverMsg,
        _clientKey: job.tempId,
        content: job.caption || "",
        encrypted: true,
        undecryptable: false,
        encMedia: descriptor,
        author: "me",
        isRead: false,
      }]);
    }
    log.debug("uploadMedia (encrypted) complete:", convId, serverMsg?._id);
    return true;
  }


  private makeTempId(): string {
    this.counter += 1;
    return `temp-${Date.now()}-${this.counter}-${Math.random().toString(36).slice(2, 6)}`;
  }

  private buildOptimistic(params: {
    tempId: string;
    conversationId: ID;
    userId: string;
    content: string;
    msgType: DmMsgType;
    replyTo?: DmMessage | null;
    mediaUrls?: DmMediaUrl[];
    localMediaUri?: string;
    uploadStatus?: "pending" | "complete" | "failed";
    tipAmount?: number;
    paymentStatus?: "pending" | "confirmed" | null;
    voiceDuration?: number;
  }): OptimisticMessage {
    const seenOnce = !!params.replyTo && (isSeenOnce(params.replyTo.destruct) || isPrivatePhoto(params.replyTo));
    const replyPreview: ReplyPreview | undefined = params.replyTo
      ? {
          _id: params.replyTo._id,
          content: seenOnce ? "" : params.replyTo.content?.slice(0, 200) || "",
          msgType: (params.replyTo.msgType as DmMsgType) || "msg",
          mediaUrls: seenOnce ? [] : params.replyTo.mediaUrls?.slice(0, 1) || [],
          voiceDuration: params.replyTo.voiceDuration || null,
          encMedia: seenOnce ? null : params.replyTo.encMedia ?? null,
          ...(seenOnce && params.replyTo.destruct
            ? {
                destruct: {
                  mode: params.replyTo.destruct.mode,
                  kind: seenOnceKind(params.replyTo),
                  openedAt: params.replyTo.destruct.openedAt,
                  marker: params.replyTo.destruct.marker,
                },
              }
            : {}),
          sender:
            typeof params.replyTo.sender === "object"
              ? (params.replyTo.sender as any)
              : { _id: String(params.replyTo.sender) },
        }
      : undefined;

    return {
      _id: params.tempId,
      _optimistic: true,
      _tempId: params.tempId,
      _localMediaUri: params.localMediaUri,
      conversation: params.conversationId,
      sender: params.userId || "me",
      author: "me",
      content: params.content,
      msgType: params.msgType,
      mediaUrls: params.mediaUrls,
      replyTo: replyPreview,
      uploadStatus: params.uploadStatus,
      tipAmount: params.tipAmount ?? null,
      paymentStatus: params.paymentStatus ?? null,
      voiceDuration: params.voiceDuration,
      createdAt: new Date().toISOString(),
    };
  }
}

/** Singleton send queue — import and use throughout the app. */
export const dmSendQueue = new DmSendQueue();
