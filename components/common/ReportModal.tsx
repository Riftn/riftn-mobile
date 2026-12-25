import { translateCopy as _translateCopy } from '../../i18n/copy';
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
/**
 * ReportModal - Glass modal for reporting content or users
 *
 * Unified report flow with type-specific reason codes.
 * Supports "content" (video/post) and "user" report types.
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import AccentButtonGradient from "../ui/AccentButtonGradient";
import { reportContent, reportUser, reportComment } from "../../services/nft.service";
import { toastError } from "../../libs";
import { useKeyboard } from "../../hooks/useKeyboard";
import { useTranslation } from "react-i18next";

interface ReportReason {
  id: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}

const CONTENT_REASONS: ReportReason[] = [
  { id: "sexual_content", get label() { return _translateCopy("copy.cedfe045ae82", { defaultValue: "Sexual content" }); }, icon: "eye-off-outline" },
  { id: "violent_content", get label() { return _translateCopy("copy.a256fa7383a6", { defaultValue: "Violent or graphic content" }); }, icon: "warning-outline" },
  { id: "hateful_content", get label() { return _translateCopy("copy.e826deeabf0f", { defaultValue: "Hateful content" }); }, icon: "ban-outline" },
  { id: "harassment_bullying", get label() { return _translateCopy("copy.56dc2b3bb2e5", { defaultValue: "Harassment or bullying" }); }, icon: "hand-left-outline" },
  { id: "harmful_dangerous", get label() { return _translateCopy("copy.d739e32abeff", { defaultValue: "Harmful or dangerous acts" }); }, icon: "flame-outline" },
  { id: "misinformation", get label() { return _translateCopy("copy.34d52e35bd31", { defaultValue: "Misinformation" }); }, icon: "megaphone-outline" },
  { id: "child_abuse", get label() { return _translateCopy("copy.f8378f4395ce", { defaultValue: "Child abuse" }); }, icon: "shield-outline" },
  { id: "spam_misleading", get label() { return _translateCopy("copy.97ab5d0657d3", { defaultValue: "Spam or misleading" }); }, icon: "alert-circle-outline" },
  { id: "scam_fraud", get label() { return _translateCopy("copy.5f0f908b54ed", { defaultValue: "Scam or fraud" }); }, icon: "card-outline" },
  { id: "infringes_rights", get label() { return _translateCopy("copy.052ec74b513d", { defaultValue: "Infringes my rights" }); }, icon: "document-text-outline" },
  { id: "other", get label() { return _translateCopy("copy.f97e9da0e3b8", { defaultValue: "Other" }); }, icon: "ellipsis-horizontal-outline" },
];

const USER_REASONS: ReportReason[] = [
  { id: "impersonation", get label() { return _translateCopy("copy.059551570001", { defaultValue: "Impersonation" }); }, icon: "person-outline" },
  { id: "harassment_bullying", get label() { return _translateCopy("copy.56dc2b3bb2e5", { defaultValue: "Harassment or bullying" }); }, icon: "hand-left-outline" },
  { id: "hateful_behavior", get label() { return _translateCopy("copy.da4e2f35bc9d", { defaultValue: "Hateful behavior" }); }, icon: "ban-outline" },
  { id: "spam", get label() { return _translateCopy("copy.94a9eac404c8", { defaultValue: "Spam" }); }, icon: "alert-circle-outline" },
  { id: "scam_fraud", get label() { return _translateCopy("copy.5f0f908b54ed", { defaultValue: "Scam or fraud" }); }, icon: "card-outline" },
  { id: "underage", get label() { return _translateCopy("copy.eb4b1b7d76ea", { defaultValue: "Underage user" }); }, icon: "shield-outline" },
  { id: "inappropriate_profile", get label() { return _translateCopy("copy.de6f2ae9f71d", { defaultValue: "Inappropriate profile" }); }, icon: "eye-off-outline" },
  { id: "other", get label() { return _translateCopy("copy.f97e9da0e3b8", { defaultValue: "Other" }); }, icon: "ellipsis-horizontal-outline" },
];

const COMMENT_REASONS: ReportReason[] = [
  { id: "spam", get label() { return _translateCopy("copy.94a9eac404c8", { defaultValue: "Spam" }); }, icon: "alert-circle-outline" },
  { id: "harassment", get label() { return _translateCopy("copy.98a7655d026a", { defaultValue: "Harassment" }); }, icon: "hand-left-outline" },
  { id: "hate_speech", get label() { return _translateCopy("copy.5b1a77cb0894", { defaultValue: "Hate speech" }); }, icon: "ban-outline" },
  { id: "sexual_content", get label() { return _translateCopy("copy.cedfe045ae82", { defaultValue: "Sexual content" }); }, icon: "eye-off-outline" },
  { id: "violence", get label() { return _translateCopy("copy.16d186a18037", { defaultValue: "Violence" }); }, icon: "warning-outline" },
  { id: "scam_or_fraud", get label() { return _translateCopy("copy.5f0f908b54ed", { defaultValue: "Scam or fraud" }); }, icon: "card-outline" },
  { id: "misinformation", get label() { return _translateCopy("copy.34d52e35bd31", { defaultValue: "Misinformation" }); }, icon: "megaphone-outline" },
  { id: "other", get label() { return _translateCopy("copy.f97e9da0e3b8", { defaultValue: "Other" }); }, icon: "ellipsis-horizontal-outline" },
];

export type ReportType = "content" | "user" | "comment";

interface ReportModalProps {
  visible: boolean;
  onClose: () => void;
  type: ReportType;
  /** Token ID — required when type === "content" */
  tokenId?: number | string;
  /** User identifier (address/username) — required when type === "user" */
  userId?: string;
  /** Display name for the user being reported */
  userName?: string;
  /** Comment id — required when type === "comment" */
  commentId?: number | string;
  /** What was reported (a chat message, say), sent to moderators with the report. */
  context?: string;
}

