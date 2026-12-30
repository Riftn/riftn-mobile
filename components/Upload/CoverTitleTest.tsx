import React, { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Pressable, Text, TextInput, View, type ViewStyle } from "react-native";
import SmartImage from "../common/SmartImage";
import { MediaControlIcon } from "../common/MediaControlGlyph";
import CustomSwitch from "../ui/CustomSwitch";
import Icon from "../ui/Icon";
import SwitchLine from "../ui/SwitchLine";
import { openPhotoForEditor } from "../../libs/assets.util";
import type { CoverTestDraft } from "../../libs/cover-test";
import { coverSuggestionTimes, grabFrames } from "../../libs/video-suggest";
import { FIELD_TEXT } from "../../theme/inputs";

interface Props {
  uri: string;
  /** Seconds. */
  duration?: number;
  trimStart?: number;
  trimEnd?: number;
  /** Width / height of the finished picture. */
  aspect: number;
  /** The post's own cover. */
  cover?: string | null;
  draft: CoverTestDraft | undefined;
  onChange: (next: CoverTestDraft | undefined) => void;
  /** Puts the video's crop, turn and colours on a frame. */
  finish: (frameUri: string) => Promise<string>;
}

const HOURS = [6, 24, 72] as const;
const TITLE_MAX = 140;
const COVER_SIDE = 1920;
const SOFT = "rgba(255,255,255,0.1)";
const fill = { width: "100%", height: "100%" } as const;

/** Six moments of the kept part, for a cover other than the three suggested ones. */
function moments(duration: number, trimStart?: number, trimEnd?: number): number[] {
  const [a, b, c] = coverSuggestionTimes(duration, trimStart, trimEnd);
  return [a / 2 + (trimStart ?? 0) / 2, a, (a + b) / 2, b, (b + c) / 2, c];
}

/**
 * "Test covers and titles" under a video: up to two more covers and one more
 * title. Different people are shown different ones once it is posted, and the
 * better one takes over. Same as web's CoverTitleTest.
 */
