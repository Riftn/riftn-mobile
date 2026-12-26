/**
 * A pay-to-unlock photo or video in a DM.
 *
 * The other person sees the server's blurred preview with the price and an
 * Unlock button (on iPhone: "Unlock on riftn.com", since paid digital content
 * inside an iOS app has to go through Apple). Paying tips the sender; the
 * server checks it and hands back a signed link to the real file. The sender
 * sees their own photo with its price and whether it has been unlocked.
 *
 * The real file only ever comes from GET /dm/locked/:id, never from the
 * message itself.
 */
import { saveWithCare } from "../../libs/file-safety";
import React, { memo, useEffect, useState } from "react";
import { ActivityIndicator, Linking, Platform, Pressable, Text, View } from "react-native";
import { useWebPurchaseLinkAllowed } from "../../config/storefront";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import SmartImage from "../common/SmartImage";
import Icon from "../ui/Icon";
import { toastError, toastSuccess } from "../../libs/toast";
import { useWebSocketApi } from "../../context/WebSocketContext";
import { DMSocketEvent } from "../../services/enums/dm-socket-events.enum";
import { getLockedMedia, unlockLockedMedia } from "../../services/dm/dm.api";
import type { DmLockStatus, DmMessage } from "../../services/dm/dm.types";
import {
  LOCKED_MEDIA_WEB_URL,
  formatLockDhb,
  formatLockUsd,
  lockDhbForUsd,
  lockUsdOf,
  lockedMediaKey,
  lockedMediaUri,
  payForLockedMedia,
} from "../../libs/dmLocked";
import UnlockConfirmSheet, { type UnlockPhase } from "./UnlockConfirmSheet";
import UnlockReveal from "../common/UnlockReveal";
import { nextUnlockRevealKind, type UnlockRevealKind } from "../../libs/unlockReveal";
import { Image as ExpoImage } from "expo-image";
import { formatAttachmentSize } from "../../libs/attachments";
import { refusedByServer, settleChatPayment } from "../../libs/chat-token-pay";

const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Set inline too: rounded-full alongside dark-surface can drop the radius. */
const ROUND = { borderRadius: 999 } as const;
const BUTTON = { borderRadius: 8 } as const;

const fmt = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 2 });

interface LockedMediaProps {
  message: DmMessage;
  isMine: boolean;
  width: number;
  onImagePress?: (url: string) => void;
  onVideoPress?: (url: string) => void;
  onLongPress?: () => void;
  /** Gallery / preview only: skip the socket. */
  offline?: boolean;
}

