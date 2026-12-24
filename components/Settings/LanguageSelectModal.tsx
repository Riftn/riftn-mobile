import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import React, { useCallback, useMemo, useState } from "react";
import { View, Text, TouchableOpacity, TextInput, DevSettings } from "react-native";
import * as Updates from "expo-updates";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import { useOpenedOnce } from "../ui/WhenOpened";
import Icon from "../ui/Icon";
import { SUPPORTED_LANGUAGES, chooseLanguage } from "../../i18n";
import { toastError } from "../../libs/toast";

export type LanguageSelectModalProps = {
  visible: boolean;
  onClose: () => void;
  /**
   * Pick a language for something else (e.g. the chat Translate button)
   * instead of switching the app's language. `selected` is ticked, and
   * title/subtitle replace the settings wording.
   */
  onSelect?: (code: string) => void;
  selected?: string;
  title?: string;
  subtitle?: string;
};

const LanguageSelectModal: React.FC<LanguageSelectModalProps> = ({
  visible,
  onClose,
  onSelect,
  selected,
  title,
  subtitle,
}) => {
  const [search, setSearch] = useSurfaceDraft("components/Settings/LanguageSelectModal.tsx:search", "");
  const { i18n: i18nHook, t } = useTranslation();
  const currentLang = selected ?? i18nHook.language;
  const currentLangInfo = SUPPORTED_LANGUAGES.find(
    (l) => l.code === currentLang
  );

  const filtered = useMemo(() => {
    if (!search.trim()) return SUPPORTED_LANGUAGES;
    const q = search.toLowerCase().trim();
    return SUPPORTED_LANGUAGES.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.nativeName.toLowerCase().includes(q) ||
        l.code.toLowerCase().includes(q)
    );
  }, [search]);

  const handleSelect = useCallback(
    async (code: string) => {
      if (onSelect) {
        onSelect(code);
        onClose();
        return;
      }
      if (code === currentLang) {
        onClose();
        return;
      }
      const { ok, needsReload } = await chooseLanguage(code);
      if (!ok) toastError(t("settings.languageLoadFailed"));
      onClose();
      // Switching between a left-to-right and a right-to-left language only
      // takes effect after a restart; do it now rather than leave the screens
      // mirrored the wrong way until the next launch.
      if (needsReload) {
        Updates.reloadAsync().catch(() => DevSettings.reload());
      }
    },
    [currentLang, onClose, onSelect, t]
  );

  // There are over a hundred languages, and the screens that own this sheet
  // render often (a chat composer on every keystroke). Build nothing until
  // it has been opened once.
  const openedOnce = useOpenedOnce(visible);
  if (!openedOnce) return null;

  return (
    <GlassModal
      visible={visible}
      onClose={onClose}
      presentation="bottom" dragFromContent
      maxHeight="82%"
      blurIntensity={30}
    >
      <View className="px-5 pt-4 pb-3 border-b border-white/10">
        <View className="flex-row items-center justify-between">
          <Text className="text-white font-bold text-base">{title ?? t("settings.language")}</Text>
          {currentLangInfo && (
            <View className="bg-theme-neutrals-700/60 rounded-full px-3 py-1 flex-row items-center">
              <Icon name="Globe" size={11} color="#9ca3af" />
              <Text className="text-theme-neutrals-300 text-[11px] ml-1.5 font-medium">
                {currentLangInfo.code.toUpperCase()}
              </Text>
            </View>
          )}
        </View>
        {subtitle !== "" ? (
          <Text className="text-theme-neutrals-500 text-xs mt-1">
            {subtitle ?? t("settings.languageDesc")}
          </Text>
        ) : null}
      </View>

      {/* Shrinkable, so GlassModal's 82% cap bounds the list instead of a fixed
          420pt that overflowed the sheet and clipped the bottom rows. */}
      <View className="px-4 pb-4" style={{ flexShrink: 1 }}>
        {/* Search */}
        <View className="mt-4 bg-theme-neutrals-800 rounded-xl border border-theme-neutrals-700 flex-row items-center px-3">
          <Icon name="Search" size={14} color="#6b7280" />
          <TextInput
            className="flex-1 text-white text-sm py-2.5 ml-2"
            placeholder={t("settings.searchLanguages")}
            placeholderTextColor="#6b7280"
            value={search}
            onChangeText={setSearch}
            autoFocus={false}
          />
          {search.length > 0 && (
            <TouchableOpacity
              onPress={() => setSearch.complete(search, "")}
              className="p-2 -mr-2"
              accessibilityRole="button"
              accessibilityLabel={t("sidebar.clearSearch")}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Icon name="X" size={14} color="#6b7280" />
            </TouchableOpacity>
          )}
        </View>

        {/* Language list */}
        <SheetScrollView
          style={{ flexShrink: 1, marginTop: 10 }}
          nestedScrollEnabled
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View className="bg-theme-neutrals-800 rounded-xl border border-theme-neutrals-700 overflow-hidden">
            {filtered.map((lang, idx) => {
              const isActive = lang.code === currentLang;
              const isLast = idx === filtered.length - 1;

              return (
                <TouchableOpacity
                  key={lang.code}
                  onPress={() => handleSelect(lang.code)}
                  activeOpacity={0.7}
                  className={`px-4 py-3.5 flex-row items-center justify-between ${
                    isActive ? "bg-white/5" : ""
                  } ${!isLast ? "border-b border-theme-neutrals-700/60" : ""}`}
                >
                  <View className="flex-1 mr-3">
                    <Text
                      className={`text-sm ${
                        isActive ? "text-white font-semibold" : "text-theme-neutrals-200"
                      }`}
                    >
                      {lang.nativeName}
                    </Text>
                    <Text className="text-theme-neutrals-500 text-xs mt-0.5">
                      {lang.name} · {lang.code}
                    </Text>
                  </View>
                  {isActive && (
                    <View className="w-5 h-5 rounded-full bg-white/10 items-center justify-center">
                      <Icon name="Check" size={12} color="#e5e7eb" />
                    </View>
                  )}
                </TouchableOpacity>
              );
            })}
            {filtered.length === 0 && (
              <View className="px-4 py-8 items-center">
                <Icon name="Search" size={22} color="#4b5563" />
                <Text className="text-theme-neutrals-500 text-sm mt-2">
                  {t("settings.noLanguagesFound")}
                </Text>
              </View>
            )}
          </View>
        </SheetScrollView>
      </View>
    </GlassModal>
  );
};

export default LanguageSelectModal;
