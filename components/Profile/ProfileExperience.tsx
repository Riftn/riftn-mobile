import React, { useState } from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Image } from "expo-image";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import { useMaybeUserProfileSheet } from "../../context/UserProfileSheetContext";
import {
  experienceDates,
  experienceLogoUrl,
  headlineEntry,
  readExperience,
  type ExperienceEntry,
} from "../../libs/profile-experience";

const ICON = "#A1A1AA";

/** A company's logo in a rounded square, or a briefcase when it has none. */
export function ExperienceLogo({ logo, company, size, radius = 6 }: { logo: string | null; company: string; size: number; radius?: number }) {
  const [failed, setFailed] = useState(false);
  const uri = failed ? null : experienceLogoUrl(logo);
  return (
    <View
      accessibilityLabel={company}
      className="items-center justify-center overflow-hidden border border-white/10 bg-white/5"
      style={{ width: size, height: size, borderRadius: radius, flexShrink: 0 }}
    >
      {uri ? (
        <Image source={{ uri }} style={{ width: size, height: size }} contentFit="cover" onError={() => setFailed(true)} recyclingKey={uri} />
      ) : (
        <Icon name="Briefcase" size={Math.round(size * 0.55)} color={ICON} />
      )}
    </View>
  );
}

/** One job: logo, title, company (and its @handle), dates. */
export function ExperienceRowBody({ entry, logoSize = 44 }: { entry: ExperienceEntry; logoSize?: number }) {
  const { t, i18n } = useTranslation();
  return (
    <>
      <ExperienceLogo logo={entry.logo} company={entry.company} size={logoSize} radius={10} />
      <View className="flex-1" style={{ minWidth: 0, gap: 2 }}>
        <Text className="text-white text-[15px] font-semibold" numberOfLines={1}>{entry.title}</Text>
        <Text className="text-zinc-300 text-sm" numberOfLines={1}>
          {entry.company}
          {entry.accountUsername ? <Text className="text-zinc-400">{` · @${entry.accountUsername}`}</Text> : null}
        </Text>
        <Text className="text-zinc-400 text-[13px]" numberOfLines={1}>{experienceDates(entry, t as never, i18n.language || "en")}</Text>
      </View>
    </>
  );
}

/**
 * The jobs line under the bio: company logos side by side, then the current
 * (or latest) job. Tapping it opens every job with its dates; a job that
 * tagged the company's Riftn account opens that profile. Same as web's
 * profile/ProfileExperience.
 */
export default function ProfileExperience({ experience }: { experience?: unknown }) {
  const { t } = useTranslation();
  const profileSheet = useMaybeUserProfileSheet();
  const [open, setOpen] = useState(false);
  const list = readExperience(experience);
  const lead = headlineEntry(list);
  if (!lead) return null;
  const more = list.length - 1;

  return (
    <>
      <TouchableOpacity
        testID="profile-experience"
        activeOpacity={0.7}
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={t("experience.title", { defaultValue: "Experience" })}
        className="mt-3 flex-row items-center self-start"
        style={{ gap: 8, maxWidth: "100%" }}
      >
        <View className="flex-row" style={{ gap: 4, flexShrink: 0 }}>
          {list.slice(0, 4).map((entry, index) => (
            <ExperienceLogo key={`${entry.company}-${index}`} logo={entry.logo} company={entry.company} size={24} />
          ))}
        </View>
        <Text className="text-sm text-zinc-400" numberOfLines={1} style={{ flexShrink: 1 }}>
          {t("experience.at", { defaultValue: "{{title}} at {{company}}", title: lead.title, company: lead.company })}
        </Text>
        {more > 0 ? <Text className="text-sm text-zinc-400" style={{ flexShrink: 0 }}>+{more}</Text> : null}
        <Icon name="ChevronDown" size={16} color={ICON} />
      </TouchableOpacity>

      <GlassModal visible={open} onClose={() => setOpen(false)} presentation="bottom" scrollable>
        <View className="px-5 pt-5 pb-3">
          <Text className="text-white text-base font-semibold">{t("experience.title", { defaultValue: "Experience" })}</Text>
        </View>
        <View className="mx-4 mb-5 rounded-2xl bg-theme-neutrals-800/60 px-4">
          {list.map((entry, index) => {
            const tagged = profileSheet ? entry.accountUsername || entry.account : null;
            const rowClass = `flex-row items-center py-3${index > 0 ? " border-t border-white/10" : ""}`;
            return tagged ? (
              <TouchableOpacity
                key={`${entry.company}-${entry.start}-${index}`}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={t("experience.openCompany", { defaultValue: "Open {{company}} on Riftn", company: entry.company })}
                onPress={() => {
                  setOpen(false);
                  profileSheet?.showUserProfile(tagged!, { source: "experience" });
                }}
                className={rowClass}
                style={{ gap: 12 }}
              >
                <ExperienceRowBody entry={entry} />
                <Icon name="ChevronRight" size={16} color={ICON} />
              </TouchableOpacity>
            ) : (
              <View key={`${entry.company}-${entry.start}-${index}`} className={rowClass} style={{ gap: 12 }}>
                <ExperienceRowBody entry={entry} />
              </View>
            );
          })}
        </View>
      </GlassModal>
    </>
  );
}
