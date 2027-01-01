import { shortDayTime } from '../libs/date.util';
import { filePart } from "./post-files.service";
import { completeDraftReceipt } from "../libs/draft-receipt";
import { consumePublishedDraft } from "../hooks/useDrafts";
import { useCallback, useEffect, useRef } from "react";
import { useSnapshot } from "valtio";
import i18n from "i18next";
import {
  uploadState,
  uploadActions,
  ownsUploadJob,
  type UploadJob,
  type MintParams,
} from "../store/upload.store";
import { unwrapUploadResponse, xhrUploadFormData, isRateLimitUploadError, type XhrUploadError } from "../libs/xhr-upload";
import { sendAgainWhenLost } from "../libs/upload-again";
import { getContractsForMint } from "../libs/contract.factory";
import { createAuthAdapter } from "../services/auth/authAdapter";
import { mintNftOnChainWithFee, mintWithBounty } from "../services/mint.service";
import { getMintFee, keepPostOffChain } from "../services/nft.service";
import { broadcastSolanaMint } from "../services/solana.service";
import { supportedTokens } from "../config/constants";
import { toastError, toastSuccess } from "../libs/toast";
import { sendToMany } from "./dm/bulk-reply";
import { attachShopListings } from "../libs/attach-shop-listings";
import { parseTxError } from "../libs/web3.util";
import { queryClient } from "../config/queryClient";
import { fundBountyWithAppTokens } from "./app-tokens.service";
import { startPostTest } from "./postTest.service";
import { addItemToFolder } from "./bookmark.service";
import { feedEvents } from "../libs/eventBus";
import { markPublishedProfileStale } from "../libs/profilePublication";
import { postLandingActions } from "../libs/postLanding";
import type { MintNftResponse } from "../services/nft.service";
import { createPoll } from "../services/polls.service";
import { savePostLyrics } from "./post-lyrics.service";
import { prepareWalletForQueuedMint } from "../libs/wallet-signing-preflight";
import { getDraftVideo, releaseDraftVideo, waitForDraftVideo, sendDraftFile } from "./draftVideo";
import { needsResumableUpload } from "../libs/upload-limits";
import { forgetDraftImages, resolveDraftImages } from "./draftImage";
import { watchPostVideo } from "./post-video-watch";
import { notePostPublished } from "../libs/review-prompt";
import { translateCopy as _translateCopy } from '../i18n/copy';
import { MAX_VIDEO_SET_EXTRAS, videoSetIds } from "../libs/video-set";

/** The slides already made for a job, so a retry of the post itself does not make them again. */
const videoSlidesFor = new Map<string, number[]>();

// Abort tracking per-job
const abortFlags: Record<string, { current: boolean }> = {};

/** Backoff when api.dehub.io's Solana RPC returns 429 during /user_mint. */
const SOLANA_RATE_LIMIT_RETRIES = 3;
const SOLANA_RATE_LIMIT_DELAYS_MS = [10_000, 25_000, 60_000];

/**
 * How long the mint phase waits before it gives the post up as off-chain.
 *
 * Generous on purpose: a slow bundler or a chain having a bad minute must not
 * cost a mint that was always going to land. Nothing here is time-critical for
 * the creator either way, because the post is already live by this point.
 */
const MINT_DEADLINE_MS = 120_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function uploadMintFormData(
  job: UploadJob,
  fd: FormData,
  endpoint: string,
  abortRef: { current: boolean },
  onProgress: (frac: number) => void,
): Promise<any> {
  const canStart = () => ownsUploadJob(job);
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= SOLANA_RATE_LIMIT_RETRIES; attempt++) {
    if (abortRef.current || !canStart()) throw new Error("Upload cancelled");

    try {
      // Every post carries an idempotencyKey, so sending it again never makes two.
      return await sendAgainWhenLost(
        () => xhrUploadFormData<any>({ endpoint, formData: fd, onProgress, abortRef, canStart }),
        () => abortRef.current || !canStart(),
      );
    } catch (e: any) {
      lastError = e instanceof Error ? e : new Error(String(e?.message || e));
      const canRetry =
        job.isSolana &&
        isRateLimitUploadError(lastError.message) &&
        attempt < SOLANA_RATE_LIMIT_RETRIES;

      if (!canRetry) throw lastError;

      const delay = SOLANA_RATE_LIMIT_DELAYS_MS[attempt] ?? 60_000;
      console.warn(
        `[upload.processor] Solana RPC rate limit on ${endpoint}, ` +
          `retry ${attempt + 1}/${SOLANA_RATE_LIMIT_RETRIES} in ${delay / 1000}s`,
      );
      await sleep(delay);
    }
  }

  throw lastError ?? new Error(_translateCopy("copy.6efc5d27f30b", { defaultValue: "Upload failed" }));
}

export function getAbortRef(jobId: string) {
  if (!abortFlags[jobId]) abortFlags[jobId] = { current: false };
  return abortFlags[jobId];
}

export function cancelJob(jobId: string) {
  const job = uploadState.jobs.find((j) => j.id === jobId);
  // Cannot cancel once minting has started — the tx is already on-chain
  if (job?.status === "minting") return;
  const ref = abortFlags[jobId];
  if (ref) ref.current = true;
  uploadActions.fail(jobId, "Upload cancelled");
}

