/**
 * StageCaptions
 * =============
 * Subtitles in a live stage: the last few lines the speakers said, in the
 * language this listener picked, above the room's controls. A speaker can also
 * switch off the subtitling of their own voice. A row with the toggle and the
 * language picker sits on top, as on web's StageCaptions. The headphones key
 * has the room read out in that language, paid by the minute (StageDub).
 */
import React, { useMemo, useState } from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import Dropdown from "../ui/Dropdown";
import {
  CAPTION_LANGUAGES,
  setCaptionLanguage,
  setSendCaptions,
  setShowCaptions,
  useCaptionLanguage,
  useSendCaptions,
  useShowCaptions,
  useStageCaptionFeed,
  type CaptionSeat,
} from "../../hooks/useStageCaptions";
import { useStageDubOffered } from "../../hooks/useStageDub";
import { stopStageDub, useStageDub } from "../../libs/stage-dub";
import { StageDubSheet, StageDubStrip } from "./StageDub";

const AS_SPOKEN = "source";

const StageCaptions: React.FC<{ spaceId: string; speakers: CaptionSeat[]; canSpeak?: boolean }> = ({ spaceId, speakers, canSpeak = false }) => {
  const { t } = useTranslation();
  const show = useShowCaptions();
  const sending = useSendCaptions();
  const language = useCaptionLanguage();
  const lines = useStageCaptionFeed(spaceId, speakers, show);
  const options = useMemo(
    () => [
      { label: t("stages.asSpoken"), value: AS_SPOKEN },
      ...CAPTION_LANGUAGES.map((l) => ({ label: l.name, value: l.code })),
    ],
    [t],
  );
  const active = CAPTION_LANGUAGES.find((l) => l.code === language);
  const canHear = useStageDubOffered();
  const hearing = useStageDub().language;
  const [hearOpen, setHearOpen] = useState(false);
  // Speakers are told one language per listener, so reading another one would
  // leave the paid voice silent. Picking another stops it.
  const pickLanguage = (code: string | null) => {
    setCaptionLanguage(code);
    if (hearing && code !== hearing) stopStageDub();
  };

  return (
    <View style={{ paddingHorizontal: 12, paddingTop: 8, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.06)" }}>
      <View style={{ flexDirection: "row", flexWrap: canSpeak ? "wrap" : "nowrap", alignItems: "center", gap: 8 }}>
        <TouchableOpacity
          onPress={() => setShowCaptions(!show)}
          hitSlop={6}
          accessibilityRole="switch"
          accessibilityState={{ checked: show }}
          accessibilityLabel={t("stages.showSubtitles")}
          style={{
            flexDirection: "row",
            flexShrink: 1,
            alignItems: "center",
            gap: 6,
            paddingHorizontal: 12,
            // Same key as the language picker beside it and every other
            // control in the room; on and off differ by ink, not by fill.
            height: 44,
            borderRadius: 10,
            backgroundColor: "rgba(255,255,255,0.08)",
            borderWidth: 1,
            borderColor: show ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.12)",
          }}
        >
          <Icon name="Captions" size={20} color={show ? "#FFFFFF" : "rgba(255,255,255,0.55)"} />
          <Text style={{ color: show ? "#FFFFFF" : "rgba(255,255,255,0.55)", fontSize: 13, fontWeight: "600", flexShrink: 1 }} numberOfLines={1}>
            {active && show && !canSpeak && !canHear ? t("stages.subtitlesIn", { language: active.name }) : t("stages.subtitles")}
          </Text>
        </TouchableOpacity>
        {canSpeak && (
          <TouchableOpacity
            onPress={() => setSendCaptions(!sending)}
            accessibilityRole="switch"
            accessibilityState={{ checked: sending }}
            accessibilityLabel={t("calls.subtitleMyVoice")}
            style={{
              width: 44,
              height: 44,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 10,
              backgroundColor: "rgba(255,255,255,0.08)",
              borderWidth: 1,
              borderColor: sending ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.12)",
            }}
          >
            <Icon name="AudioLines" size={20} color={sending ? "#FFFFFF" : "rgba(255,255,255,0.55)"} />
          </TouchableOpacity>
        )}
        {canHear && (
          <TouchableOpacity
            onPress={() => setHearOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={t("stageDub.title")}
            style={{
              width: 44,
              height: 44,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 10,
              backgroundColor: "rgba(255,255,255,0.08)",
              borderWidth: 1,
              borderColor: hearing ? "rgba(255,255,255,0.35)" : "rgba(255,255,255,0.12)",
            }}
          >
            <Icon name="Headphones" size={20} color={hearing ? "#FFFFFF" : "rgba(255,255,255,0.7)"} />
          </TouchableOpacity>
        )}
        {show && (
          <View style={canSpeak && canHear ? { marginLeft: "auto", flexBasis: 88, flexGrow: 1, maxWidth: 112 } : { marginLeft: "auto", width: 150, maxWidth: "100%", minWidth: 104, flexShrink: 100 }}>
            <Dropdown
              darkMenu
              compact
              triggerStyle={{ borderRadius: 10 }}
              options={options}
              value={language ?? AS_SPOKEN}
              onChange={(v) => pickLanguage(v === AS_SPOKEN ? null : v)}
              placeholder={t("stages.language")}
            />
          </View>
        )}
      </View>
      {canHear && <StageDubStrip />}
      {show && lines.length > 0 && (
        <View style={{ paddingVertical: 8, gap: 4, maxHeight: 144, overflow: "hidden" }} accessibilityLiveRegion="polite">
          {lines.map((line) => {
            const text = (language && line.translations?.[language]) || line.text;
            return (
              <Text key={line.id} numberOfLines={2} style={{ color: line.final ? "#FFFFFF" : "rgba(255,255,255,0.7)", fontSize: 14, lineHeight: 20 }}>
                <Text style={{ fontWeight: "700", color: "rgba(255,255,255,0.6)" }}>{line.name || t("stages.roleStageSpeaker")}: </Text>
                {text}
              </Text>
            );
          })}
        </View>
      )}
      {!show || lines.length === 0 ? <View style={{ height: 8 }} /> : null}
      {canHear && <StageDubSheet spaceId={spaceId} visible={hearOpen} onClose={() => setHearOpen(false)} />}
    </View>
  );
};

// The room re-renders on every reaction and voice level and hands over a new
// list each time; only a change in who is on stage matters here.
export default React.memo(
  StageCaptions,
  (a, b) =>
    a.spaceId === b.spaceId &&
    a.canSpeak === b.canSpeak &&
    a.speakers.length === b.speakers.length &&
    a.speakers.every((seat, i) => seat.wallet === b.speakers[i].wallet && seat.name === b.speakers[i].name),
);
