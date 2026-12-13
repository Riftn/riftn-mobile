import { articleTextLength } from '../libs/article';
import { canConfigurePpvPreview, parsePpvPreviewSeconds } from "../libs/ppv-preview";
import { useTranslation as _useCopy } from 'react-i18next';
import { useCallback, useMemo } from "react";
import * as ImagePicker from "expo-image-picker";
import { useUser, useProvider } from "../context/AuthContext";
import { useWeb3Provider } from "../hooks/use-web3";
import { useCreatorPlans } from "./useCreatorPlans";
import { getFileName, guessMime } from "../libs/assets.util";
import type { ShopLink } from "../services/nft.service";
import { mergeHashtagCategories } from "../libs/strings.util";
import { filteredStreamInfo, isValidDataForMinting, getTotalBountyAmount } from "../libs/validators.util";
import { useAppTokens, useAppTokensEnabled } from "./useAppTokens";
import { toastError } from "../libs/toast";
import { buildStreamInfo as buildStreamInfoShared, validateMonetization } from "../libs/monetization";
import {
  defaultChainId as DEFAULT_CHAIN_ID,
  streamInfoKeys,
} from "../config/constants";
import { supportedNetworks } from "../config/web3.constants";
import { isChainAASupported, hasAASetupFailed } from "../libs/wallet-core/smart-account";
import { isSolanaChain } from "../config/solana.constants";
import type { MonetizationState } from "../components/Upload/MonetizationPanel";
import type { AttachedSound } from "./usePostSound";
import {
  uploadActions,
  type UploadJob,
  type SerializedUploadPayload,
  type SerializedMedia,
  type SerializedPollData,
  type BountyConfig,
  MAX_QUEUE_SIZE,
} from "../store/upload.store";
import { claimDraftVideo } from "../services/draftVideo";


export type UploadStage =
  | "idle"
  | "uploading"
  | "processing"
  | "awaiting-wallet"
  | "minting"
  | "finalizing"
  | "done";

export type ValidationResult = {
  valid: boolean;
  error?: string;
};

export interface PickedAudio {
  uri: string;
  name: string;
  mimeType: string;
  durationMs?: number;
}

export type UploadPayload = {
  allowLyricSongs?: boolean;
  draftReceipt?: Record<string, string>;
  sourceDraftId?: string;
  bodyText: string;
  description: string;
  articleBody?: string;
  articleImageUri?: string | null;
  socialImageUri?: string | null;
  categories: string[];
  pickedImages: ImagePicker.ImagePickerAsset[];
  pickedVideo: ImagePicker.ImagePickerAsset | null;
  /** Trim on the picked video, seconds. */
  videoTrim?: { start: number; end: number } | null;
  /** Mirror, turn, colour and vignette the server bakes into the video. */
  videoEdits?: { mirror?: boolean; rotate?: number; matrix?: number[]; vignette?: number; crop?: { x: number; y: number; w: number; h: number }; keep?: Array<[number, number]> } | null;
  /** A see-through PNG of the creator's words, laid over the whole video. */
  videoOverlayUri?: string | null;
  /** Seconds until the post deletes itself. */
  destruct?: number | null;
  pickedAudio: PickedAudio | null;
  thumbnailUri: string | null;
  coverUri: string | null;
  monetization: MonetizationState;
  attachedSound?: AttachedSound;
  pollData?: SerializedPollData;
  scheduledAt?: Date;
  /** 'skip' posts now even when Space my posts is on (a drip's first photo). */
  spacing?: 'skip';
  /** Post mint chain override (e.g. Solana 101). Defaults to active EVM chain. */
  postChainId?: number;
  /** Solana minter address (base58) — required when postChainId is a Solana chain. */
  solanaAddress?: string;
  /**
   * Put this post on-chain. Off by default on the built-in wallet, so a first
   * post needs no wallet and no gas; on for an external one.
   */
  shouldMint?: boolean;
  /**
   * 'mature' marks the post adult or graphic. It then reaches the creator's
   * followers, their profile and anyone with the link, but stays off the
   * public home, shorts, search and suggestion feeds — unless a viewer has
   * turned mature content on in their own settings. Omitted means safe.
   */
  contentRating?: 'mature';
  /** Published for children — the Kids Mode allowlist. Only ever true. */
  forKids?: boolean;
  /**
   * The Shop board — affiliate and shop links shown behind the Shop button.
   * The server re-checks the count against the creator's badge tier, so this
   * is a request rather than a guarantee.
   */
  shopLinks?: ShopLink[];
  /**
   * The creator's own store listings for the board, by id. Attached in Supabase
   * after the mint returns a tokenId — there is nothing to attach to before.
   */
  shopListingIds?: string[];
  playlistId?: string;
  /** Alt text in upload order: the video, or each photo by position. */
  mediaDescriptions?: string[];
  layout?: "comic";
  mediaCaptions?: string[];
  comicBorder?: string;
  /** Content warning: the post opens collapsed behind this one line. */
  spoilerText?: string;
  /** The poster closed the price card for the $TICKER / address in the text. */
  hideAssetCards?: boolean;
  hiddenLinkPreviews?: string[];
  /** Who may quote it. Absent means anyone. */
  quotePolicy?: "followers" | "nobody";
  /** Who may reply. Absent means anyone. */
  replyPolicy?: "followers" | "following" | "mentioned";
  /** How others may reuse it (libs/post-license). Absent means all rights reserved. */
  license?: string;
  /**
   * Who may see it. Absent means everyone; fixed once posted. "self" (Only me)
   * is only sent when making a post: the server keeps it as a direct post
   * that names nobody, so it reads back as "direct".
   */
  visibility?: "followers" | "direct" | "self";
  /** Connected external accounts to cross-post to once the post is up. */
  crossPostAccountIds?: string[];
};