const isVideoPost = (job: UploadJob) =>
  (job.payload.postType === "video" || job.payload.postType === "short");

/**
 * The draft upload this job can post with, or null to send the file itself.
 *
 * Waits for the composer's upload when it is still running in this process,
 * reporting it as the job's own upload. After a restart that upload is gone,
 * so only an id it had already finished with is used — and the server answers
 * 409 for one that has expired, which falls back to the file.
 */
async function resolveDraftVideo(job: UploadJob, abortRef: { current: boolean }): Promise<string | null> {
  if (!isVideoPost(job) || !job.payload.video) return null;
  // A video post needs its thumbnail, and with a draft that is the only file sent.
  if (job.payload.postType === "video" && !job.payload.thumbnailUri) return null;
  const key = job.draftVideoKey;
  if (key && getDraftVideo(key)) {
    const draftId = await waitForDraftVideo(
      key,
      (frac) => uploadActions.updateProgress(job.id, frac * 0.8),
      abortRef,
    );
    if (abortRef.current) throw new Error("Upload cancelled");
    uploadActions.setDraftVideo(job.id, { key, draftId: draftId ?? undefined });
    return draftId;
  }
  return job.draftVideoId ?? null;
}

/**
 * A video carousel: videos two to four go up before the post as hidden slides
 * (each through the draft route, so a long clip is never one big request),
 * then the post names them in `videoSet`. Every slide has its own key, so a
 * retry after a failure halfway gets back the slides already made.
 */
async function uploadVideoSlides(
  job: UploadJob,
  abortRef: { current: boolean },
  onProgress: (frac: number) => void,
): Promise<number[]> {
  const extras = isVideoPost(job) ? (job.payload.extraVideos ?? []).slice(0, MAX_VIDEO_SET_EXTRAS) : [];
  const ids: Array<number | string | undefined> = [];
  for (const [i, clip] of extras.entries()) {
    if (abortRef.current) throw new Error("Upload cancelled");
    const share = (frac: number) => onProgress((i + frac) / (extras.length + 1));
    const draft = await sendDraftFile(clip, "video", abortRef, (frac) => share(frac * 0.9));
    if (!draft?.draftId) throw new Error(i18n.t("multiPost.uploadFailed"));
    const fd = new FormData();
    fd.append("idempotencyKey", `${job.id}-v${i + 2}`);
    fd.append("name", job.payload.bodyText.trim());
    fd.append("description", "");
    fd.append("chainId", String(job.chainId));
    fd.append("category", JSON.stringify(job.payload.categories));
    fd.append("postType", "video");
    fd.append("draftVideoId", String(draft.draftId));
    if (clip.thumbnailUri) {
      // @ts-ignore RN FormData file shape
      fd.append("files", { uri: clip.thumbnailUri, name: "thumbnail.jpg", type: "image/jpeg" } as any);
    }
    fd.append("streamInfo", "{}");
    fd.append("plans", "[]");
    fd.append("videoSlide", "true");
    fd.append("mintOptOut", "true");
    if (job.walletAddress) fd.append("address", job.walletAddress.toLowerCase());
    const res = unwrapUploadResponse<any>(await uploadMintFormData(job, fd, "/user_mint", abortRef, () => {}));
    ids.push(res?.createdTokenId);
    share(1);
  }
  return videoSetIds(ids);
}

