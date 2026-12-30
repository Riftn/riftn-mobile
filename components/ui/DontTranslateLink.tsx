import React, { memo } from 'react';
import { Text, TouchableOpacity, type StyleProp, type ViewStyle } from 'react-native';
import { useTranslation } from 'react-i18next';
import { SUPPORTED_LANGUAGES } from '../../i18n';
import { addReadLanguage, baseLanguage, getReadLanguages, MAX_READ_LANGUAGES, removeReadLanguage } from '../../libs/read-languages';
import { toastError, toastWithAction } from '../../libs/toast';

/** A language's name as its readers write it (they read it), or null. */
export function readableLanguageName(lang: string | null | undefined): string | null {
  if (!lang || ['auto', 'und', 'unknown'].includes(lang)) return null;
  const code = baseLanguage(lang);
  const hit = SUPPORTED_LANGUAGES.find((l) => baseLanguage(l.code) === code);
  return hit?.nativeName ?? null;
}

/**
 * "Don't translate Ελληνικά", beside "Show original" on a translated post,
 * comment or chat line. Puts the language on "Languages I read" (Settings >
 * Appearance > Language), so lines in it stay as written from now on and the
 * ones on screen go back now. Mirrors web DontTranslateLink.
 */
function DontTranslateLinkComponent({ lang, color, style }: { lang: string | null | undefined; color: string; style?: StyleProp<ViewStyle> }) {
  const { t, i18n } = useTranslation();
  const name = readableLanguageName(lang);
  if (!lang || !name || baseLanguage(lang) === baseLanguage(i18n.language)) return null;
  const onPress = () => {
    if (getReadLanguages().length >= MAX_READ_LANGUAGES) {
      toastError(t('readLanguages.full', { defaultValue: 'You can pick up to 5 languages. Remove one in Settings > Language.' }));
      return;
    }
    if (!addReadLanguage(lang)) return;
    toastWithAction(
      'success',
      t('readLanguages.added', { name, defaultValue: '{{name}} stays as written now. Change it in Settings > Language.' }),
      t('readLanguages.undo', { defaultValue: 'Undo' }),
      () => removeReadLanguage(lang),
    );
  };
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      activeOpacity={0.7}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
      style={style}
    >
      <Text style={{ fontSize: 12, color }}>{t('readLanguages.dontTranslate', { name, defaultValue: "Don't translate {{name}}" })}</Text>
    </TouchableOpacity>
  );
}

export const DontTranslateLink = memo(DontTranslateLinkComponent);
export default DontTranslateLink;