/**
 * Derive the network label for the active chain.
 */
const getActiveNetworkLabel = (chainId: number | null | undefined): string => {
  const cid = chainId || DEFAULT_CHAIN_ID;
  const net = supportedNetworks.find((n: any) => n.chainId === cid);
  return (net?.label || (net as any)?.name || "").toString();
};


export function useUploadPost() {
  const { t: _copy } = _useCopy();
  const user = useUser() as any;
  const { authMethod } = useProvider();
  // Gating a post on subscribers means gating it on the creator’s own plans.
  const { planIds: myPlanIds, isSuccess: plansReady } = useCreatorPlans(user?.walletAddress || user?.address);
  const tokenBalances = user?.tokenBalances;
  const { chainId } = useWeb3Provider();

  // Derive ETH balance (used for gas checks on imported accounts)
  const ethBalance = useMemo(() => {
    const b: unknown = (user?.tokenBalances?.ETH ?? tokenBalances?.ETH) as any;
    const n = typeof b === "string" ? Number(b) : typeof b === "number" ? b : 0;
    return Number.isFinite(n) ? n : 0;
  }, [user?.tokenBalances?.ETH, tokenBalances?.ETH]);

  // With app tokens on, a bounty is held from the in-app RIFT balance.
  const appTokensOn = useAppTokensEnabled();
  const appTokenBalance = useAppTokens(appTokensOn).data?.balance;

  const activeChainId = useMemo(() => chainId || DEFAULT_CHAIN_ID, [chainId]);
  const activeNetworkLabel = useMemo(() => getActiveNetworkLabel(chainId), [chainId]);

  const validate = useCallback((p: UploadPayload): ValidationResult => {
    const mode = p.pickedVideo ? "video" : p.pickedAudio ? "audio" : p.pickedImages.length > 0 ? "images" : "text";

    // Video mode: title + video + thumbnail required
    if (mode === "video") {
      const title = p.bodyText.trim();
      if (title.length < 1) return { valid: false, error: _copy("copy.5bc79652d91e", { defaultValue: "Title is required for video posts." }) };
      if (!p.pickedVideo) return { valid: false, error: _copy("copy.afc6fa8a4045", { defaultValue: "A video is required." }) };
      if (!p.coverUri && !p.thumbnailUri) return { valid: false, error: _copy("copy.0cd035d6feef", { defaultValue: "A thumbnail is required for video posts." }) };
    }

    // Audio mode: audio file required
    if (mode === "audio") {
      if (!p.pickedAudio) return { valid: false, error: _copy("copy.6b7d81cbc04f", { defaultValue: "An audio file is required." }) };
      if (p.pickedAudio.durationMs && p.pickedAudio.durationMs > 60_000) {
        return { valid: false, error: _copy("copy.09a15e9d6911", { defaultValue: "Audio posts must be 60 seconds or less." }) };
      }
    }

    // Image mode: at least one image required
    if (mode === "images") {
      if (p.pickedImages.length < 1) return { valid: false, error: _copy("copy.f9a80f03d57d", { defaultValue: "At least one image is required." }) };
    }

    // Text mode: description or a valid poll is required
    if (mode === "text") {
      const hasPoll = !!(
        p.pollData?.question?.trim() &&
        (p.pollData.options.filter(o => o.trim()).length ?? 0) >= 2
      );
      if (p.articleBody === undefined && p.description.trim().length < 1 && !hasPoll) {
        return { valid: false, error: _copy("copy.b2943a0fd48e", { defaultValue: "Write something or add a poll to post." }) };
      }
      if (p.articleBody !== undefined && (!p.bodyText.trim() || !articleTextLength(p.articleBody))) {
        return { valid: false, error: _copy("articles.titleAndBody", { defaultValue: "Articles need a title and body text." }) };
      }
    }

    // Monetization applies to every post type, as it does on web — a text or
    // image post can be gated or sold just like a video, and so can a stream.
    const monetizationError = validateMonetization(p.monetization, p.postChainId);
    if (monetizationError) return { valid: false, error: monetizationError };

    return { valid: true };
  }, [_copy]);

  // The chain an EVM payment settles on: the network the composer is pointed
  // at, which only this hook can resolve.
  const evmChainId = useMemo(() => {
    const net = supportedNetworks.find((n: any) => (n.label || n.name) === activeNetworkLabel);
    return net?.chainId ?? activeChainId;
  }, [activeNetworkLabel, activeChainId]);

  const buildStreamInfo = useCallback(
    (m: MonetizationState, postChainId?: number): Record<string, any> =>
      buildStreamInfoShared(m, postChainId, evmChainId),
    [evmChainId],
  );

  const preUploadCheck = useCallback(
    (p: UploadPayload): ValidationResult => {
      const postingOnSolana = isSolanaChain(p.postChainId);
      const appBounty = p.monetization.bountyEnabled && appTokensOn && !postingOnSolana;

      // Solana posts sign a partial tx with the embedded ed25519 wallet — no EVM gas.
      if ((p.shouldMint !== false || (p.monetization.bountyEnabled && !appBounty)) && !postingOnSolana && authMethod === "local" && ethBalance <= 0) {
        // Local wallets on a chain with Safe/Pimlico support (Base, BNB) are gasless --
        // no ETH needed regardless of balance. Only chains without an AA setup still
        // fall back to a plain EOA transaction, which does need ETH for gas.
        if (!isChainAASupported(activeChainId)) {
          return {
            valid: false,
            error: _copy("copy.5ee0b51d0cb7", { defaultValue: "Gas sponsorship isn't available on this network. Please deposit ETH for gas and try again." }),
          };
        }

        // isChainAASupported is a static table lookup — it says the chain *can* be
        // gasless, not that it is. When the Safe provider actually failed to build,
        // setupAAProvider silently hands back the plain EOA, so the upload used to
        // sail through this check and then die at the mint with an out-of-gas error
        // that named neither Pimlico nor the wallet. Catch it here instead.
        if (hasAASetupFailed(activeChainId)) {
          return {
            valid: false,
            error: _copy("copy.6fe360de349d", {
              defaultValue:
                "Gas sponsorship is unavailable right now, so this post can't be sent for free. Sign out and back in to retry, or deposit ETH for gas.",
            }),
          };
        }
      }

      if (postingOnSolana && p.monetization.bountyEnabled) {
        return { valid: false, error: _copy("copy.4df4dd5fc0be", { defaultValue: "Bounty is not available on Solana posts." }) };
      }

      // A bounty from the in-app balance: the balance must cover reward x people.
      // While the balance is still loading the server has the final say.
      if (appBounty) {
        const needed = getTotalBountyAmount(buildStreamInfo(p.monetization));
        if (!(needed > 0)) {
          return { valid: false, error: _copy("copy.96f1ccf71438", { defaultValue: "You need to input correct bounty amount!" }) };
        }
        if (appTokenBalance != null && Number(appTokenBalance) < Number(needed.toPrecision(15))) {
          return { valid: false, error: _copy("appTokens.errorInsufficient", { defaultValue: "Not enough tokens" }) };
        }
        return { valid: true };
      }

      // For bounty, verify the user has enough tokens
      if (p.monetization.bountyEnabled) {
        const streamInfo = buildStreamInfo(p.monetization);
        const validity = isValidDataForMinting(
          p.bodyText.trim(),
          p.description.trim() || " ", // backend needs min 3 chars but our screen allows empty desc for non-video
          streamInfo,
          user || null,
          tokenBalances || {},
        );
        if (validity.isError) {
          return { valid: false, error: validity.error };
        }
      }

      return { valid: true };
    },
    [authMethod, activeChainId, ethBalance, buildStreamInfo, user, tokenBalances, appTokensOn, appTokenBalance, _copy],
  );


  const buildJob = useCallback(
    (p: UploadPayload): UploadJob | null => {
      const mode = p.pickedVideo ? "video" : p.pickedAudio ? "audio" : p.pickedImages.length > 0 ? "images" : "text";
      // Every video posts as `video`. The server's shorts lane already picks up
      // any video of 90s or less by duration, so a vertical clip lands in Shorts
      // *and* in the video feed — where posting it as `short` reached only the
      // one tab and dropped its monetization on the way.
      const postType = mode === "video" ? "video" : mode === "audio" ? "feed-audio" : mode === "images" ? "feed-images" : "feed-simple";

      const video: SerializedMedia | null = p.pickedVideo
        ? {
            uri: p.pickedVideo.uri,
            name: getFileName(p.pickedVideo.uri, "video.mp4"),
            mimeType: guessMime(p.pickedVideo.uri, "video/mp4"),
            durationMs: p.pickedVideo.duration ?? undefined,
            width: p.pickedVideo.width ?? undefined,
            height: p.pickedVideo.height ?? undefined,
          }
        : null;

      const audio: SerializedMedia | null = p.pickedAudio
        ? { uri: p.pickedAudio.uri, name: p.pickedAudio.name || "audio.m4a", mimeType: p.pickedAudio.mimeType || "audio/x-m4a", durationMs: p.pickedAudio.durationMs }
        : null;

      const images: SerializedMedia[] = p.pickedImages.map((img) => ({
        uri: img.uri,
        name: getFileName(img.uri, "image.jpg"),
        mimeType: guessMime(img.uri, "image/jpeg"),
      }));
      const streamInfo = buildStreamInfo(p.monetization, p.postChainId);
      const previewSeconds = parsePpvPreviewSeconds(p.monetization.ppvData.previewSeconds);
      if (p.monetization.ppvEnabled && previewSeconds && canConfigurePpvPreview(
        postType === "video", !!(p.visibility || p.contentRating || p.spoilerText?.trim() || p.destruct), p.monetization,
      )) {
        streamInfo.payPerViewPreviewSeconds = previewSeconds;
      }

      // Subscribers-only is NOT part of streamInfo. It rides in the `plans`
      // field — the creator’s own plan ids — and the feed pipeline opens the
      // post for whoever holds an active subscription to one of them. The old
      // switch wrote an amount-less DHB lock here instead, gating nothing.
      // `myPlanIds` is published plans only. An unpublished plan cannot be
      // bought, so gating on one ships a post nobody can ever open — which is
      // exactly what happened when this counted drafts. Empty stays undefined
      // rather than [] so a gate is never stored with nothing behind it.
      if (p.monetization.subscribersEnabled && (!plansReady || !myPlanIds.length || isSolanaChain(p.postChainId))) {
        toastError(_copy("monetization.publishPlanFirst"));
        return null;
      }
      const subscriberPlanIds = p.monetization.subscribersEnabled ? myPlanIds : undefined;
      const thumb = p.coverUri || p.thumbnailUri || null;

      const mergedCategories = mergeHashtagCategories(p.bodyText, p.description, p.categories);

      const serialized: SerializedUploadPayload = {
        bodyText: p.bodyText,
        description: p.description,
        articleBody: p.articleBody,
        articleImageUri: p.articleImageUri || undefined,
        socialImageUri: p.socialImageUri || undefined,
        categories: mergedCategories,
        postType,
        images,
        video,
        videoTrim: video && p.videoTrim ? p.videoTrim : undefined,
        videoEdits: video && p.videoEdits ? p.videoEdits : undefined,
        videoOverlayUri: video && p.videoOverlayUri ? p.videoOverlayUri : undefined,
        destruct: video && p.destruct ? p.destruct : undefined,
        audio,
        thumbnailUri: thumb,
        streamInfoJson: JSON.stringify({
          ...filteredStreamInfo(streamInfo),
          ...(p.allowLyricSongs && postType === "feed-simple" && !p.quotePolicy && !p.visibility
            && !p.articleBody && !subscriberPlanIds && !p.monetization.ppvEnabled && !p.monetization.tokenGatedEnabled
            && p.description.trim() ? { allowLyricSongs: true } : {}),
        }),
        planIds: subscriberPlanIds,
        pollData: p.pollData,
        scheduledAt: p.scheduledAt?.toISOString(),
        spacing: p.spacing,
        contentRating: p.contentRating,
        forKids: p.forKids,
        shopLinks: p.shopLinks,
        shopListingIds: p.shopListingIds,
        playlistId: audio && !p.visibility ? p.playlistId : undefined,
        crossPostAccountIds: p.crossPostAccountIds,
        mediaDescriptions: p.mediaDescriptions,
        layout: p.layout,
        mediaCaptions: p.mediaCaptions,
        comicBorder: p.comicBorder,
        spoilerText: p.spoilerText,
        hideAssetCards: p.hideAssetCards,
        hiddenLinkPreviews: p.hiddenLinkPreviews,
        quotePolicy: p.quotePolicy,
        replyPolicy: p.replyPolicy,
        license: p.license,
        visibility: p.visibility,
      };

      const isBounty = p.monetization.bountyEnabled;
      // With app tokens on, the bounty is held from the in-app balance once
      // the post exists, so the post doesn't have to go on chain to carry one.
      const appBounty = isBounty && appTokensOn && !isSolanaChain(p.postChainId);
      let bountyConfig: BountyConfig | undefined;
      if (isBounty) {
        bountyConfig = {
          tokenSymbol: streamInfo[streamInfoKeys.addBountyTokenSymbol] || "DHB",
          rewardPerPerson: p.monetization.bountyData.rewardPerPerson,
          viewers: p.monetization.bountyData.viewers,
          commenters: p.monetization.bountyData.commenters,
          ...(appBounty ? { paidWith: "app" as const } : {}),
        };
      }

      const addr = (user?.walletAddress || user?.address || "").toLowerCase();

      // Solana post (#41): mints on Solana via the user's base58 wallet as `minter`.
      // The EVM `address` (auth/owner identity) is kept in walletAddress.
      const postingOnSolana = (p.shouldMint !== false || (isBounty && !appBounty)) && isSolanaChain(p.postChainId);
      const isSolanaPost = postingOnSolana && !!p.solanaAddress;

      if (postingOnSolana && !p.solanaAddress) {
        toastError(_copy("copy.ceae840b1f84", { defaultValue: "Solana wallet unavailable — this device does not hold your wallet key. Sign in again to restore it." }));
        return null;
      }

      const job: UploadJob = {
        draftReceipt: p.draftReceipt,
        sourceDraftId: p.sourceDraftId,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        status: "queued",
        progress: 0,
        retryCount: 0,
        createdAt: Date.now(),
        title: p.bodyText.trim() || p.description.trim(),
        thumbnailUri: thumb ?? undefined,
        payload: serialized,
        chainId: isSolanaPost ? (p.postChainId as number) : activeChainId,
        walletAddress: addr,
        isBounty: isSolanaPost ? false : isBounty,
        bountyConfig: isSolanaPost ? undefined : bountyConfig,
        isQuote: false,
        isSolana: isSolanaPost,
        solanaAddress: isSolanaPost ? (p.solanaAddress as string) : undefined,
        // Bounty locks tokens through the mint transaction, so a bounty post
        // has to go on-chain whatever the toggle says.
        mintOptOut: p.shouldMint === false && !(isBounty && !appBounty),
      };

      return job;
    },
    [buildStreamInfo, user?.walletAddress, user?.address, activeChainId, myPlanIds, plansReady, appTokensOn, _copy],
  );

  const enqueueJobs = useCallback((payloads: readonly UploadPayload[]): boolean => {
    const jobs: UploadJob[] = [];
    for (const payload of payloads) {
      const job = buildJob(payload);
      if (!job) return false;
      jobs.push(job);
    }
    if (!jobs.length) return false;
    const queued = jobs.length === 1 ? uploadActions.enqueue(jobs[0]) : uploadActions.enqueueBatch(jobs);
    if (!queued) {
      toastError(_copy("copy.bba244c3bd5d", { defaultValue: "Queue full (max {{value1}}). Wait for current uploads to finish.", value1: MAX_QUEUE_SIZE }));
      return false;
    }
    // Reuse uploads started when the composer attached a video.
    for (const job of jobs) {
      const video = job.payload.video;
      const draft = video ? claimDraftVideo(video.uri, job.id) : null;
      if (draft) uploadActions.setDraftVideo(job.id, draft);
    }
    return true;
  }, [buildJob, _copy]);

  const enqueueJob = useCallback((payload: UploadPayload) => enqueueJobs([payload]), [enqueueJobs]);

  const enqueueQuoteJob = useCallback(
    (p: {
      draftReceipt?: Record<string, string>;
      sourceDraftId?: string;
      bodyText: string;
      description: string;
      categories: string[];
      pickedVideo: ImagePicker.ImagePickerAsset | null;
      pickedImages: ImagePicker.ImagePickerAsset[];
      pickedAudio: PickedAudio | null;
      coverUri: string | null;
      thumbnailUri: string | null;
      quotedTokenId: number;
      lyricSong?: boolean;
      mediaDescriptions?: string[];
      spoilerText?: string;
      hideAssetCards?: boolean;
      hiddenLinkPreviews?: string[];
      quotePolicy?: "followers" | "nobody";
      replyPolicy?: "followers" | "following" | "mentioned";
    }): boolean => {
      const mode = p.pickedVideo ? "video" : p.pickedAudio ? "audio" : p.pickedImages.length > 0 ? "images" : "text";
      const postType = mode === "video" ? "video" : mode === "audio" ? "feed-audio" : mode === "images" ? "feed-images" : "feed-simple";

      const video: SerializedMedia | null = p.pickedVideo
        ? { uri: p.pickedVideo.uri, name: getFileName(p.pickedVideo.uri, "video.mp4"), mimeType: guessMime(p.pickedVideo.uri, "video/mp4") }
        : null;

      const audio: SerializedMedia | null = p.pickedAudio
        ? { uri: p.pickedAudio.uri, name: p.pickedAudio.name || "audio.m4a", mimeType: p.pickedAudio.mimeType || "audio/x-m4a" }
        : null;

      const images: SerializedMedia[] = p.pickedImages.map((img) => ({
        uri: img.uri,
        name: getFileName(img.uri, "image.jpg"),
        mimeType: guessMime(img.uri, "image/jpeg"),
      }));

      const thumb = p.coverUri || p.thumbnailUri || null;
      const addr = (user?.walletAddress || user?.address || "").toLowerCase();

      const quoteTitle = p.bodyText;
      const quoteDesc = p.description;
      const quoteCategories = mergeHashtagCategories(quoteTitle, quoteDesc, p.categories);

      const job: UploadJob = {
        draftReceipt: p.draftReceipt,
        sourceDraftId: p.sourceDraftId,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        status: "queued",
        progress: 0,
        retryCount: 0,
        createdAt: Date.now(),
        title: quoteTitle.trim() || quoteDesc.trim() || _copy("copy.6570c039b004", { defaultValue: "Quote post" }),
        thumbnailUri: thumb ?? undefined,
        payload: {
          bodyText: mode === "video" ? quoteTitle : "",
          description: mode === "video" ? quoteDesc : quoteTitle,
          categories: quoteCategories,
          postType,
          images,
          video,
          audio,
          thumbnailUri: thumb,
          streamInfoJson: p.lyricSong && mode === "audio" ? JSON.stringify({ lyricSong: true }) : "{}",
          mediaDescriptions: p.mediaDescriptions,
          spoilerText: p.spoilerText,
          hideAssetCards: p.hideAssetCards,
          hiddenLinkPreviews: p.hiddenLinkPreviews,
          quotePolicy: p.quotePolicy,
          replyPolicy: p.replyPolicy,
        },
        chainId: activeChainId,
        walletAddress: addr,
        isBounty: false,
        isQuote: true,
        // Quote mode offers no mint switch. Never request a wallet signature
        // merely to publish the authenticated quote.
        mintOptOut: true,
        quotedTokenId: p.quotedTokenId,
      };

      const queued = uploadActions.enqueue(job);
      if (!queued) {
        toastError(_copy("copy.bba244c3bd5d", { defaultValue: "Queue full (max {{value1}}). Wait for current uploads to finish.", value1: MAX_QUEUE_SIZE }));
        return false;
      }

      return true;
    },
    [user?.walletAddress, user?.address, activeChainId, _copy],
  );

  return {
    validate,
    preUploadCheck,
    enqueueJob,
    enqueueJobs,
    enqueueQuoteJob,
  };
}
