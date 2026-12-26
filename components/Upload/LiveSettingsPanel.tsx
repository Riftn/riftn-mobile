import { RecordingOffSwitch } from "../LiveStudio/QuickControls";
import { useSurfaceDraft, draftIdentity } from '../../hooks/useSurfaceDraft';
/**
 * LiveSettingsPanel
 *
 * Slide-up panel for livestream settings: enableChat, schedule, minTip.
 * Follows the same design language as MonetizationPanel with toggle rows
 * and expandable inline forms.
 */
import { DhbCoin } from "../common/DhbCoin";
import { useTranslation } from "react-i18next";
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ScrollView, View, Text, TextInput, TouchableOpacity } from "react-native";
import MediaActionIcon from "../ui/MediaActionIcon";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
} from "react-native-reanimated";
import ScheduleSheet from "./ScheduleSheet";
import Icon from "../ui/Icon";
import GlassIndicator from "../ui/GlassIndicator";
import CustomSwitch from "../ui/CustomSwitch";


export type LiveSettingsState = {
  /** Only the people the streamer lets in can watch. Decided here, never changed on air. */
  isPrivate?: boolean;
  /** Ask each of them for a short note with their request. */
  askJoinNote?: boolean;
  enableChat: boolean;
  scheduleEnabled: boolean;
  scheduledDate: Date | null;
  minTip: string;
  /**
   * Publish from OBS or another encoder rather than from the phone's camera.
   *
   * Picked in the live menu before anything is minted, so the producer opens
   * on the ingest details instead of a camera the creator does not want. It is
   * not shown in the settings panel — the menu is where the choice is made.
   */
  externalHls?: string;
  useEncoder: boolean;
  /**
   * Deliver over HLS from about twenty seconds behind live instead of WebRTC,
   * for a broadcast expected to draw a crowd. Optional so a draft saved before
   * it existed restores as a normal broadcast.
   */
  bigEvent?: boolean;
  /** Devices to go live with, picked on the post screen. Unset means off. */
  cameraOn?: boolean;
  /** Which camera opens the live. Unset means the front one. */
  cameraSide?: "front" | "back";
  micOn?: boolean;
};

export const INITIAL_LIVE_SETTINGS: LiveSettingsState = {
  enableChat: true,
  scheduleEnabled: false,
  scheduledDate: null,
  minTip: "1000",
  useEncoder: false,
  bigEvent: false,
};

type LiveSettingsPanelProps = {
  draftScope?: string;
  state: LiveSettingsState;
  onChange: (next: LiveSettingsState) => void;
};


const SECTION_HEIGHT_SCHEDULE = 220;
const SECTION_HEIGHT_TIP = 130;

type ExpandableSectionProps = {
  expanded: boolean;
  maxHeight: number;
  children: React.ReactNode;
};

const ExpandableSection: React.FC<ExpandableSectionProps> = ({
  expanded,
  maxHeight,
  children,
}) => {
  // Keep the usual opening size, but let wrapped or scaled text grow the editor.
  const [contentHeight, setContentHeight] = useState(0);
  const height = useSharedValue(expanded ? maxHeight : 0);
  const opacity = useSharedValue(expanded ? 1 : 0);

  useEffect(() => {
    height.value = withTiming(expanded ? Math.max(maxHeight, contentHeight) : 0, { duration: 220 });
    opacity.value = withTiming(expanded ? 1 : 0, { duration: 220 });
  }, [expanded, maxHeight, contentHeight, height, opacity]);

  const animStyle = useAnimatedStyle(() => ({
    height: height.value,
    opacity: opacity.value,
    overflow: "hidden" as const,
  }));

  return (
    <Animated.View
      style={animStyle}
      accessibilityElementsHidden={!expanded}
      importantForAccessibility={expanded ? "auto" : "no-hide-descendants"}
    >
      <View style={{ flexShrink: 0 }} onLayout={event => setContentHeight(event.nativeEvent.layout.height)}>
        {children}
      </View>
    </Animated.View>
  );
};


