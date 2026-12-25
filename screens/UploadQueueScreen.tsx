import ThemePanel from '../components/ui/ThemePanel';
import React, { memo, useCallback } from "react";
import { useTranslation } from "react-i18next";
import {
  View,
  Text,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  Alert,
} from "react-native";
import { useFlatStyles } from "../components/page/openPage";
import SmartImage from "../components/common/SmartImage";
import { useSnapshot } from "valtio";
import Reanimated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import Icon from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import {
  uploadState,
  uploadActions,
  isUntitledPostUpload,
  type UploadJob,
  type UploadJobStatus,
  MAX_RETRIES,
} from "../store/upload.store";
import { cancelJob } from "../services/upload.processor";

const STATUS_CONFIG: Record<
  UploadJobStatus,
  { labelKey: string; color: string; icon: string }
> = {
  queued: { labelKey: "upload.queueWaiting", color: "#9ca3af", icon: "Clock" },
  uploading: { labelKey: "upload.queueUploading", color: "#fff", icon: "Upload" },
  processing: { labelKey: "upload.queueProcessing", color: "#fff", icon: "Loader" },
  minting: { labelKey: "upload.queueMinting", color: "#fff", icon: "Coins" },
  done: { labelKey: "upload.queuePosted", color: "#fff", icon: "CircleCheck" },
  failed: { labelKey: "upload.queueFailed", color: "#F4F4F5", icon: "CircleAlert" },
};

