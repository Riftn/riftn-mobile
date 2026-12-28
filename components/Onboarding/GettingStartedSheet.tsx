/**
 * Getting Started — the checklist sheet
 * =====================================
 * The app's copy of web's right-rail bento, as the bottom sheet every other
 * multi-step thing in this app uses. One row per step: tap it to go there, tap
 * its circle to tick it off. Only the next step says a word about itself, and
 * only the step just finished asks "Was this easy?".
 *
 * The rating is asked per step rather than once at the end on purpose: "was
 * the app easy" produces a mood, "was setting a username easy" produces a fix.
 */
import React, { useEffect } from "react";
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useNavigation } from "@react-navigation/native";

import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import Icon from "../ui/Icon";
import { useAppTheme } from "../../context/ThemeContext";
import { useOnboarding } from "../../context/OnboardingChecklistContext";
import {
  ONBOARDING_STEPS,
  lastDoneStep,
  nextOnboardingStep,
  type OnboardingStepDef,
} from "../../libs/onboarding-steps";
import { ScreenNames } from "../../navigation/ScreenNames";

// Home and Explore are tabs inside Root. From an App-stack screen such as
// Settings a bare navigate to them is dropped, so they go through Root, with
// pop so the Root already underneath is reused rather than stacked again.
const TAB_DESTINATIONS = new Set<ScreenNames>([ScreenNames.Home, ScreenNames.Explore]);

const RATING_SLOP = { top: 12, bottom: 12, left: 9, right: 9 };

interface GettingStartedSheetProps {
  visible: boolean;
  onClose: () => void;
}

const GettingStartedSheet: React.FC<GettingStartedSheetProps> = ({ visible, onClose }) => {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const navigation = useNavigation<any>();
  const onboarding = useOnboarding();

  // Only the step somebody is actually looking at counts as viewed. Recording
  // all seven at once would make the drop-off map say every member reached
  // every step, which is the one thing it exists to disprove.
  const nextStepId = onboarding ? nextOnboardingStep(onboarding.steps)?.id ?? null : null;
  const recordView = onboarding?.recordView;
  useEffect(() => {
    if (visible && nextStepId) recordView?.(nextStepId);
  }, [visible, nextStepId, recordView]);

  if (!onboarding) return null;

  const { steps, settled, total, percentage, complete } = onboarding;
  // Asked about the step just finished, not in a column of eight.
  const rated = lastDoneStep(steps);

  const go = (step: OnboardingStepDef) => {
    onboarding.recordView(step.id);
    onClose();
    if (TAB_DESTINATIONS.has(step.screen)) {
      navigation.navigate(ScreenNames.Root, { screen: step.screen }, { pop: true });
    } else {
      const open = navigation.navigate as (screen: string, params?: object) => void;
      if (step.params) open(step.screen, step.params);
      else open(step.screen);
    }
  };

  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" dragFromContent maxHeight="85%">
      <View className="px-5 pb-4 pt-5" style={{ flexShrink: 1 }}>
        <Text className="text-white text-xl font-bold">
          {complete
            ? t("onboarding.checklist.finishedTitle")
            : t("onboarding.checklist.title")}
        </Text>
        {complete ? <Text className="text-theme-neutrals-400 text-sm mt-1">{t("onboarding.checklist.finishedBody")}</Text> : null}

        <View
          accessibilityLabel={t("onboarding.checklist.progress", { done: settled, total })}
          className="h-1.5 rounded-full bg-white/15 overflow-hidden mt-3"
        >
          <View
            style={{ width: `${percentage}%`, backgroundColor: colors.accent }}
            className="h-full rounded-full"
          />
        </View>

        <SheetScrollView className="mt-2" showsVerticalScrollIndicator={false}>
          {ONBOARDING_STEPS.map((step, index) => {
            const state = steps[step.id] || {};
            const done = !!state.done || !!state.skipped;
            const title = t(`onboarding.steps.${step.id}.title`);
            return (
              <View key={step.id} className={index ? "border-t border-white/10" : undefined}>
                <View style={styles.row}>
                    <Pressable
                      onPress={() => { if (!done) onboarding.markDone(step.id); }}
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: done }}
                      accessibilityLabel={t("onboarding.checklist.done")}
                      hitSlop={{ top: 14, bottom: 14, left: 14, right: 10 }}
                    >
                      <View style={[styles.tick, done && styles.tickOn]}>
                        {done ? <Icon name="Check" size={14} color="#09090B" strokeWidth={3} /> : null}
                      </View>
                    </Pressable>
                    <Pressable onPress={() => go(step)} accessibilityRole="button" style={styles.open}>
                    <View style={styles.words}>
                      <Text className={done ? "text-theme-neutrals-400 text-[15px]" : "text-white text-[15px] font-semibold"}>{title}</Text>
                      {step.id === nextStepId ? (
                        <Text className="text-theme-neutrals-400 text-[13px] leading-5 mt-0.5">
                          {t(`onboarding.steps.${step.id}.body`)}
                        </Text>
                      ) : null}
                    </View>
                    <Icon name="ChevronRight" size={16} color={colors.neutrals[400]} />
                    </Pressable>
                </View>
                {step.id === rated ? (
                  <View style={styles.rating}>
                    <Text className="text-theme-neutrals-400 text-[13px] flex-1">
                      {state.rating ? t("onboarding.rating.thanks") : t("onboarding.rating.question")}
                    </Text>
                    {state.rating ? null : (
                      <>
                        <TouchableOpacity
                          accessibilityLabel={t("onboarding.rating.easy")}
                          onPress={() => onboarding.rate(step.id, "easy")}
                          hitSlop={RATING_SLOP}
                        >
                          <Icon name="ThumbsUp" size={18} color={colors.neutrals[400]} />
                        </TouchableOpacity>
                        <TouchableOpacity
                          accessibilityLabel={t("onboarding.rating.hard")}
                          onPress={() => onboarding.rate(step.id, "hard")}
                          hitSlop={RATING_SLOP}
                        >
                          <Icon name="ThumbsDown" size={18} color={colors.neutrals[400]} />
                        </TouchableOpacity>
                      </>
                    )}
                  </View>
                ) : null}
              </View>
            );
          })}

          <TouchableOpacity
            onPress={() => {
              onboarding.dismiss();
              onClose();
            }}
            activeOpacity={0.7}
            className="items-center py-3 mb-2 mt-1"
          >
            <Text className="text-theme-neutrals-500 text-sm">
              {t("onboarding.checklist.dismiss")}
            </Text>
          </TouchableOpacity>
        </SheetScrollView>
      </View>
    </GlassModal>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center" },
  open: { flex: 1, flexDirection: "row", alignItems: "center", gap: 14, minHeight: 52, paddingVertical: 12, paddingLeft: 14 },
  words: { flex: 1, minWidth: 0 },
  tick: { width: 24, height: 24, borderRadius: 12, borderWidth: 1.5, borderColor: "rgba(255,255,255,0.6)", alignItems: "center", justifyContent: "center" },
  tickOn: { backgroundColor: "#FFFFFF", borderColor: "#FFFFFF" },
  rating: { flexDirection: "row", alignItems: "center", gap: 18, paddingLeft: 38, paddingRight: 2, paddingBottom: 12 },
});

export default GettingStartedSheet;