const LiveSettingsPanel: React.FC<LiveSettingsPanelProps> = ({
  draftScope = "post:new",
  state,
  onChange,
}) => {
  const { t, i18n } = useTranslation();
  const [expandedSection, setExpandedSection] = useState<
    "schedule" | "minTip" | null
  >(null);

  // Date picker visibility (Android shows as a dialog)
  const [showDatePicker, setShowDatePicker] = useState(false);

  // Draft tip value (not committed until confirm)
  const [tipDraft, setTipDraft] = useSurfaceDraft("components/Upload/LiveSettingsPanel.tsx:tipDraft", state.minTip, draftScope);


  const handleChatToggle = useCallback(
    (val: boolean) => {
      onChange({ ...state, enableChat: val });
    },
    [state, onChange],
  );

  const handleBigEventToggle = useCallback(
    (val: boolean) => {
      onChange({ ...state, bigEvent: val });
    },
    [state, onChange],
  );


  const handleScheduleToggle = useCallback(
    (val: boolean) => {
      if (val) {
        // Default to 6 hours from now
        const defaultDate = new Date(Date.now() + 6 * 60 * 60 * 1000);
        onChange({
          ...state,
          scheduleEnabled: true,
          scheduledDate: state.scheduledDate ?? defaultDate,
        });
        setExpandedSection("schedule");
        setShowDatePicker(true);
      } else {
        onChange({ ...state, scheduleEnabled: false, scheduledDate: null });
        if (expandedSection === "schedule") setExpandedSection(null);
      }
    },
    [state, onChange, expandedSection],
  );



  const formattedDate = useMemo(() => {
    if (!state.scheduledDate) return t("live.notSet");
    return state.scheduledDate.toLocaleString(i18n.language?.replace('_', '-') || undefined, {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }, [state.scheduledDate, t, i18n.language]);

  const confirmSchedule = useCallback(() => {
    setExpandedSection(null);
  }, []);


  const handleMinTipRowPress = useCallback(() => {
    setTipDraft.initialize(state.minTip);
    setExpandedSection((prev) => (prev === "minTip" ? null : "minTip"));
  }, [state.minTip, setTipDraft]);

  const confirmTip = useCallback(() => {
    const num = Number(tipDraft);
    if (!Number.isFinite(num) || num < 0) {
      onChange({ ...state, minTip: "1000" });
    } else {
      onChange({ ...state, minTip: tipDraft });
    }
    setExpandedSection(null);
  }, [state, onChange, tipDraft]);

  const cancelTip = useCallback(() => {
    setExpandedSection(null);
  }, []);


  return (
    <ScrollView
      className="border-t border-theme-neutrals-700 mx-4"
      contentContainerClassName="pt-2 pb-1"
      style={{ flexGrow: 0 }}
      keyboardShouldPersistTaps="handled"
    >
      {/* A stream from the creator's own server is open to everyone. */}
      {state.externalHls === undefined && (
        <View className="flex-row items-center justify-between py-3">
          <View className="flex-row items-center flex-1 pr-3">
            <MediaActionIcon name="lock-closed-outline" size={20} color="#fff" />
            <View className="ml-3 flex-1">
              <Text className="text-white text-sm">{t("privateLive.switch", { defaultValue: "Private live" })}</Text>
              <Text className="text-theme-neutrals-400 text-xs mt-0.5">
                {t("privateLive.switchHint", { defaultValue: "People wait until you let them in" })}
              </Text>
            </View>
          </View>
          <CustomSwitch
            accessibilityLabel={t("privateLive.switch", { defaultValue: "Private live" })}
            value={!!state.isPrivate}
            onValueChange={(val) => onChange({ ...state, isPrivate: val })}
          />
        </View>
      )}
      {state.externalHls === undefined && state.isPrivate && (
        <View className="flex-row items-center justify-between py-3">
          <View className="flex-row items-center flex-1 pr-3">
            <MediaActionIcon name="chatbubble-ellipses-outline" size={20} color="#fff" />
            <Text className="text-white text-sm ml-3 flex-1">{t("privateLive.noteSwitch", { defaultValue: "Ask for a short note" })}</Text>
          </View>
          <CustomSwitch
            accessibilityLabel={t("privateLive.noteSwitch", { defaultValue: "Ask for a short note" })}
            value={!!state.askJoinNote}
            onValueChange={(val) => onChange({ ...state, askJoinNote: val })}
          />
        </View>
      )}

      <View className="flex-row items-center justify-between py-3">
        <View className="flex-row items-center">
          <MediaActionIcon name="chatbubble-outline" size={20} color="#fff" />
          <Text className="text-white text-sm ml-3">{t("live.liveChat")}</Text>
        </View>
        <CustomSwitch
          accessibilityLabel={t("live.liveChat")}
          value={state.enableChat}
          onValueChange={handleChatToggle}
        />
      </View>

      <View className="flex-row items-center justify-between py-3">
        <View className="flex-row items-center flex-1 pr-3">
          <MediaActionIcon name="people-outline" size={20} color="#fff" />
          <View className="ml-3 flex-1">
            <Text className="text-white text-sm">{t("live.bigEvent")}</Text>
            <Text className="text-theme-neutrals-400 text-xs mt-0.5">
              {t("live.bigEventHint")}
            </Text>
          </View>
        </View>
        <CustomSwitch
          accessibilityLabel={t("live.bigEvent")}
          value={!!state.bigEvent}
          onValueChange={handleBigEventToggle}
        />
      </View>

      <View className="flex-row items-center justify-between py-3">
        <View className="flex-row items-center">
          <MediaActionIcon name="videocam-off-outline" size={20} color="#fff" />
          <Text className="text-white text-sm ml-3">{t("liveStudio.controls.recordingOff")}</Text>
        </View>
        <RecordingOffSwitch />
      </View>

      <View className="flex-row items-center justify-between py-3">
        <View className="flex-row items-center">
          <MediaActionIcon name="calendar-outline" size={20} color="#fff" />
          <Text className="text-white text-sm ml-3">{t("upload.schedule")}</Text>
        </View>
        <CustomSwitch
          accessibilityLabel={t("upload.schedule")}
          value={state.scheduleEnabled}
          onValueChange={handleScheduleToggle}
        />
      </View>
      <ExpandableSection
        expanded={expandedSection === "schedule" && state.scheduleEnabled}
        maxHeight={SECTION_HEIGHT_SCHEDULE}
      >
        <View className="pb-3">
          <Text className="text-white font-semibold text-sm mb-2">
            {t("upload.scheduleLivestream")}
          </Text>
          <Text className="text-theme-neutrals-400 text-xs mb-3">
            {t("upload.scheduleMin30")}
          </Text>

          <TouchableOpacity
            onPress={() => setShowDatePicker(true)}
            accessibilityRole="button"
            className="flex-row items-center mb-3 h-11 px-3 rounded-xl bg-theme-neutrals-900 border border-theme-neutrals-700"
          >
            <MediaActionIcon name="calendar" size={16} color="#fff" />
            <Text className="text-white text-sm ml-2 flex-1">{formattedDate}</Text>
            <MediaActionIcon name="chevron-forward" size={16} color="#fff" />
          </TouchableOpacity>
          <ScheduleSheet
            visible={showDatePicker}
            onClose={() => setShowDatePicker(false)}
            scheduledDate={state.scheduledDate}
            onSchedule={(date) => onChange({ ...state, scheduleEnabled: !!date, scheduledDate: date })}
            title={t("upload.scheduleLivestream")}
            minimumMinutes={30}
            kind="live"
          />

          <View className="flex-row justify-end mt-2 gap-3">
            <TouchableOpacity
              onPress={confirmSchedule}
              className="flex-row items-center px-4 py-2 rounded-xl overflow-hidden"
            >
              <GlassIndicator borderRadius={12} />
              <Icon name="Check" size={16} color="#fff" />
              <Text className="text-white text-sm ml-1">{t("common.done")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ExpandableSection>

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={t("live.minTip")}
        accessibilityValue={{ text: state.minTip || "1000" }}
        accessibilityState={{ expanded: expandedSection === "minTip" }}
        onPress={handleMinTipRowPress}
        activeOpacity={0.7}
        className="flex-row items-center justify-between py-3"
      >
        <View className="flex-row items-center">
          <MediaActionIcon name="diamond-outline" size={20} color="#fff" />
          <Text className="text-white text-sm ml-3">{t("live.minTip")}</Text>
        </View>
        <Text className="text-theme-neutrals-400 text-sm">
          {state.minTip || "1000"} <DhbCoin />
        </Text>
      </TouchableOpacity>
      <ExpandableSection
        expanded={expandedSection === "minTip"}
        maxHeight={SECTION_HEIGHT_TIP}
      >
        <View className="pb-3">
          <Text className="text-white font-semibold text-sm mb-2">
            {t("upload.minTipAmount")}
          </Text>
          <Text className="text-theme-neutrals-400 text-xs mb-1.5">
            {t("dao.amountLabel")}
          </Text>
          <TextInput
            accessibilityLabel={t("upload.minTipAmount")}
            value={tipDraft}
            onChangeText={setTipDraft}
            placeholder="1000"
            placeholderTextColor="#6F7174"
            keyboardType="number-pad"
            className="h-11 px-3 rounded-xl bg-theme-neutrals-900 border border-theme-neutrals-700 text-white text-sm"
          />
          <View className="flex-row justify-end mt-3 gap-3">
            <TouchableOpacity onPress={cancelTip} className="px-4 py-2">
              <Text className="text-theme-neutrals-400 text-sm">{t("common.cancel")}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={confirmTip}
              className="flex-row items-center px-4 py-2 rounded-xl overflow-hidden"
            >
              <GlassIndicator borderRadius={12} />
              <Icon name="Check" size={16} color="#fff" />
              <Text className="text-white text-sm ml-1">{t("common.confirm")}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ExpandableSection>
    </ScrollView>
  );
};

export default React.memo(LiveSettingsPanel);