export default function CoverTitleTest({ uri, duration, trimStart, trimEnd, aspect, cover, draft, onChange, finish }: Props) {
  const { t } = useTranslation();
  const [picking, setPicking] = useState<number | null>(null);
  const [frames, setFrames] = useState<string[] | null>(null);
  const on = !!draft;
  const latest = useRef({ draft, onChange });
  latest.current = { draft, onChange };

  useEffect(() => {
    if (!on || !duration || duration < 1) return;
    let alive = true;
    setFrames(null);
    void grabFrames(uri, moments(duration, trimStart, trimEnd), duration)
      .then((shots) => Promise.all(shots.map((shot) => (shot ? finish(shot) : null))))
      .then((made) => {
        if (!alive) return;
        setFrames(made.filter((f): f is string => !!f));
        // Two covers to start with, so the test is ready with one tap.
        const now = latest.current;
        if (now.draft && !now.draft.touched) now.onChange({ ...now.draft, touched: true, covers: [made[1] ?? undefined, made[4] ?? undefined] });
      });
    return () => { alive = false; };
  }, [on, uri, duration, trimStart, trimEnd, finish]);

  if (!duration || duration < 1) return null;

  const label = t("postTest.switch");
  const setCover = (slot: number, next?: string) => {
    if (!draft) return;
    onChange({ ...draft, touched: true, covers: [0, 1].map((i) => (i === slot ? next : draft.covers[i])) });
    setPicking(null);
  };
  const uploadCover = async (slot: number) => {
    const picture = await openPhotoForEditor(COVER_SIDE).catch(() => null);
    if (picture) setCover(slot, picture);
  };
  const shape: ViewStyle = { aspectRatio: Math.min(16 / 9, Math.max(9 / 16, aspect)), borderRadius: 8, overflow: "hidden", backgroundColor: SOFT, alignItems: "center", justifyContent: "center" };

  return (
    <View style={{ marginTop: 12, gap: 12 }} testID="upload-cover-test">
      <SwitchLine style={{ minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <View style={{ flexDirection: "row", alignItems: "center", flex: 1 }}>
          <Icon name="FlaskConical" size={18} color="#fff" />
          <Text className="text-white text-sm ml-3" style={{ flexShrink: 1 }}>{label}</Text>
        </View>
        <CustomSwitch
          accessibilityLabel={label}
          value={on}
          onValueChange={(next) => { setPicking(null); onChange(next ? { covers: [], title: "", hours: 24 } : undefined); }}
        />
      </SwitchLine>
      {draft ? (
        <>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <View style={{ flex: 1, maxWidth: 180 }}>
              <View style={shape} accessible accessibilityRole="image" accessibilityLabel={t("postTest.cover", { letter: "A" })}>
                {cover ? <SmartImage source={{ uri: cover }} recyclingKey={cover} style={fill} contentFit="cover" /> : null}
                <Letter onPhoto>A</Letter>
              </View>
            </View>
            {["B", "C"].map((letter, slot) => {
              const src = draft.covers[slot];
              const open = picking === slot;
              return (
                <View key={letter} style={{ flex: 1, maxWidth: 180 }}>
                  <Pressable
                    onPress={() => setPicking(open ? null : slot)}
                    accessibilityRole="button"
                    accessibilityLabel={src ? t("postTest.cover", { letter }) : t("postTest.addCover")}
                    accessibilityState={{ expanded: open }}
                  >
                    <View style={shape}>
                      {src
                        ? <SmartImage source={{ uri: src }} recyclingKey={src} style={fill} contentFit="cover" />
                        : draft.touched ? <Icon name="Plus" size={20} color="#fff" /> : null}
                      {src ? <Letter onPhoto>{letter}</Letter> : null}
                    </View>
                    {/* Beside the picture, not in it: what is drawn in it stays white on the light theme. */}
                    {open ? <View pointerEvents="none" style={{ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, borderWidth: 3, borderColor: "#FFFFFF", borderRadius: 8 }} /> : null}
                  </Pressable>
                  {src ? (
                    <Pressable
                      onPress={() => setCover(slot)}
                      hitSlop={6}
                      accessibilityRole="button"
                      accessibilityLabel={t("postTest.removeCover")}
                      style={{ position: "absolute", top: 0, right: 0, width: 32, height: 32, alignItems: "center", justifyContent: "center" }}
                    >
                      <MediaControlIcon name="X" size={16} />
                    </Pressable>
                  ) : null}
                </View>
              );
            })}
          </View>
          {picking !== null ? (
            <View style={{ flexDirection: "row", flexWrap: "wrap", margin: -4 }}>
              {(frames ?? Array.from({ length: 6 }, () => null)).map((frame, i) => (
                <View key={frame ?? i} style={{ width: "25%", maxWidth: 141, padding: 4 }}>
                  <Pressable
                    disabled={!frame}
                    onPress={() => { if (frame) setCover(picking, frame); }}
                    accessibilityRole="button"
                    accessibilityLabel={t("upload.suggest.useFrame")}
                    style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
                  >
                    <View style={shape}>
                      {frame ? <SmartImage source={{ uri: frame }} recyclingKey={frame} style={fill} contentFit="cover" /> : null}
                    </View>
                  </Pressable>
                </View>
              ))}
              <View style={{ width: "25%", maxWidth: 141, padding: 4 }}>
                <Pressable
                  onPress={() => { void uploadCover(picking); }}
                  accessibilityRole="button"
                  accessibilityLabel={t("myFiles.upload")}
                  style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}
                >
                  <View style={[shape, { gap: 4 }]}>
                    <Icon name="Upload" size={20} color="#fff" />
                    <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "500" }}>{t("myFiles.upload")}</Text>
                  </View>
                </Pressable>
              </View>
            </View>
          ) : null}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Letter>B</Letter>
            <TextInput
              value={draft.title}
              onChangeText={(title) => onChange({ ...draft, title })}
              maxLength={TITLE_MAX}
              placeholder={t("postTest.otherTitle")}
              accessibilityLabel={t("postTest.otherTitle")}
              placeholderTextColor="rgba(255,255,255,0.6)"
              className="text-white border border-white/10 bg-white/5"
              style={[FIELD_TEXT, { flex: 1, height: 44, borderRadius: 12, paddingHorizontal: 12, fontSize: 15 }]}
            />
          </View>
          <View style={{ gap: 8 }}>
            <Text className="text-white text-sm">{t("postTest.takesOver")}</Text>
            <View style={{ flexDirection: "row", gap: 8 }} accessibilityRole="radiogroup">
              {HOURS.map((hours) => {
                const chosen = draft.hours === hours;
                return (
                  <Pressable
                    key={hours}
                    onPress={() => onChange({ ...draft, hours })}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: chosen }}
                    style={{ height: 44, justifyContent: "center" }}
                  >
                    <View className={`border px-3 ${chosen ? "bg-white/10 border-white/70" : "border-white/10"}`} style={{ height: 36, borderRadius: 8, justifyContent: "center" }}>
                      <Text className={chosen ? "text-white font-semibold" : "text-white/70"} style={{ fontSize: 13 }}>
                        {hours === 6 ? t("postTest.hours6") : hours === 24 ? t("postTest.hours24") : t("postTest.days")}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          </View>
        </>
      ) : null}
    </View>
  );
}

function Letter({ children, onPhoto }: { children: string; onPhoto?: boolean }) {
  return (
    <View
      className={onPhoto ? "dark-surface" : undefined}
      style={[
        { width: 24, height: 24, borderRadius: 6, alignItems: "center", justifyContent: "center", backgroundColor: onPhoto ? "rgba(0,0,0,0.75)" : SOFT },
        onPhoto ? { position: "absolute", left: 6, bottom: 6 } : null,
      ]}
    >
      <Text className="text-white" style={{ fontSize: 12, fontWeight: "600" }}>{children}</Text>
    </View>
  );
}
