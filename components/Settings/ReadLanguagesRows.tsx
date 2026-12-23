import React, { useState, useSyncExternalStore } from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import Icon from '../ui/Icon';
import { SettingsLinkRow } from './SettingsPrimitives';
import LanguageSelectModal from './LanguageSelectModal';
import { useAppTheme } from '../../context/ThemeContext';
import { readableLanguageName } from '../ui/DontTranslateLink';
import {
  addReadLanguage,
  getReadLanguages,
  MAX_READ_LANGUAGES,
  removeReadLanguage,
  subscribeReadLanguages,
} from '../../libs/read-languages';
import { toastError } from '../../libs/toast';

/**
 * "Languages I read": up to five languages auto-translate leaves as written,
 * in posts, comments and chats. Same list and key as web's Settings > Language.
 */
const ReadLanguagesRows: React.FC = () => {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const chosen = useSyncExternalStore(subscribeReadLanguages, getReadLanguages);
  const [picking, setPicking] = useState(false);
  const full = chosen.length >= MAX_READ_LANGUAGES;

  return (
    <View testID="read-languages">
      <SettingsLinkRow
        icon="Languages"
        label={t('readLanguages.title', { defaultValue: 'Languages I read' })}
        description={t('readLanguages.desc', { defaultValue: 'Posts, comments and chats in these stay as written. Up to 5.' })}
        value={t('readLanguages.add', { defaultValue: 'Add' })}
        onPress={() => {
          if (full) toastError(t('readLanguages.full', { defaultValue: 'You can pick up to 5 languages. Remove one in Settings > Language.' }));
          else setPicking(true);
        }}
      />
      {chosen.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingLeft: 44, paddingRight: 12, paddingBottom: 12 }}>
          {chosen.map((code) => {
            const name = readableLanguageName(code) ?? code.toUpperCase();
            return (
              <View
                key={code}
                className="bg-white/5 border border-theme-neutrals-700"
                style={{ height: 32, borderRadius: 8, flexDirection: 'row', alignItems: 'center', paddingLeft: 12, paddingRight: 2 }}
              >
                <Text className="text-white text-sm font-medium">{name}</Text>
                <TouchableOpacity
                  onPress={() => removeReadLanguage(code)}
                  accessibilityRole="button"
                  accessibilityLabel={t('readLanguages.remove', { name, defaultValue: 'Remove {{name}}' })}
                  hitSlop={8}
                  style={{ width: 28, height: 28, alignItems: 'center', justifyContent: 'center' }}
                >
                  <Icon name="X" size={14} color={colors.neutrals[400]} />
                </TouchableOpacity>
              </View>
            );
          })}
        </View>
      ) : null}
      <LanguageSelectModal
        visible={picking}
        onClose={() => setPicking(false)}
        onSelect={(code) => { addReadLanguage(code); }}
        selected=""
        title={t('readLanguages.addTitle', { defaultValue: 'Add a language you read' })}
        subtitle={t('readLanguages.desc', { defaultValue: 'Posts, comments and chats in these stay as written. Up to 5.' })}
      />
    </View>
  );
};

// No props, so Appearance rendering (a sheet opening, a slider tick) need not
// render this again.
export default React.memo(ReadLanguagesRows);