const ReportModalComponent: React.FC<ReportModalProps> = ({
  visible,
  onClose,
  type,
  tokenId,
  userId,
  userName,
  commentId,
  context,
}) => {
  const { t } = useTranslation();
  const [selectedReason, setSelectedReason] = useState<string | null>(null);
  const [additionalInfo, setAdditionalInfo] = useSurfaceDraft("components/common/ReportModal.tsx:additionalInfo", "", JSON.stringify([type, tokenId, userId, commentId]));
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const { height: kbHeight, isVisible: kbVisible } = useKeyboard();
  // The details box sits under the reason list, so on a phone the keyboard
  // covers it. While it has focus, scroll it to the top of the sheet once the
  // keyboard is up so what you type stays in view (submit sits right under it).
  const scrollRef = useRef<ScrollView>(null);
  const detailsY = useRef(0);
  const detailsFocused = useRef(false);
  const revealDetails = useCallback(() => {
    if (!detailsFocused.current) return;
    requestAnimationFrame(() => scrollRef.current?.scrollTo({ y: Math.max(0, detailsY.current - 8), animated: true }));
  }, []);
  useEffect(() => {
    if (kbVisible) revealDetails();
  }, [kbVisible, kbHeight, revealDetails]);

  const reasons = useMemo(
    () =>
      type === "content"
        ? CONTENT_REASONS
        : type === "comment"
          ? COMMENT_REASONS
          : USER_REASONS,
    [type]
  );

  const accentColor = "#D4D4D8";

  const headerConfig = useMemo(
    () =>
      type === "content"
        ? {
            title: t("postOptions.reportVideo"),
            subtitle: t("report.whyVideo"),
            icon: "flag-outline" as keyof typeof Ionicons.glyphMap,
            iconColor: accentColor,
            iconBg: "bg-yellow-500/15",
            successMessage: t("toasts.reported_for_moderation"),
          }
        : type === "comment"
        ? {
            title: t("comments.reportCommentTitle"),
            subtitle: t("comments.reportCommentDescription"),
            icon: "flag-outline" as keyof typeof Ionicons.glyphMap,
            iconColor: accentColor,
            iconBg: "bg-yellow-500/15",
            successMessage: t("toasts.reported_for_moderation"),
          }
        : {
            title: t("postOptions.reportUser"),
            subtitle: userName
              ? t("report.whyName", { name: userName })
              : t("report.whyUser"),
            icon: "person-remove-outline" as keyof typeof Ionicons.glyphMap,
            iconColor: accentColor,
            iconBg: "bg-orange-500/15",
            successMessage: t("toasts.reported_for_moderation"),
          },
    [type, userName, t]
  );

  const resetState = useCallback(() => {
    setSelectedReason(null);
    setSubmitted(false);
  }, [setAdditionalInfo]);

  const handleClose = useCallback(() => {
    onClose();
    setTimeout(resetState, 300);
  }, [onClose, resetState]);

  const handleSubmit = useCallback(async () => {
    if (!selectedReason) return;

    setSubmitting(true);
    try {
      if (type === "content") {
        if (tokenId == null) throw new Error("Missing tokenId");
        await reportContent({
          tokenId,
          reason: selectedReason,
          additionalInfo: additionalInfo.trim() || undefined,
        });
      } else if (type === "comment") {
        if (commentId == null || commentId === "") throw new Error("Missing commentId");
        await reportComment({
          commentId,
          reason: selectedReason,
          additionalInfo: additionalInfo.trim() || undefined,
        });
      } else {
        if (!userId) throw new Error("Missing userId");
        const note = [context?.trim(), additionalInfo.trim()].filter(Boolean).join("\n\n");
        await reportUser({
          userId,
          reason: selectedReason,
          additionalInfo: note || undefined,
        });
      }
      setAdditionalInfo.complete(additionalInfo, "");
      setSubmitted(true);
    } catch (e: any) {
      console.error(`[ReportModal] ${type} report error`, e);
      const msg = e?.message || t("report.submitFailed");
      // Handle duplicate report gracefully
      if (msg.toLowerCase().includes("already reported")) {
        toastError(
          type === "comment"
            ? t("comments.reportCommentAlready")
            : t("report.alreadyReported")
        );
      } else {
        toastError(msg);
      }
    } finally {
      setSubmitting(false);
    }
  }, [type, tokenId, userId, commentId, context, selectedReason, additionalInfo, t, setAdditionalInfo]);

  if (submitted) {
    return (
      <GlassModal
        visible={visible}
        onClose={handleClose}
        presentation="center"
        maxHeight="50%"
        blurIntensity={40}
      >
        <View className="p-6 items-center">
          <View className="w-16 h-16 rounded-2xl bg-white/10 items-center justify-center mb-4">
            <Ionicons name="checkmark-circle" size={36} color="#F4F4F5" />
          </View>
          <Text className="text-white text-lg font-bold text-center mb-2">
            {t("toasts.report_submitted")}
          </Text>
          <Text className="text-theme-neutrals-400 text-sm text-center leading-5 mb-5">
            {headerConfig.successMessage}
          </Text>
          <TouchableOpacity
            onPress={handleClose}
            className="bg-white/10 border border-white/15 px-8 py-3 rounded-xl"
            activeOpacity={0.8}
          >
            <Text className="text-white text-sm font-semibold">{t("common.done")}</Text>
          </TouchableOpacity>
        </View>
      </GlassModal>
    );
  }

  return (
    <GlassModal
      visible={visible}
      onClose={() => {
        if (!submitting) handleClose();
      }}
      presentation="bottom" dragFromContent
      maxHeight="85%"
      blurIntensity={50}
      dismissible={!submitting}
    >
      {/* Handle */}
      <View className="items-center pt-3 pb-1">
        <View className="w-10 h-1 rounded-full bg-white/20" />
      </View>

      <SheetScrollView
        ref={scrollRef}
        className="px-5"
        contentContainerStyle={{ paddingBottom: kbVisible ? kbHeight + 16 : 32 }}
        showsVerticalScrollIndicator={false}
        bounces={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        {/* Header */}
        <View className="flex-row items-center justify-between mb-4 pt-2">
          <View className="flex-row items-center flex-1 mr-3">
            <View
              className={`w-9 h-9 rounded-xl ${headerConfig.iconBg} items-center justify-center mr-2`}
            >
              <Ionicons
                name={headerConfig.icon}
                size={18}
                color={headerConfig.iconColor}
              />
            </View>
            <View className="flex-1">
              <Text className="text-white text-lg font-bold">
                {headerConfig.title}
              </Text>
              <Text className="text-theme-neutrals-500 text-xs" numberOfLines={1}>
                {headerConfig.subtitle}
              </Text>
            </View>
          </View>
          <TouchableOpacity
            onPress={handleClose}
            disabled={submitting}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            className="p-2 bg-white/5 rounded-xl"
            activeOpacity={0.8}
          >
            <Ionicons name="close" size={20} color="#A6A9AC" />
          </TouchableOpacity>
        </View>

        {/* Reason options */}
        <View className="mb-4">
          {reasons.map((reason) => {
            const isSelected = selectedReason === reason.id;
            return (
              <TouchableOpacity accessibilityState={{ selected: isSelected }}
                key={reason.id}
                onPress={() => setSelectedReason(reason.id)}
                activeOpacity={0.7}
                className={`flex-row items-center px-4 py-3 rounded-xl mb-1.5 border ${
                  isSelected
                    ? "bg-white/10 border-white/20"
                    : "bg-white/5 border-transparent"
                }`}
              >
                <Ionicons
                  name={reason.icon}
                  size={18}
                  color={isSelected ? accentColor : "#A6A9AC"}
                />
                <Text
                  className={`ml-3 text-sm font-medium flex-1 ${
                    isSelected
                      ? "text-white"
                      : "text-theme-neutrals-200"
                  }`}
                >
                  {t(`report.reasons.${reason.id}`)}
                </Text>
                {isSelected && (
                  <Ionicons
                    name="checkmark-circle"
                    size={18}
                    color={accentColor}
                  />
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Additional details */}
        {selectedReason && (
          <View className="mb-4" onLayout={(e) => { detailsY.current = e.nativeEvent.layout.y; }}>
            <Text className="text-theme-neutrals-400 text-xs font-semibold mb-1.5">
              {t("report.additionalDetails")}
            </Text>
            <TextInput
              value={additionalInfo}
              onChangeText={setAdditionalInfo}
              onFocus={() => { detailsFocused.current = true; if (kbVisible) revealDetails(); }}
              onBlur={() => { detailsFocused.current = false; }}
              maxLength={500}
              placeholder={
                type === "comment"
                  ? t("comments.reportReasonPlaceholder")
                  : t("report.contextPlaceholder")
              }
              placeholderTextColor="#8B8D90"
              multiline
              numberOfLines={3}
              textAlignVertical="top"
              className="bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm min-h-[60px]"
            />
          </View>
        )}

        {/* Submit */}
        <AccentButtonGradient borderRadius={12}>
          <TouchableOpacity
            onPress={handleSubmit}
            disabled={!selectedReason || submitting}
            className="py-3.5 items-center"
            style={{ opacity: selectedReason ? 1 : 0.4 }}
            activeOpacity={0.8}
          >
            {submitting ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <Text className="text-white text-sm font-semibold">
                {t("report.submit")}
              </Text>
            )}
          </TouchableOpacity>
        </AccentButtonGradient>
      </SheetScrollView>
    </GlassModal>
  );
};

const ReportModal = memo(ReportModalComponent);
export default ReportModal;