function rebuildFormData(
  job: UploadJob,
  draftVideoId: string | null = null,
  draftImageIds: (string | null)[] | null = null,
): FormData {
  const { payload, walletAddress } = job;
  const fd = new FormData();
  const videoSet = videoSlidesFor.get(job.id);
  if (videoSet?.length) fd.append("videoSet", JSON.stringify(videoSet));

  // The job id is allocated once at enqueue and persisted with the job, so it
  // survives a Retry and a rehydrate — which is exactly what makes it the
  // right key. Both of those re-run this upload from the top, and before the
  // server understood the key that meant a second post whenever the first
  // send had actually reached it.
  fd.append("idempotencyKey", job.id);

  fd.append("name", payload.bodyText.trim());
  fd.append("description", payload.description.trim());
  if (payload.articleBody) fd.append("articleBody", payload.articleBody.trim());
  if (payload.articleBody) {
    fd.append("articleImageIncluded", String(!!payload.articleImageUri));
    fd.append("socialImageIncluded", String(!!payload.socialImageUri));
  }
  fd.append("chainId", String(job.chainId));
  fd.append("category", JSON.stringify(payload.categories));
  fd.append("postType", payload.postType);

  // "short" is no longer produced — the composer posts every video as `video`
  // — but a job queued by an older build can still be sitting in storage.
  if (payload.postType === "video" || payload.postType === "short") {
    if (draftVideoId) {
      // Already on the server: only the thumbnail rides along.
      fd.append("draftVideoId", draftVideoId);
      if (payload.videoTrim) {
        fd.append("trimStart", String(payload.videoTrim.start));
        fd.append("trimEnd", String(payload.videoTrim.end));
      }
      if (payload.videoEdits) fd.append("videoEdits", JSON.stringify(payload.videoEdits));
    } else if (payload.video) {
      // @ts-ignore RN FormData file shape
      fd.append("files", {
        uri: payload.video.uri,
        name: payload.video.name,
        type: payload.video.mimeType,
      } as any);
    }
    if (payload.thumbnailUri) {
      // @ts-ignore RN FormData file shape
      fd.append("files", {
        uri: payload.thumbnailUri,
        name: "thumbnail.jpg",
        type: "image/jpeg",
      } as any);
    }
    // After the thumbnail: a server that does not know the text layer yet
    // keeps reading the thumbnail where it always has.
    if (draftVideoId && payload.videoOverlayUri) {
      // @ts-ignore RN FormData file shape
      fd.append("videoOverlay", { uri: payload.videoOverlayUri, name: "video-text.png", type: "image/png" } as any);
    }
  } else if (payload.postType === "feed-audio") {
    if (payload.audio) {
      // @ts-ignore RN FormData file shape
      fd.append("feed-audio", {
        uri: payload.audio.uri,
        name: payload.audio.name,
        type: payload.audio.mimeType,
      } as any);
      if (payload.thumbnailUri) {
        const png = /\.png$/i.test(payload.thumbnailUri);
        fd.append("file", {
          uri: payload.thumbnailUri,
          name: png ? "thumbnail.png" : "thumbnail.jpg",
          type: png ? "image/png" : "image/jpeg",
        } as any);
      }
    }
  } else if (payload.postType === "feed-images") {
    // Photos already uploaded from the composer go by id; the rest as files.
    if (draftImageIds) fd.append("draftImageIds", JSON.stringify(draftImageIds));
    for (const [i, img] of payload.images.entries()) {
      if (draftImageIds?.[i]) continue;
      // @ts-ignore RN FormData file shape
      fd.append("feed-images", {
        uri: img.uri,
        name: img.name,
        type: img.mimeType,
      } as any);
    }
  }
  if (payload.articleBody && payload.postType === "feed-simple") {
    for (const [uri, name] of [[payload.articleImageUri, "article-image.jpg"], [payload.socialImageUri, "social-image.jpg"]]) {
      if (uri) fd.append("file", { uri, name, type: "image/jpeg" } as any);
    }
  }

  // Access and monetization ride every post type, as they do from web — the
  // composer already sends "{}" when nothing is set.
  fd.append("streamInfo", payload.streamInfoJson || "{}");

  fd.append("plans", JSON.stringify(payload.planIds || []));
  if (walletAddress) fd.append("address", walletAddress.toLowerCase());

  // Solana posts (#41): backend reads `minter` (base58, case-sensitive) to build
  // the partially-signed mint transaction.
  if (job.isSolana && job.solanaAddress) {
    fd.append("minter", job.solanaAddress);
  }

  if (job.isQuote && job.quotedTokenId != null) {
    fd.append("quotedTokenId", String(job.quotedTokenId));
  }

  if (payload.scheduledAt) {
    fd.append("scheduledAt", payload.scheduledAt);
  }
  if (payload.spacing === "skip") {
    fd.append("spacing", "skip");
  }

  // Tells the backend to keep the post at status 'signed' for good, and to
  // exempt it from the sweep that fails tokens which never got minted.
  if (job.mintOptOut) {
    fd.append("mintOptOut", "true");
  } else if (job.storageTokens) {
    fd.append("storageTokens", String(job.storageTokens));
  }

  // Only sent when it is 'mature': the server treats an absent rating as safe
  // and deliberately stores nothing for it.
  if (payload.contentRating === "mature") {
    fd.append("contentRating", "mature");
  }

  // Same rule, other direction: absent is what "not kids content" means, so a
  // false would store a second representation of the same state.
  if (payload.forKids === true) {
    fd.append("forKids", "true");
  }

  // Alt text. Only sent when something was described.
  if (payload.mediaDescriptions?.some(Boolean)) {
    fd.append("mediaDescriptions", JSON.stringify(payload.mediaDescriptions));
  }

  // Comic: the photos show as collector cards, each page with its caption.
  if (payload.layout === "comic") {
    fd.append("layout", "comic");
    if (payload.mediaCaptions?.some(Boolean)) {
      fd.append("mediaCaptions", JSON.stringify(payload.mediaCaptions));
    }
    if (payload.comicBorder) fd.append("comicBorder", payload.comicBorder);
  }

  // Content warning. Only sent when there is one.
  if (payload.destruct) fd.append("destruct", String(payload.destruct));

  if (payload.spoilerText?.trim()) {
    fd.append("spoilerText", payload.spoilerText.trim());
  }

  // Closed price card. Only sent when true.
  if (payload.hideAssetCards) {
    fd.append("hideAssetCards", "true");
  }

  // Closed link previews, so no surface draws a card for those links.
  if (payload.hiddenLinkPreviews?.length) {
    fd.append("hiddenLinkPreviews", JSON.stringify(payload.hiddenLinkPreviews));
  }

  // Who may quote it. Only sent when it is narrower than anyone.
  if (payload.quotePolicy) {
    fd.append("quotePolicy", payload.quotePolicy);
  }

  // Who may reply. Only sent when it is narrower than anyone.
  if (payload.replyPolicy) {
    fd.append("replyPolicy", payload.replyPolicy);
  }

  // The file on a text or photo post; the server checks it is yours.
  const file = filePart(payload.postFile, payload.postType);
  if (file) fd.append("postFile", file);

  // How others may reuse it. Only sent for a Creative Commons license.
  if (payload.license && payload.license !== "all-rights-reserved") {
    fd.append("license", payload.license);
  }

  // Who may see it. Only sent when it is narrower than everyone.
  if (payload.visibility) {
    fd.append("visibility", payload.visibility);
    if (payload.visibility === "lists") fd.append("audience", JSON.stringify(payload.audience ?? []));
  }

  // The Shop board. Only sent when there is one — an empty array is a valid
  // "clear it" instruction on a post that has nothing to clear.
  if (payload.shopLinks?.length) {
    fd.append("shopLinks", JSON.stringify(payload.shopLinks));
  }

  // What we are about to attach in Supabase. A render hint for the feed cards
  // only — the listings themselves need the tokenId this request returns.
  if (payload.shopListingIds?.length) {
    fd.append("shopListingCount", String(payload.shopListingIds.length));
  }

  return fd;
}