function LockedMediaInner({ message, isMine, width, onImagePress, onVideoPress, onLongPress, offline }: LockedMediaProps) {
  const iosCanLinkOut = useWebPurchaseLinkAllowed();
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const ws = useWebSocketApi();
  const lock = message.lock!;
  const isTemp = String(message._id).startsWith("temp-");
  const [paying, setPaying] = useState(false);
  const isIos = Platform.OS === "ios";
  // Outside the US the App Store build may not point at web checkout at all.
  // Android: confirm in a sheet, then the photo opens with a reveal.
  const [sheetOpen, setSheetOpen] = useState(false);
  const [phase, setPhase] = useState<UnlockPhase>("idle");
  const [revealKind, setRevealKind] = useState<UnlockRevealKind | null>(null);

  const { data: status } = useQuery<DmLockStatus>({
    queryKey: lockedMediaKey(String(message._id)),
    queryFn: () => getLockedMedia(message._id),
    enabled: !isTemp && lock.ready !== false && !offline,
    staleTime: 30 * 60_000,
    refetchInterval: (q) => (q.state.data?.pendingTxHash ? 4000 : false),
  });

  useEffect(() => {
    if (offline || !ws) return undefined;
    return ws.on(DMSocketEvent.DmMediaUnlocked, (data: { messageId?: string; amount?: number }) => {
      if (data?.messageId !== String(message._id)) return;
      void queryClient.invalidateQueries({ queryKey: lockedMediaKey(String(message._id)) });
      if (isMine) {
        toastSuccess(t("dmPaidLock.unlockedByThem", {
          defaultValue: "Your locked {{kind}} was unlocked: +{{amount}} tokens",
          kind: lock.kind === "video" ? "video" : lock.kind === "file" ? "file" : "photo",
          amount: fmt(Number(data.amount || lock.price)),
        }));
      }
    });
  }, [ws, offline, message._id, isMine, lock.kind, lock.price, queryClient, t]);

  const view = status?.lock ?? lock;
  const realUrl = lockedMediaUri(view.mediaUrl || (isMine ? lock.mediaUrl : undefined));
  const pending = !!status?.pendingTxHash || paying;
  const previewUri = lockedMediaUri(view.previewUrl || message.mediaUrls?.[0]?.url);
  // Priced in dollars; the server's read says what that is in DHB right now.
  const usd = lockUsdOf(view);
  const dhbNow = status?.lock?.price ?? lockDhbForUsd(usd);
  const priceLabel = formatLockUsd(usd);
  const height = Math.round(width * 1.25);
  const senderName = typeof message.sender === "object" && message.sender ? (message.sender.displayName || message.sender.username || "") : "";

  const handleUnlock = () => {
    if (paying) return;
    if (isIos) {
      if (iosCanLinkOut) void Linking.openURL(LOCKED_MEDIA_WEB_URL);
      return;
    }
    if (!status) return;
    setPhase("idle");
    setSheetOpen(true);
  };

  // Pay in the sheet: Paying → Confirming → tick → sheet closes → reveal on the photo.
  const handlePay = async () => {
    if (paying || !status) return;
    setPaying(true);
    setPhase("paying");
    try {
      const ref = `lock:${message._id}`;
      const txHash = await payForLockedMedia(dhbNow, ref);
      setPhase("confirming");
      const res = await unlockLockedMedia(message._id, txHash).catch((e) => {
        // Turned down: that payment can't open it. A lost connection keeps it for the next tap.
        if (refusedByServer(e)) settleChatPayment(ref);
        throw e;
      });
      settleChatPayment(ref);
      // Paid either way: whenever the real file arrives, it opens with a reveal.
      setRevealKind(nextUnlockRevealKind());
      if (res.status === "unlocked") {
        setPhase("done");
        const real = res.lock?.mediaUrl ? lockedMediaUri(res.lock.mediaUrl) : undefined;
        await Promise.all([
          wait(800),
          real && lock.kind === "image" ? Promise.race([ExpoImage.prefetch(real).catch(() => false), wait(2500)]) : null,
        ]);
        setSheetOpen(false);
        await wait(250);
        queryClient.setQueryData(lockedMediaKey(String(message._id)), res);
      } else {
        queryClient.setQueryData(lockedMediaKey(String(message._id)), res);
        setSheetOpen(false);
        toastSuccess(t("dmPaidLock.stillConfirming", "Payment sent. It opens as soon as it confirms."));
      }
    } catch (e: any) {
      setPhase("idle");
      toastError(e?.message || t("dmPaidLock.payFailed", "Could not unlock"));
    } finally {
      setPaying(false);
    }
  };

  // ── A locked document: a file card, never a picture ──
  if (lock.kind === "file") {
    const name = view.fileName || lock.fileName || "";
    const bytes = view.fileSize ?? lock.fileSize ?? 0;
    const sold = (view.unlockCount ?? 0) > 0;
    const open = realUrl ? () => {
      const save = () => { void Linking.openURL(realUrl).catch(() => {}); };
      if (isMine) save();
      else saveWithCare({ name, url: realUrl, reportTarget: realUrl, save });
    } : undefined;
    return (
      <View style={{ width }} className="p-1.5">
        <Pressable
          onPress={open}
          onLongPress={onLongPress}
          delayLongPress={350}
          accessibilityRole="button"
          testID="dm-locked-file"
          className="flex-row items-center rounded-xl px-3 py-2.5 bg-theme-neutrals-800 border border-theme-neutrals-700"
        >
          <View className="w-10 h-10 rounded-lg bg-theme-neutrals-700 items-center justify-center mr-2.5">
            <Icon name={realUrl ? "FileText" : "Lock"} size={18} color="#fff" />
          </View>
          <View className="flex-1">
            <Text className="text-white text-[13px] font-medium" numberOfLines={1}>{name || t("superpowers.locked", "Locked")}</Text>
            <Text className="text-theme-neutrals-400 text-[11px] mt-0.5" numberOfLines={1}>
              {[bytes ? formatAttachmentSize(bytes) : "", priceLabel, isMine && sold ? "✓ " + t("dmPaidLock.unlockedTag", "Unlocked") : ""].filter(Boolean).join(" · ")}
            </Text>
          </View>
          {realUrl ? <Icon name="Download" size={18} color="#fff" /> : null}
        </Pressable>
        {realUrl ? null : isMine ? (
          <View className="flex-row items-center gap-1.5 px-1 pt-1.5">
            <ActivityIndicator color="#fff" size="small" />
            <Text className="text-[11px] text-white/70">{t("dmPaidLock.uploading", "Locking…")}</Text>
          </View>
        ) : !isIos || iosCanLinkOut ? (
          <View className="items-start px-1 pt-2">
            <Pressable
              onPress={handleUnlock}
              disabled={pending || (!isIos && !status)}
              accessibilityRole="button"
              style={BUTTON}
              className="flex-row items-center gap-1.5 rounded-lg px-4 py-2 dark-surface bg-black/60 border border-white/30"
            >
              {pending ? <ActivityIndicator color="#fff" size="small" /> : <Icon name="LockOpen" size={15} color="#fff" />}
              <Text className="text-[14px] font-semibold text-white">
                {pending
                  ? t("dmPaidLock.confirming", "Confirming payment…")
                  : isIos
                    ? t("dmPaidLock.unlockOnWeb", { defaultValue: "Unlock on riftn.com · {{price}}", price: priceLabel })
                    : t("dmPaidLock.unlockFor", { defaultValue: "Unlock for {{price}}", price: priceLabel })}
              </Text>
            </Pressable>
            {!pending ? (
              <Text className="text-[11px] font-medium text-white/60 mt-1">
                {t("dmPaidLock.dhbNow", { defaultValue: "{{dhb}} at today’s price", dhb: formatLockDhb(dhbNow) })}
              </Text>
            ) : null}
          </View>
        ) : null}
        {!isIos && !isMine && !realUrl ? (
          <UnlockConfirmSheet
            visible={sheetOpen}
            onClose={() => setSheetOpen(false)}
            title={name || t("superpowers.locked", "Locked")}
            who={senderName ? t("appTokens.kindReceived", { defaultValue: "From {{name}}", name: senderName }) : ""}
            sub=""
            previewUri={undefined}
            priceLabel={priceLabel}
            dhbLabel={"≈ " + formatLockDhb(dhbNow)}
            phase={phase}
            doneLabel={t("dm.download", "Download")}
            onPay={handlePay}
          />
        ) : null}
      </View>
    );
  }

  // ── Sender, or someone who has paid: the real thing ──
  if (realUrl) {
    const isVideo = lock.kind === "video";
    const sold = (view.unlockCount ?? 0) > 0;
    return (
      <View>
        <Pressable
          onPress={() => (isVideo ? onVideoPress?.(realUrl) : onImagePress?.(realUrl))}
          onLongPress={onLongPress}
          delayLongPress={350}
          style={{ width, height: isVideo ? Math.round(width * 0.75) : height }}
          className="bg-theme-neutrals-700"
        >
          {revealKind && !isMine ? (
            <View style={{ position: "absolute", left: 0, top: 0, width, height: isVideo ? Math.round(width * 0.75) : height, zIndex: 2 }} pointerEvents="none">
              <UnlockReveal
                kind={revealKind}
                width={width}
                height={isVideo ? Math.round(width * 0.75) : height}
                cover={previewUri ? <SmartImage source={{ uri: previewUri }} style={{ width, height }} contentFit="cover" /> : <View style={{ flex: 1, backgroundColor: "#18181b" }} />}
                onDone={() => setRevealKind(null)}
              />
            </View>
          ) : null}
          {isVideo ? (
            <View className="flex-1 items-center justify-center dark-surface bg-black">
              <View style={ROUND} className="w-12 h-12 rounded-full items-center justify-center dark-surface bg-black/50">
                <Icon name="Play" size={22} color="#fff" />
              </View>
            </View>
          ) : (
            <SmartImage source={{ uri: realUrl }} recyclingKey={realUrl} style={{ width, height }} contentFit="cover" />
          )}
          <View style={ROUND} className="absolute top-1.5 left-1.5 flex-row items-center gap-1 rounded-full px-2 py-0.5 dark-surface bg-black/60">
            <Icon name={isMine ? "Lock" : "LockOpen"} size={11} color="#fff" />
            <Text className="text-[11px] font-semibold text-white">{priceLabel}</Text>
            {isMine && sold ? (
              <Text className="text-[11px] text-white">{"  ✓ " + t("dmPaidLock.unlockedTag", "Unlocked")}</Text>
            ) : null}
          </View>
        </Pressable>
        {isMine && !sold ? (
          <Text className="text-[11px] px-2 py-1 text-white/60">{t("dmPaidLock.notYet", "Not unlocked yet")}</Text>
        ) : null}
      </View>
    );
  }

  // ── Sender's own upload still processing ──
  if (isMine) {
    return (
      <View style={{ width, height: 120 }} className="items-center justify-center dark-surface bg-black/40">
        <ActivityIndicator color="#fff" size="small" />
        <Text className="text-[11px] text-white/80 mt-1">{t("dmPaidLock.uploading", "Locking…")}</Text>
      </View>
    );
  }

  // ── Recipient, not paid yet: blur + price + Unlock ──
  return (
    <Pressable onLongPress={onLongPress} delayLongPress={350} style={{ width, height }} className="dark-surface bg-zinc-900 overflow-hidden">
      {previewUri ? (
        <SmartImage source={{ uri: previewUri }} recyclingKey={previewUri} style={{ position: "absolute", width, height }} contentFit="cover" />
      ) : null}
      <View className="absolute inset-0 dark-surface bg-black/35" />
      <View className="absolute inset-0 items-center justify-center px-4">
        <View style={ROUND} className="w-11 h-11 rounded-full items-center justify-center dark-surface bg-white/15">
          <Icon name={lock.kind === "video" ? "Play" : "Lock"} size={20} color="#fff" />
        </View>
        <Text className="text-[12px] font-medium text-white/80 mt-2">
          {lock.kind === "video" ? t("dmPaidLock.lockedVideo", "Locked video") : t("dmPaidLock.lockedPhoto", "Locked photo")}
        </Text>
        {!isIos || iosCanLinkOut ? (<>
        <Pressable
          onPress={handleUnlock}
          disabled={pending || (!isIos && !status)}
          accessibilityRole="button"
          style={BUTTON}
          className="mt-3 flex-row items-center gap-1.5 rounded-lg px-4 py-2 dark-surface bg-black/60 border border-white/30"
        >
          {pending ? <ActivityIndicator color="#fff" size="small" /> : <Icon name="LockOpen" size={15} color="#fff" />}
          <Text className="text-[14px] font-semibold text-white">
            {pending
              ? t("dmPaidLock.confirming", "Confirming payment…")
              : isIos
                ? t("dmPaidLock.unlockOnWeb", { defaultValue: "Unlock on riftn.com · {{price}}", price: priceLabel })
                : t("dmPaidLock.unlockFor", { defaultValue: "Unlock for {{price}}", price: priceLabel })}
          </Text>
        </Pressable>
        {!pending ? (
          <Text className="text-[11px] font-medium text-white/75 mt-1.5">
            {t("dmPaidLock.dhbNow", { defaultValue: "{{dhb}} at today’s price", dhb: formatLockDhb(dhbNow) })}
          </Text>
        ) : null}
        </>) : null}
      </View>
      {!isIos ? (
        <UnlockConfirmSheet
          visible={sheetOpen}
          onClose={() => setSheetOpen(false)}
          title={lock.kind === "video" ? t("ppv.unlockVideo", "Unlock video") : t("dmPaidLock.lockedPhoto", "Locked photo")}
          who={senderName ? t("appTokens.kindReceived", { defaultValue: "From {{name}}", name: senderName }) : ""}
          sub=""
          previewUri={previewUri}
          priceLabel={priceLabel}
          dhbLabel={"≈ " + formatLockDhb(dhbNow)}
          phase={phase}
          doneLabel={lock.kind === "video" ? t("ppv.canWatchVideo") : t("ppv.canViewImage")}
          onPay={handlePay}
        />
      ) : null}
    </Pressable>
  );
}

const LockedMedia = memo(LockedMediaInner);
export default LockedMedia;
