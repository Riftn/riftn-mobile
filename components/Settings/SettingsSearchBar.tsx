import { useSessionText } from '../../hooks/useSessionText';
/**
 * Search across every settings tab.
 *
 * Mirrors web's search box at the top of the settings page: type a setting's
 * name and the hit takes you to it — the right tab, scrolled to the section,
 * which then flashes. The index and the jump live in libs/settings-search.
 *
 * The result list renders inline rather than floating over the tab row below
 * it. An absolutely positioned dropdown needs matching zIndex on iOS and
 * elevation on Android to sit above sibling views, and gets clipped by any
 * ancestor that hides overflow; pushing the tabs down for the second someone
 * is searching costs nothing and behaves the same on both platforms.
 */
import React, { useMemo, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Keyboard } from 'react-native';
import { useTranslation } from 'react-i18next';

import Icon from '../ui/Icon';
import { useAppTheme } from '../../context/ThemeContext';
import { searchSettings, type SettingsSearchHit } from '../../libs/settings-search';
import { SEARCH_INPUT_CLEAR, useSearchFieldMaterial } from '../../hooks/useSearchFieldMaterial';
import SearchRequestPrompt from '../Search/SearchRequestPrompt';
import { SceneGlass } from '../page/tileGlass';

const TAB_KEYS: Record<string, string> = {
  profile: 'settings.profile',
  appearance: 'settings.appearance',
  notifications: 'settings.notifications',
  privacy: 'settings.privacy',
  content: 'settings.content',
  messages: 'settings.messages',
  assets: 'settings.assets',
  support: 'settings.support',
};

const SettingsSearchBar: React.FC<{
  onSelect: (hit: SettingsSearchHit) => void;
  /** Opens the Requests board after a request is sent from an empty search. */
  onOpenRequests?: () => void;
}> = ({
  onSelect,
  onOpenRequests,
}) => {
  const { t } = useTranslation();
  const { skin } = useAppTheme();
  const searchField = useSearchFieldMaterial(true);
  const [query, setQuery] = useSessionText("settings-search");

  const results = useMemo(() => searchSettings(query, t), [query, t]);
  const open = query.trim().length > 0;

  const handleSelect = (hit: SettingsSearchHit) => {
    setQuery('');
    Keyboard.dismiss();
    onSelect(hit);
  };

  return (
    <View className="mb-4">
      <View className="h-10 flex-row items-center rounded-xl px-3" style={searchField.surface}>
        <SceneGlass />
        <Icon name="Search" size={16} color="#8B8D90" />
        <TextInput
          className="flex-1 text-white py-0 px-2 text-sm"
          style={SEARCH_INPUT_CLEAR}
          onFocus={searchField.onFocus}
          onBlur={searchField.onBlur}
          placeholder={t('settings.searchPlaceholder', 'Search settings')}
          placeholderTextColor="#8B8D90"
          value={query}
          onChangeText={setQuery}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          onSubmitEditing={() => {
            if (results.length) handleSelect(results[0]);
          }}
        />
        {open ? (
          <TouchableOpacity accessibilityRole="button" accessibilityLabel={t("sidebar.clearSearch")}
            onPress={() => setQuery('')}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Icon name="X" size={16} color="#8B8D90" />
          </TouchableOpacity>
        ) : null}
      </View>

      {open ? (
        <View className="mt-2 bg-theme-neutrals-900 border border-white/10 rounded-xl overflow-hidden">
          {results.length ? (
            results.map((hit) => (
              <TouchableOpacity
                key={`${hit.tab}:${hit.anchor}:${hit.label}`}
                onPress={() => handleSelect(hit)}
                activeOpacity={0.7}
                className="flex-row items-center justify-between px-4 py-3"
              >
                <Text className="text-white text-sm flex-1 mr-2">{hit.displayLabel}</Text>
                <Text className="text-theme-neutrals-500 text-xs">
                  {t(TAB_KEYS[hit.tab] ?? '', hit.tab)}
                </Text>
              </TouchableOpacity>
            ))
          ) : query.trim().length >= 2 ? (
            <View className="p-2.5">
              <SearchRequestPrompt query={query} source="settings" onOpenRequests={onOpenRequests} />
            </View>
          ) : (
            <Text className="text-theme-neutrals-500 text-sm px-4 py-3">
              {t('settings.noSearchResults', 'No matching settings')}
            </Text>
          )}
        </View>
      ) : null}
    </View>
  );
};

export default SettingsSearchBar;