async function processJob(job: UploadJob): Promise<void> {
  // Jobs saved before quotes explicitly opted out did not record a mint
  // choice. Quote mode had no such choice; recover them without a wallet.
  if (job.isQuote && job.mintOptOut == null) job = { ...job, mintOptOut: true };
  const abortRef = getAbortRef(job.id);
  abortRef.current = false;

  let mintParams = job.mintParams;

  // The queue outlives the composer, so it cannot rely on the Post button's
  // foreground wallet state. Ask for the wallet explicitly before either the
  // first upload or a retry. This keeps a locked wallet as a prompt, not a red
  // failed row after the backend has already created the post.
  if (!job.mintOptOut && !job.isSolana) {
    const provider = await createAuthAdapter().getProvider();
    await prepareWalletForQueuedMint(provider);
  }

  // Upload phase (skip if we already have mintParams from a previous attempt)
  if (!ownsUploadJob(job)) return;
  if (!mintParams) {
    uploadActions.updateStage(job.id, "uploading");

    const endpoint = "/user_mint";
    const onProgress = (frac: number) => uploadActions.updateProgress(job.id, frac * 0.8);

    const uploadEditedDraft = async () => {
      if (!job.payload.video || !ownsUploadJob(job) || abortRef.current) throw new Error(i18n.t("multiPost.uploadFailed"));
      const type = job.payload.postType === "short" ? "short" : "video";
      const result = await sendDraftFile(job.payload.video, type, abortRef, onProgress);
      if (!result?.draftId || !ownsUploadJob(job) || abortRef.current) throw new Error(i18n.t("multiPost.uploadFailed"));
      const draftId = String(result.draftId);
      uploadActions.setDraftVideo(job.id, { draftId });
      return draftId;
    };
    // A video that has to go up as a draft: the server cuts trims and edits
    // from the draft, and a file over the buffered cap can only go that way.
    // Sending a big video as one request failed every retry with a size error
    // (e.g. when the composer's own draft upload died while the server was down).
    const edited = !!(job.payload.videoTrim || job.payload.videoEdits || job.payload.videoOverlayUri)
      || (isVideoPost(job) && !!job.payload.video && await needsResumableUpload(job.payload.video.uri));
    if (isVideoPost(job) && job.payload.extraVideos?.length && !videoSlidesFor.has(job.id)) {
      videoSlidesFor.set(job.id, await uploadVideoSlides(job, abortRef, (frac) => onProgress(frac * 0.5)));
    }
    let draftVideoId = await resolveDraftVideo(job, abortRef);
    if (!draftVideoId && edited) draftVideoId = await uploadEditedDraft();
    if (!ownsUploadJob(job) || abortRef.current) return;
    let res: any;
    if (draftVideoId) {
      // The video went up while the post was being written; what is left is
      // the thumbnail and the fields, so the bar skips past the upload.
      uploadActions.updateProgress(job.id, 0.8);
      try {
        res = await uploadMintFormData(job, rebuildFormData(job, draftVideoId), endpoint, abortRef, () => {});
      } catch (e) {
        const err = e as XhrUploadError;
        if (err.status !== 409 || err.code !== "DRAFT_UNAVAILABLE") throw e;
        // Expired, failed or already used: send the file the old way, once.
        console.warn("[upload.processor] draft video unavailable — uploading the file instead");
        uploadActions.setDraftVideo(job.id, {});
        uploadActions.updateProgress(job.id, 0, true);
        const replacement = edited ? await uploadEditedDraft() : null;
        res = await uploadMintFormData(job, rebuildFormData(job, replacement), endpoint, abortRef, onProgress);
      }
    } else {
      const imageUris = job.payload.postType === "feed-images" ? job.payload.images.map((i) => i.uri) : [];
      const draftImageIds = await resolveDraftImages(imageUris);
      if (abortRef.current) throw new Error("Upload cancelled");
      if (draftImageIds) {
        try {
          res = await uploadMintFormData(job, rebuildFormData(job, null, draftImageIds), endpoint, abortRef, onProgress);
        } catch (e) {
          const err = e as XhrUploadError;
          if (err.status !== 409 || err.code !== "DRAFT_UNAVAILABLE") throw e;
          console.warn("[upload.processor] draft photo unavailable — uploading the files instead");
          uploadActions.updateProgress(job.id, 0, true);
          res = await uploadMintFormData(job, rebuildFormData(job), endpoint, abortRef, onProgress);
        }
      } else {
        res = await uploadMintFormData(job, rebuildFormData(job), endpoint, abortRef, onProgress);
      }
      forgetDraftImages(imageUris);
    }
    // The server has the video either way now.
    releaseDraftVideo(job.draftVideoKey);

    uploadActions.updateProgress(job.id, 0.82);
    uploadActions.updateStage(job.id, "processing");

    const result = unwrapUploadResponse(res);
    if (result?.error) {
      // error_msg/msg is often a one-line summary ("Failed to mint NFT") with
      // the actual cause only in the rest of the backend's response body.
      console.error(`[upload.processor] ${endpoint} returned an error`, result);
      throw new Error(result?.error_msg || result?.msg || result?.message || _translateCopy("copy.6efc5d27f30b", { defaultValue: "Upload failed" }));
    }

    if (!ownsUploadJob(job)) return;
    const createdTokenId = Number(result?.createdTokenId);

    // This post ran past the daily free allowance and the server has opened a
    // bill for it. Kept on the job rather than in a local, so a queue resumed
    // after a restart still knows what it owes.
    if (result?.quota?.amountDhb > 0 && result?.quota?.recipient) {
      uploadActions.attachQuotaBill(job.id, {
        chargeId: String(result.quota.chargeId),
        amountDhb: Number(result.quota.amountDhb),
        recipient: result.quota.recipient,
      });
    }

    // `duplicate` means this exact upload had already reached the server — the
    // first send's response just never got back to us. The post exists and no
    // second one was made, so this job only has to finish against the token
    // that is already there.
    //
    // Only `alreadyMinted` changes what happens next: that token is on chain,
    // so there is no signature to use and the mint phase must be skipped. A
    // duplicate that is still off-chain comes back carrying a fresh
    // authorization and falls through to the normal branches below.
    if (result?.duplicate && result?.alreadyMinted) {
      if (!Number.isFinite(createdTokenId)) {
        throw new Error(_translateCopy("copy.0e52f330fb82", { defaultValue: "Your upload is saved but the post didn't finish. Try again." }));
      }
      mintParams = { createdTokenId, alreadyMinted: true } as MintParams;
      uploadActions.updateStage(job.id, "processing", mintParams);
    }
    // Scheduled: the server parked the token at status 'scheduled' and the
    // cron publishes it at the chosen time. The response still carries a mint
    // signature, but using it NOW would put a not-yet-visible post on-chain
    // ahead of its schedule — skip the mint phase exactly like an off-chain
    // post's.
    else if (result?.scheduled) {
      if (!Number.isFinite(createdTokenId)) {
        throw new Error(_translateCopy("copy.0e52f330fb82", { defaultValue: "Your upload is saved but the post didn't finish. Try again." }));
      }
      mintParams = { createdTokenId, scheduled: true, scheduledAt: result?.scheduledAt, spaced: !!result?.spaced } as MintParams;
      uploadActions.updateStage(job.id, "processing", mintParams);
    } else if (job.mintOptOut) {
      // Published off-chain: the API call WAS the whole upload. The post is
      // already in the feed, so there is no signature to validate — the mint
      // phase below is skipped and only the poll still has work to do.
      if (!Number.isFinite(createdTokenId)) {
        throw new Error(_translateCopy("copy.0e52f330fb82", { defaultValue: "Your upload is saved but the post didn't finish. Try again." }));
      }
      mintParams = { createdTokenId } as MintParams;
      uploadActions.updateStage(job.id, "processing", mintParams);
    } else {

      // Solana mint: backend returns a partially-signed tx + mint address instead of v/r/s.
      const isSolanaMint = !!(result?.isSolana && result?.transaction && result?.mintAddress);
      if (job.isSolana || isSolanaMint) {
        if (!isSolanaMint || !Number.isFinite(createdTokenId)) {
          throw new Error(
            result?.isSolana
              ? _translateCopy("copy.84b7e19c6085", { defaultValue: "Couldn't finish the mint. Try again." })
              : _translateCopy("copy.0dffdf8d227e", { defaultValue: "Posting to Solana isn't available right now. Pick another chain." }),
          );
        }
        mintParams = {
          createdTokenId,
          solanaTransaction: result.transaction,
          solanaMintAddress: result.mintAddress,
        } as MintParams;
        uploadActions.updateStage(job.id, "processing", mintParams);
      } else {
        const timestamp = result?.timestamp;
        const v = result?.v;
        const r = result?.r;
        const s = result?.s;

        if (!Number.isFinite(createdTokenId) || timestamp == null || v == null || !r || !s) {
          throw new Error(_translateCopy("copy.7e94ef2e9800", { defaultValue: "The post couldn't be minted. Try again." }));
        }

        mintParams = { createdTokenId, timestamp, v, r, s, uri: result?.uri };
        uploadActions.updateStage(job.id, "processing", mintParams);
      }
    } // end of the on-chain signature handling

    /**
     * Put the picked store listings on the post, now that it has a tokenId.
     *
     * Here rather than in any one branch above: every branch has just settled
     * `mintParams`, and the post exists in all of them. Not awaited into the
     * failure path — the post is published by now, and a Supabase hiccup must
     * not fail an upload the creator can fix from the post's options menu.
     *
     * Skipped for a duplicate, whose original send already attached them.
     */
    // The post exists from here on — the mint is a separate leg — so the
    // feeds can show it now, and the pill follows its video being prepared.
    if (!mintParams.scheduled) {
      postLandingActions.published(job.id);
      markPublishedProfileStale(queryClient, job.walletAddress);
      feedEvents.requestRefresh({ quiet: true });
      if (isVideoPost(job) && Number.isFinite(mintParams.createdTokenId)) {
        watchPostVideo(job.id, mintParams.createdTokenId);
      }
    }

    // Hold the bounty from the in-app balance. The server reads the reward
    // and the number of people from the post and switches the bounty off on
    // the post if it can't be paid, so a failure here keeps the post.
    if (job.isBounty && job.bountyConfig?.paidWith === "app" && Number.isFinite(mintParams.createdTokenId)) {
      try {
        await fundBountyWithAppTokens(mintParams.createdTokenId);
        void queryClient.invalidateQueries({ queryKey: ["app-tokens-me"] });
      } catch (e: any) {
        toastError(e?.code === "INSUFFICIENT"
          ? _translateCopy("appTokens.bountyShort", { defaultValue: "Posted without the bounty: not enough tokens in your balance." })
          : _translateCopy("appTokens.bountyFailed", { defaultValue: "Posted, but the bounty could not be added." }));
      }
    }

    if (job.payload.coverTest && !result?.duplicate && Number.isFinite(mintParams.createdTokenId)) {
      void startPostTest(mintParams.createdTokenId, job.payload.coverTest).catch(() => {
        toastError(_translateCopy("postTest.notStarted", { defaultValue: "Your post is up, but the cover and title test did not start." }));
      });
    }

    const shareGroups = job.payload.shareGroups;
    if (shareGroups && !result?.duplicate && Number.isFinite(mintParams.createdTokenId)) {
      const link = `https://riftn.com/app/post/${mintParams.createdTokenId}`;
      const missed = () => toastError(_translateCopy("subscriptions.groupsMissed", { defaultValue: "Not sent to every group. Share it from the post." }));
      // Spaced out by the server: the link would open nothing yet.
      if (mintParams.scheduled) missed();
      else void sendToMany([], shareGroups.ids, shareGroups.me, link).then(({ ok, total }) => { if (ok < total) missed(); }, missed);
    }

    const listingIds = job.payload.shopListingIds;
    if (listingIds?.length && !result?.duplicate) {
      void attachShopListings(mintParams.createdTokenId, listingIds, job.walletAddress ?? null).then(
        ({ failed }) => {
          if (failed > 0) {
            toastError(
              _translateCopy("copy.e7b56eb3dc12", { defaultValue: "Your post is up, but {{count}} shop items could not be attached. Add them from the post menu.", count: failed }),
            );
          }
        },
      );
    }
  }

  // Final abort check before minting — once we call the contract there's no undo
  if (abortRef.current) {
    throw new Error("Upload cancelled");
  }

  // Mint phase — skipped wholesale for a post published off-chain, parked as
  // scheduled, or already minted by the send this one is a repeat of.
  // Everything after it (the poll, the done stage) runs the same.
  if (!job.mintOptOut && !mintParams.scheduled && !mintParams.alreadyMinted) {
    uploadActions.updateProgress(job.id, 0.85);
    uploadActions.updateStage(job.id, "minting");

    /**
     * The mint, with a deadline.
     *
     * Nothing in this leg has a wall clock of its own — the smart account
     * signs, the bundler is waited on, and a stall anywhere in there leaves
     * the job parked on "minting" for as long as the app is open. The post is
     * already published by this point, so the real cost is not the wait: the
     * backend marks a 'signed' token failed three minutes after it was
     * created unless it is flagged deliberately off-chain, and the creator
     * loses the post along with the mint.
     *
     * So the mint gets a deadline, and missing it keeps the post rather than
     * failing the job. A signature that lands late still mints — the indexer
     * clears mintOptOut when it confirms.
     */
    const mintDone = (async () => {
      // Solana mint (#41): sign the partial tx as fee payer + broadcast — no EVM contracts.
      if (job.isSolana && mintParams.solanaTransaction && mintParams.solanaMintAddress) {
        uploadActions.updateProgress(job.id, 0.9);
        const sol = await broadcastSolanaMint({
          transactionBase64: mintParams.solanaTransaction,
          mintAddress: mintParams.solanaMintAddress,
          tokenId: mintParams.createdTokenId,
          chainId: job.chainId,
        });
        if (sol.confirmWarning) {
          toastError(sol.confirmWarning);
        }
      } else {
        const { collectionContract, controllerContract } =
          await getContractsForMint(job.chainId);

        uploadActions.updateProgress(job.id, 0.9);

        let tx: any;

        if (job.isBounty && job.bountyConfig && job.bountyConfig.paidWith !== "app") {
          const bountyToken = supportedTokens.find(
            (t) => t.symbol === job.bountyConfig!.tokenSymbol && t.chainId === job.chainId,
          );
          if (!bountyToken) throw new Error(_translateCopy("copy.a01f7095a46d", { defaultValue: "Unsupported bounty token for this chain" }));

          tx = await mintWithBounty(
            controllerContract,
            mintParams.createdTokenId,
            mintParams.timestamp!,
            mintParams.v!,
            mintParams.r!,
            mintParams.s!,
            bountyToken as any,
            Number(job.bountyConfig.rewardPerPerson),
            Number(job.bountyConfig.viewers),
            Number(job.bountyConfig.commenters),
            mintParams.uri,
          );
        } else {
          // The fee, when there is one, rides in the same user operation as the
          // mint — one signature, one sponsored transaction. With nothing to
          // charge this is exactly the old mintNftOnChain call.
          const fee = await getMintFee(job.chainId);
          const provider = await createAuthAdapter().getProvider();
          tx = await mintNftOnChainWithFee(
            collectionContract,
            provider,
            mintParams.createdTokenId,
            mintParams.timestamp!,
            mintParams.v!,
            mintParams.r!,
            mintParams.s!,
            fee,
            mintParams.uri,
          );
        }

        await tx?.wait?.(1);
      }
    })().then(() => "minted" as const);

    // Nothing awaits this once the deadline wins, so give it a handler of its
    // own or a late failure surfaces as an unhandled rejection.
    mintDone.catch(() => {});

    let deadline: ReturnType<typeof setTimeout> | undefined;
    const outcome = await Promise.race([
      mintDone,
      new Promise<"stalled">((resolve) => {
        deadline = setTimeout(() => resolve("stalled"), MINT_DEADLINE_MS);
      }),
    ]).finally(() => {
      if (deadline) clearTimeout(deadline);
    });

    if (outcome === "stalled") {
      console.warn("[upload.processor] mint did not finish in time — keeping the post off-chain");
      await keepPostOffChain(mintParams.createdTokenId);
      toastSuccess(_translateCopy("copy.29cac0bde471", { defaultValue: "Posted, but not minted" }), {
        description: _translateCopy("copy.e6c93b38fa24", { defaultValue: "The mint did not go through. Your post is live. Mint it any time from the post menu." }),
      });
    }
  } // end of the mint phase

  let pollPublished = true;
  if (job.payload.pollData) {
    try {
      await createPoll({
        tokenId: mintParams.createdTokenId,
        question: job.payload.pollData.question,
        options: job.payload.pollData.options,
        expiresAt: job.payload.pollData.expiresAt,
        isMultipleChoice: job.payload.pollData.isMultipleChoice,
      });
    } catch (e) {
      pollPublished = false;
      console.warn("[upload.processor] poll creation failed:", e);
    }
  }

  if (job.payload.lyrics && ownsUploadJob(job)) {
    // A failed save must never retry the already published post.
    await savePostLyrics(mintParams.createdTokenId, job.payload.lyrics).catch(() => {
      toastError(_translateCopy("audioPost.lyricsNotAdded", { defaultValue: "Your post is up, but the lyrics were not saved. Add them from Edit post." }));
    });
  }

  if (job.payload.playlistId && ownsUploadJob(job)) {
    try {
      const saved = await addItemToFolder(job.payload.playlistId, mintParams.createdTokenId);
      if (!saved.status) throw new Error();
      void queryClient.invalidateQueries({ queryKey: ["profile-playlists", job.walletAddress.toLowerCase()] });
    } catch {
      // A failed save must never retry the already published audio post.
      toastError(_translateCopy("bookmarks.playlist.saveFailed", { defaultValue: "Audio posted. Use Save on the post to add it to the playlist." }));
    }
  }
  uploadActions.updateProgress(job.id, 1);
  uploadActions.updateStage(job.id, "done");
  void notePostPublished();
  void queryClient.invalidateQueries({ queryKey: ["infinite-feed", "community-feed"] });
  const receipt = Object.fromEntries(Object.entries(job.draftReceipt ?? {}).filter(([key]) => pollPublished || !/:poll/.test(key)));
  const consumed = completeDraftReceipt(receipt);
  if (consumed && pollPublished && job.sourceDraftId) await consumePublishedDraft(job.sourceDraftId, job.walletAddress);

  // The bill for a post that ran past the free allowance.
  //
  // Settled last, after the post is finished and the mint (which has its own
  // prompt) is out of the way — two wallet sheets fighting over one post is
  // worse than two in sequence. Read off the store rather than the local
  // `result`, so a job resumed from a restart still pays what it owes.
  //
  // Deliberately does not fail the job: the post is published, and turning a
  // live post into a red "failed" row because a transfer was declined would
  // be a lie. Declining leaves the bill open, which is what blocks the NEXT
  // paid post — that is the collection lever, not an oversight.
  const quotaBill = uploadState.jobs.find((j) => j.id === job.id)?.quotaBill ?? job.quotaBill;
  if (!ownsUploadJob(job)) return;
  if (quotaBill?.amountDhb && quotaBill.recipient) {
    try {
      const { payPostQuota, settlePostPayment, rememberPostPayment, forgetRevertedPostPayment } = await import("./post-quota-payment");
      const payment = await payPostQuota(quotaBill.amountDhb, quotaBill.recipient, undefined,
        receipt => rememberPostPayment(job.walletAddress, receipt),
        receipt => forgetRevertedPostPayment(job.walletAddress, receipt), job.walletAddress);
      const settled = await settlePostPayment(job.walletAddress, payment);
      if (settled === "settled") {
        toastSuccess(i18n.t("postQuota.paidForPost", { amount: quotaBill.amountDhb.toLocaleString() }));
      } else if (settled === "pending") {
        // The DHB has left the wallet. Never offer a retry here — the transfer
        // is the part that cannot be repeated safely, and the hash is stashed
        // and re-sent on its own.
        toastSuccess(_translateCopy("copy.9b032dc30cbb", { defaultValue: "Payment sent, still confirming" }), {
          description: i18n.t("postQuota.transferredConfirming"),
        });
      } else {
        // Retries are spent. Saying "we will finish confirming it shortly" here
        // was false — the app had just stopped trying — and the creator would
        // next meet this as an unexplained charge blocking their next paid post.
        const ref = payment.txHash;
        // null, not an Error: toastError renders the error's own message when
        // it has one and only falls back to this string otherwise.
        toastError(
          null,
          i18n.t("postQuota.sentUnconfirmed"),
          {
            description: _translateCopy("copy.a5784b46e3aa", { defaultValue: "Quote this transaction to support: {{value1}}…{{value2}}", value1: ref.slice(0, 10), value2: ref.slice(-8) }),
          },
        );
      }
    } catch (e: any) {
      toastError(
        e,
        i18n.t("postQuota.transferIncomplete"),
        { description: _translateCopy("copy.0d89be7fbc58", { defaultValue: "This post is published but unpaid." }) },
      );
    }
  }

  const crossPostIds = job.payload.crossPostAccountIds ?? [];
  if (crossPostIds.length) {
    const p = job.payload;
    const media = [...(p.video ? [p.video] : []), ...(p.images ?? [])].map((m) => ({
      uri: m.uri,
      mimeType: m.mimeType,
      name: m.name,
    }));
    void import("./multipost.service").then(({ crossPost }) =>
      crossPost({
        wallet: job.walletAddress ?? null,
        text: [p.bodyText, p.description].filter(Boolean).join("\n\n"),
        media,
        editedVideo: !!(p.video && (p.videoTrim || p.videoEdits)),
        accountIds: crossPostIds,
        scheduledAt: mintParams.scheduled ? (mintParams.scheduledAt ?? p.scheduledAt ?? null) : null,
        tokenId: mintParams.createdTokenId,
      }),
    );
  }

  if (mintParams.scheduled) {
    // Nothing to refresh — the post stays invisible until the cron flips it.
    const when = mintParams.scheduledAt ? shortDayTime(mintParams.scheduledAt) : null;
    toastSuccess(mintParams.spaced ? _translateCopy("postSpacing.spacedTitle", { defaultValue: "Spaced out" }) : _translateCopy("copy.792678842e2f", { defaultValue: "Post scheduled" }), {
      description: when ? _translateCopy("copy.b21f3ed78786", { defaultValue: "It will publish {{value1}}.", value1: when }) : _translateCopy("copy.94ff209d1e70", { defaultValue: "It will publish at the scheduled time." }),
    });
  } else {
    setTimeout(() => feedEvents.requestRefresh({ quiet: true }), 3000);
    toastSuccess(_translateCopy("copy.8a6efaa17e94", { defaultValue: "Post sent" }), {
      description: _translateCopy("copy.199206f8fb40", { defaultValue: "Your post is being processed. It may take a moment to appear in your feed." }),
    });
  }
}