const JobItem = memo<{ job: UploadJob }>(({ job }) => {
  const { t } = useTranslation();
  const title = isUntitledPostUpload(job)
    ? t('copy.7e50e2667b86', { defaultValue: 'New post' })
    : job.title || t('creator.untitled');
  const config = STATUS_CONFIG[job.status];
  const progressPercent = Math.min(Math.round((job.progress ?? 0) * 100), 100);
  const isActive = job.status === "uploading" || job.status === "processing" || job.status === "minting";
  const isMinting = job.status === "minting";
  const canRetry = job.status === "failed" && job.retryCount < MAX_RETRIES;
  const retriesExhausted = job.status === "failed" && job.retryCount >= MAX_RETRIES;

  const handleRetry = useCallback(() => {
    if (!uploadActions.retry(job.id)) {
      // retry returned false — limit reached
    }
  }, [job.id]);

  // One tap on the bin used to drop the job outright — for a queued job that
  // silently cancels a post that has not gone out yet — so it asks first.
  const handleRemove = useCallback(() => {
    Alert.alert(
      t("upload.removeUploadTitle"),
      job.status === "queued" ? t("upload.removeQueuedBody") : undefined,
      [
        { text: t("common.cancel"), style: "cancel" },
        { text: t("common.delete"), style: "destructive", onPress: () => uploadActions.remove(job.id) },
      ],
    );
  }, [job.id, job.status, t]);

  const { openRow, tile } = useFlatStyles();

  const handleCancel = useCallback(() => {
    cancelJob(job.id);
  }, [job.id]);

  return (
    <ThemePanel className="bg-theme-neutrals-800 rounded-xl overflow-hidden border border-theme-neutrals-700 mb-3" style={openRow}>
      <View className="flex-row items-center px-4 py-3.5" style={openRow && { paddingHorizontal: 0 }}>
        {job.thumbnailUri ? (
          <SmartImage
            source={{ uri: job.thumbnailUri }}
            recyclingKey={job.thumbnailUri}
            style={{ width: 44, height: 44, borderRadius: 12, marginRight: 12 }}
            contentFit="cover"
          />
        ) : (
          <View className="w-11 h-11 rounded-xl bg-theme-neutrals-700/50 items-center justify-center mr-3" style={tile}>
            <Icon name="Film" size={20} color="#6b7280" />
          </View>
        )}

        <View className="flex-1 mr-3">
          <Text className="text-white text-sm font-medium" numberOfLines={1}>
            {title}
          </Text>
          <View className="flex-row items-center mt-0.5">
            <Icon name={config.icon as any} size={12} color={config.color} />
            <Text style={{ color: config.color }} className="text-xs ml-1">
              {job.video?.stage === "failed"
                ? t("upload.pillVideoFailed")
                : job.status === "done" && job.video?.stage === "processing"
                  ? `${t("upload.pillPreparingVideo")} · ${job.video.progress}%`
                  : (job.status === "uploading" || job.status === "processing" || job.status === "minting")
                    ? `${progressPercent}%`
                    : t(config.labelKey)}
            </Text>
          </View>
          {job.error && (
            <Text className="text-white/80 text-[11px] mt-0.5" numberOfLines={2}>
              {job.error}
              {retriesExhausted ? ` ${t("upload.noRetriesLeft")}` : ""}
            </Text>
          )}
        </View>

        <View className="flex-row items-center">
          {canRetry && (
            <TouchableOpacity
              onPress={handleRetry}
              activeOpacity={0.7}
              className="w-8 h-8 rounded-lg bg-white/10 items-center justify-center mr-1.5"
              style={tile}
              // 32pt squares sitting 6pt apart: vertical slop brings them to
              // 48pt tall, the sideways slop stops short of the neighbour.
              hitSlop={{ top: 8, bottom: 8, left: 3, right: 3 }}
              accessibilityRole="button"
              accessibilityLabel={t("common.retry")}
            >
              <Icon name="RotateCcw" size={15} color="#fff" />
            </TouchableOpacity>
          )}
          {isActive && !isMinting && (
            <TouchableOpacity
              onPress={handleCancel}
              activeOpacity={0.7}
              className="w-8 h-8 rounded-lg bg-theme-neutrals-700/50 items-center justify-center mr-1.5"
              style={tile}
              hitSlop={{ top: 8, bottom: 8, left: 3, right: 3 }}
              accessibilityRole="button"
              accessibilityLabel={t("common.cancel")}
            >
              <Icon name="X" size={15} color="#9ca3af" />
            </TouchableOpacity>
          )}
          {isMinting && (
            <View className="w-8 h-8 rounded-lg bg-theme-neutrals-700/30 items-center justify-center mr-1.5 opacity-40" style={tile}>
              <Icon name="Lock" size={13} color="#9ca3af" />
            </View>
          )}
          {(job.status === "failed" || job.status === "done" || job.status === "queued") && (
            <TouchableOpacity
              onPress={handleRemove}
              activeOpacity={0.7}
              className="w-8 h-8 rounded-lg bg-theme-neutrals-700/50 items-center justify-center"
              style={tile}
              hitSlop={{ top: 8, bottom: 8, left: 3, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={t("common.delete")}
            >
              <Icon name="Trash2" size={14} color="#6b7280" />
            </TouchableOpacity>
          )}
        </View>
      </View>

      {(job.status === "uploading" || job.status === "processing" || job.status === "minting") && (
        <View className="h-0.5 bg-theme-neutrals-700">
          <View
            className="h-0.5 bg-white rounded-full"
            style={{ width: `${Math.max(progressPercent, 1)}%` }}
          />
        </View>
      )}
    </ThemePanel>
  );
});

const EmptyState = memo(() => {
  const { t } = useTranslation();
  const { tile } = useFlatStyles();
  return (
  <View className="flex-1 items-center justify-center py-20">
    <View className="w-14 h-14 rounded-xl bg-theme-neutrals-800 items-center justify-center mb-4" style={tile}>
      <Icon name="Upload" size={24} color="#4b5563" />
    </View>
    <Text className="text-theme-neutrals-500 text-sm font-medium">
      {t("upload.noUploads")}
    </Text>
    <Text className="text-theme-neutrals-400 text-xs mt-1">
      {t("upload.uploadsAppearHere")}
    </Text>
  </View>
  );
});

const UploadQueueScreen: React.FC<any> = () => {
  const { t } = useTranslation();
  const snap = useSnapshot(uploadState);
  const jobs = [...snap.jobs].reverse() as UploadJob[];

  const renderItem = useCallback(
    ({ item }: { item: UploadJob }) => <JobItem job={item} />,
    [],
  );

  const keyExtractor = useCallback((item: UploadJob) => item.id, []);

  const hasCompleted = snap.jobs.some((j) => j.status === "done");

  const handleClearCompleted = useCallback(() => {
    uploadActions.clearCompleted(true);
  }, []);

  return (
    <View className="flex-1 bg-theme-neutrals-900">
      <ScreenHeader
        title={t("screens.uploads")}
        canGoBack
        rightContent={
          hasCompleted ? (
            <TouchableOpacity onPress={handleClearCompleted} activeOpacity={0.7}>
              <Text className="text-blue-400 text-sm font-medium">{t("library.clear")}</Text>
            </TouchableOpacity>
          ) : undefined
        }
      />
      <FlatList
        data={jobs}
        renderItem={renderItem}
        keyExtractor={keyExtractor}
        contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 40 }}
        ListEmptyComponent={EmptyState}
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
};

export default UploadQueueScreen;
