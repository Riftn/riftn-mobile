import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import React, { useMemo, useState } from "react";
import { View, Text, StyleSheet, TextInput } from "react-native";
import CustomSwitch from "../ui/CustomSwitch";
import { shareWithRef } from "../../libs/shareRef";
import { TouchableOpacity } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import ScheduleSheet from "../Upload/ScheduleSheet";
import * as ImagePicker from "expo-image-picker";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import Icon from "../ui/Icon";
import { useRiseFocus } from "../../hooks/useRiseFocus";
import { useStages } from "../../context/StageContext";
import {
  contentTypeForExtension,
  fileExtension,
  uploadLocalFileToBucket,
} from "../../libs/storage-upload";
import { ShareLinks } from "../../navigation/linking.config";
import { ScreenNames } from "../../navigation/ScreenNames";
import { navigationRef } from "../../App";
import { runWithPermissions } from "../../libs/permissions.util";
import { createLogger } from "../../libs/logger";
import { appLocale } from "../../libs/date.util";

const log = createLogger("CreateStageModal");

/** 8 MB — a cover is decoration, not an upload feature. */
const MAX_COVER_BYTES = 8 * 1024 * 1024;

type Mode = "now" | "later";

const CreateStageModal: React.FC = () => {
  const {
    isModalOpen,
    initialModalView,
    isLoading,
    createSpace,
    scheduleSpace,
    openModal,
    closeModal,
  } = useStages();

  const [mode, setMode] = useState<Mode>("now");
  const [title, setTitle] = useSurfaceDraft("components/Stages/CreateStageModal.tsx:title", "");
  const [description, setDescription] = useSurfaceDraft("components/Stages/CreateStageModal.tsx:description", "");
  const [error, setError] = useState("");
  // A radio show: the same room, music first, listed in Explore's Radio row.
  const [radioShow, setRadioShow] = useState(false);
  const { t } = useTranslation();

  // Default to an hour out, rounded to the next half hour — far enough ahead to
  // be plausible, close enough that most hosts only adjust the time.
  const [when, setWhen] = useState(() => {
    const d = new Date(Date.now() + 60 * 60 * 1000);
    d.setMinutes(d.getMinutes() > 30 ? 60 : 30, 0, 0);
    return d;
  });
  const [showDatePicker, setShowDatePicker] = useState(false);
  const { field, onRise, autoFocus } = useRiseFocus();

  const [coverUri, setCoverUri] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [scheduledLink, setScheduledLink] = useState<string | null>(null);

  // Formatted once per picked time, not on every keystroke in the form: each
  // call builds a date formatter, which is slow on Hermes.
  const locale = appLocale();
  const { whenLabel, timeLabel } = useMemo(
    () => ({
      whenLabel: when.toLocaleDateString(locale, {
        weekday: "short",
        month: "short",
        day: "numeric",
      }),
      timeLabel: when.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" }),
    }),
    [when, locale],
  );

  if (!isModalOpen || initialModalView !== "create") return null;

  // Back closes the sheet rather than opening a list on top of whatever is
  // underneath: this form is opened from the Stages screen, the drawer, the nav
  // pill and the upload sheet, and closing returns you to whichever it was.
  const handleBack = () => closeModal();

  const reset = () => {
    setTitle.complete(title, "");
    setDescription.complete(description, "");
    setCoverUri(null);
    setScheduledLink(null);
    setMode("now");
    setError("");
    setRadioShow(false);
  };

  const handleCreate = async () => {
    if (!title.trim()) return;
    setError("");
    const space = await createSpace(title.trim(), description.trim() || undefined, undefined, { radio: radioShow });
    if (space) {
      reset();
      openModal("live");
    } else {
      setError(t("stages.startFailed"));
    }
  };

  const pickCover = async () => {
    await runWithPermissions(["photos"], async () => {
      const mediaTypesCompat: any = (ImagePicker as any).MediaType
        ? [(ImagePicker as any).MediaType.image]
        : ImagePicker.MediaTypeOptions.Images;
      const pick = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: mediaTypesCompat,
        allowsEditing: true,
        aspect: [16, 9],
        quality: 0.85,
      });
      if (!pick.canceled && pick.assets?.[0]?.uri) {
        const asset = pick.assets[0];
        if (typeof asset.fileSize === "number" && asset.fileSize > MAX_COVER_BYTES) {
          setError(t("stages.coverTooLarge"));
          return;
        }
        setCoverUri(asset.uri);
        setError("");
      }
    });
  };

  const uploadCover = async (localUri: string): Promise<string | null> => {
    try {
      const ext = fileExtension({ uri: localUri }, "jpg");
      // Timestamped path: storage RLS here is insert-only by design, so a
      // unique name is what keeps one upload from clobbering another.
      const path = `stages/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      return await uploadLocalFileToBucket({
        bucket: "community-media",
        path,
        uri: localUri,
        contentType: contentTypeForExtension(ext, "image/jpeg"),
      });
    } catch (err) {
      log.error("Cover upload failed:", err);
      return null;
    }
  };

  const handleSchedule = async () => {
    if (!title.trim()) return;
    if (when.getTime() <= Date.now()) {
      setError(t("stages.pickFutureTime"));
      return;
    }
    setError("");

    let coverImageUrl: string | null = null;
    if (coverUri) {
      setUploading(true);
      coverImageUrl = await uploadCover(coverUri);
      setUploading(false);
      // A failed graphic must not cost the host the stage — carry on without it
      // and say so, rather than throwing the whole form away.
      if (!coverImageUrl) setError(t("stages.coverUploadFailed"));
    }

    const space = await scheduleSpace({
      title: title.trim(),
      description: description.trim() || undefined,
      scheduledAt: when.toISOString(),
      coverImageUrl,
      radio: radioShow,
    });

    if (space) {
      setScheduledLink(ShareLinks.stage(space));
    } else {
      setError(t("stages.scheduleFailed"));
    }
  };

  // ── Scheduled: hand over the link ────────────────────────────────────────
  //
  // Deliberately no auto-post. Publishing on Riftn is an on-chain mint from the
  // host's wallet, so firing one as a side effect of a form would spend gas they
  // never agreed to. Sharing the link is the cheap path, and pasting it into a
  // post renders the same card.
  if (scheduledLink) {
    return (
      <GlassModal scrollable visible onClose={() => { closeModal(); }} presentation="bottom">
        <View style={styles.container}>
          <View style={styles.successIcon}>
            <Icon name="Check" size={26} color="#FFFFFF" />
          </View>
          <Text style={styles.successTitle}>{t("stages.stageScheduled")}</Text>
          <Text style={styles.successWhen}>{whenLabel} · {timeLabel}</Text>
          <Text style={styles.successHint}>
            {t("stages.scheduledHint")}
          </Text>

          <TouchableOpacity
            style={styles.goLiveBtn}
            onPress={() => {
              // Pre-filled, not published: the composer still runs the mint.
              // Routed through navigationRef because this modal host is a
              // sibling of the navigator, not a screen inside it.
              const announcement = `${t("stages.announcement", { title: title.trim(), date: whenLabel, time: timeLabel })}\n\n${scheduledLink}`;
              reset();
              closeModal();
              if (navigationRef.isReady()) {
                // The { name, params } form rather than two arguments: the ref
                // is created untyped in App.tsx, so its navigate() resolves to
                // a single-parameter overload and a two-argument call fails to
                // typecheck no matter what it is cast to.
                navigationRef.navigate({
                  name: ScreenNames.Upload,
                  params: { initialText: announcement },
                } as never);
              }
            }}
          >
            <Icon name="Send" size={18} color="#09090B" />
            <Text style={styles.goLiveText}>{t("stages.postAboutIt")}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => {
              shareWithRef({
                message: `${t("stages.announcement", { title: title.trim(), date: whenLabel, time: timeLabel })}\n\n${scheduledLink}`,
              }, undefined, "stage").catch(() => {});
            }}
          >
            <Text style={styles.secondaryText}>{t("stages.shareLink")}</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.secondaryBtn}
            onPress={() => { closeModal(); }}
          >
            <Text style={styles.secondaryText}>{t("common.done")}</Text>
          </TouchableOpacity>
        </View>
      </GlassModal>
    );
  }

  const busy = isLoading || uploading;

  return (
    <>
    <GlassModal visible={!showDatePicker} onClose={closeModal} onRise={onRise} presentation="bottom" dragFromContent>
      <SheetScrollView
        style={styles.scroll}
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={handleBack}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel={t("stages.back")}
          >
            <Icon name="ArrowLeft" size={20} color="#FFFFFF" />
          </TouchableOpacity>
          <Text style={styles.title}>
            {mode === "now" ? t("stages.startAStageButton") : t("stages.scheduleAStage")}
          </Text>
          <View style={{ width: 20 }} />
        </View>

        {/* Now / later. Title and description carry across both. */}
        <View style={styles.segment}>
          {(["now", "later"] as Mode[]).map((m) => (
            <TouchableOpacity accessibilityState={{ selected: mode === m }}
              key={m}
              onPress={() => { setMode(m); setError(""); }}
              style={[styles.segmentBtn, mode === m && styles.segmentBtnActive]}
            >
              <Icon
                name={m === "now" ? "Radio" : "Calendar"}
                size={14}
                color={mode === m ? "#FFFFFF" : "#8B8D90"}
              />
              <Text style={[styles.segmentText, mode === m && styles.segmentTextActive]}>
                {m === "now" ? t("stages.goLiveNow") : t("upload.schedule")}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <TextInput
          ref={field}
          style={styles.input}
          placeholder={t("stages.titlePlaceholder")}
          placeholderTextColor="#8B8D90"
          value={title}
          onChangeText={setTitle}
          autoFocus={autoFocus}
          maxLength={100}
        />

        {/* Web has always had a description on this form; mobile did not, so the
            same stage created from a phone lost its subtitle everywhere. */}
        <TextInput
          style={[styles.input, styles.inputMultiline]}
          placeholder={t("upload.descriptionOptional")}
          placeholderTextColor="#8B8D90"
          value={description}
          onChangeText={setDescription}
          multiline
          numberOfLines={2}
          maxLength={280}
        />

        <View style={styles.radioRow} testID="radio-show-toggle">
          <View style={{ flex: 1 }}>
            <Text style={styles.radioTitle}>{t("stages.radioShow.toggle")}</Text>
            <Text style={styles.radioHint}>{t("stages.radioShow.hint")}</Text>
          </View>
          <CustomSwitch value={radioShow} onValueChange={setRadioShow} accessibilityLabel={t("stages.radioShow.toggle")} />
        </View>

        {mode === "later" && (
          <>
            <View style={styles.row}>
              <TouchableOpacity style={styles.pickerBtn} onPress={() => setShowDatePicker(true)}>
                <Icon name="Calendar" size={16} color="#FFFFFF" />
                <Text style={styles.pickerText}>{whenLabel} · {timeLabel}</Text>
              </TouchableOpacity>
            </View>

            {/* Cover graphic */}
            {coverUri ? (
              <View style={styles.coverWrap}>
                <Image source={{ uri: coverUri }} style={styles.coverImg} contentFit="cover" />
                {/* The same scrim the card and the live room use, so what the
                    host sees here is what the graphic will look like in use. */}
                <View style={styles.coverScrim} />
                <Text style={styles.coverTitle} numberOfLines={1}>
                  {title.trim() || t("stages.yourStageTitle")}
                </Text>
                <TouchableOpacity
                  style={styles.coverRemove}
                  onPress={() => setCoverUri(null)}
                  accessibilityRole="button"
                  accessibilityLabel={t("stages.removeCover")}
                >
                  <Icon name="X" size={16} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity style={styles.coverAdd} onPress={pickCover}>
                <Icon name="ImagePlus" size={20} color="#8B8D90" />
                <Text style={styles.coverAddText}>{t("stages.addGraphic")}</Text>
              </TouchableOpacity>
            )}
          </>
        )}

        {!!error && <Text style={styles.errorText}>{error}</Text>}

        <TouchableOpacity
          onPress={mode === "now" ? handleCreate : handleSchedule}
          disabled={!title.trim() || busy}
          style={[styles.goLiveBtn, (!title.trim() || busy) && styles.disabled]}
        >
          <Icon name={mode === "now" ? "Radio" : "Calendar"} size={18} color="#09090B" />
          <Text style={styles.goLiveText}>
            {uploading
              ? t("stages.uploadingCover")
              : busy
                ? mode === "now" ? t("stages.starting") : t("stages.scheduling")
                : mode === "now" ? t("stages.goLive") : t("stages.scheduleStage")}
          </Text>
        </TouchableOpacity>
      </SheetScrollView>
    </GlassModal>
    <ScheduleSheet
      visible={showDatePicker}
      onClose={() => setShowDatePicker(false)}
      scheduledDate={when}
      onSchedule={(d) => { if (d) setWhen(d); }}
      title={t("stages.scheduleStage")}
      kind="stage"
    />
    </>
  );
};

const styles = StyleSheet.create({
  scroll: { maxHeight: 560 },
  container: {
    paddingVertical: 20,
    paddingHorizontal: 16,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
  },
  title: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "600",
  },
  segment: {
    flexDirection: "row",
    gap: 4,
    padding: 4,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.06)",
    marginBottom: 16,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 8,
    borderRadius: 9,
  },
  segmentBtnActive: { backgroundColor: "rgba(255,255,255,0.15)" },
  segmentText: { color: "#8B8D90", fontSize: 13, fontWeight: "500" },
  segmentTextActive: { color: "#FFFFFF" },
  input: {
    backgroundColor: "rgba(255,255,255,0.08)",
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    color: "#FFFFFF",
    fontSize: 16,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    marginBottom: 12,
  },
  inputMultiline: { minHeight: 64, textAlignVertical: "top", fontSize: 14 },
  radioRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginBottom: 12,
  },
  radioTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "500" },
  radioHint: { color: "rgba(255,255,255,0.5)", fontSize: 12, marginTop: 2 },
  row: { flexDirection: "row", gap: 8, marginBottom: 12 },
  pickerBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
  },
  pickerText: { color: "#FFFFFF", fontSize: 14, fontWeight: "500" },
  coverWrap: {
    height: 110,
    borderRadius: 12,
    overflow: "hidden",
    marginBottom: 12,
    justifyContent: "flex-end",
  },
  coverImg: { ...StyleSheet.absoluteFillObject },
  coverScrim: { ...StyleSheet.absoluteFillObject, backgroundColor: "rgba(0,0,0,0.55)" },
  coverTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "600", padding: 12 },
  coverRemove: {
    position: "absolute",
    top: 8,
    right: 8,
    width: 28,
    height: 28,
    borderRadius: 9,
    backgroundColor: "rgba(0,0,0,0.6)",
    alignItems: "center",
    justifyContent: "center",
  },
  coverAdd: {
    height: 80,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "rgba(255,255,255,0.15)",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    marginBottom: 12,
  },
  coverAddText: { color: "#8B8D90", fontSize: 12 },
  goLiveBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    backgroundColor: "#F4F4F5",
    paddingVertical: 14,
    borderRadius: 12,
  },
  goLiveText: {
    color: "#09090B",
    fontSize: 16,
    fontWeight: "600",
  },
  secondaryBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 14,
    marginTop: 8,
  },
  secondaryText: { color: "#8B8D90", fontSize: 15, fontWeight: "500" },
  disabled: {
    opacity: 0.5,
  },
  errorText: {
    color: "#F4F4F5",
    fontSize: 13,
    marginBottom: 12,
    textAlign: "center",
  },
  successIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "center",
    marginBottom: 12,
  },
  successTitle: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "600",
    textAlign: "center",
  },
  successWhen: {
    color: "#D4D4D8",
    fontSize: 14,
    textAlign: "center",
    marginTop: 4,
  },
  successHint: {
    color: "#8B8D90",
    fontSize: 12,
    textAlign: "center",
    marginTop: 8,
    marginBottom: 20,
    paddingHorizontal: 12,
  },
});

export default CreateStageModal;