export function useUploadProcessor() {
  const snap = useSnapshot(uploadState);
  const processingRef = useRef(false);

  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  const processNext = useCallback(async function drainQueue() {
    if (processingRef.current) return;

    const next = uploadActions.getNextJob();
    if (!next) return;

    processingRef.current = true;
    try {
      await processJob(next);
    } catch (e: any) {
      console.error("[upload.processor] job failed:", e);
      const isMintPhase = next.status === "minting";
      const raw = isMintPhase
        ? parseTxError(e, "send")
        : (e?.message || _translateCopy("copy.6efc5d27f30b", { defaultValue: "Upload failed" }));
      // The quoted post's author does not let this account quote it
      // (dehub-stream-backend src/repost/quote-policy). Nothing to retry.
      const quoteRefused = typeof raw === "string" &&
        (raw.includes("can quote this post") || raw.includes("does not allow quotes"));
      const msg = quoteRefused ? i18n.t("quotePolicy.refused") : raw;
      uploadActions.fail(next.id, typeof msg === "string" ? msg : _translateCopy("copy.6efc5d27f30b", { defaultValue: "Upload failed" }));
      postLandingActions.leave(next.id);
      toastError(msg);
    } finally {
      processingRef.current = false;
      // Clean up abort ref
      delete abortFlags[next.id];
      if (mounted.current && uploadActions.getNextJob()) void drainQueue();
    }
  }, []);

  // Watch for new queued jobs
  useEffect(() => {
    const hasWork = snap.jobs.some(
      (j) => j.status === "queued" || (j.status === "processing" && j.mintParams),
    );
    if (hasWork && !processingRef.current) {
      processNext();
    }
  }, [snap.jobs, processNext]);
}
