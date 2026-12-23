import React, { memo } from 'react';
import { TouchableOpacity, Text, View } from 'react-native';
import { useTranslation as useI18n } from 'react-i18next';
import Icon from './Icon';
import { SUPPORTED_LANGUAGES } from '../../i18n';
import { useMetaGrey } from '../../theme/metaGrey';
import DontTranslateLink from './DontTranslateLink';

interface TranslateButtonProps {
  isTranslated: boolean;
  isLoading: boolean;
  detectedLanguage?: string | null;
  onTranslate: () => void;
  onShowOriginal: () => void;
  /** Render inline (in metadata row) vs standalone line */
  inline?: boolean;
  showTranslateLabel?: boolean;
  /**
   * Comments and chat lines: no Translate button on the row. Translate lives
   * in the long-press menu, so the row only says what happened — Translating…
   * while it runs, Show original once it has.
   */
  statusOnly?: boolean;
  /**
   * With statusOnly: the text is in another language than the reader's, so a
   * small "Translate" sits under it anyway (comment replies).
   */
  offer?: boolean;
  /** The language as far as it is known, for "Don't translate <language>". */
  textLang?: string | null;
}

/** What a long-press menu needs to offer Translate / Show original for one row. */
export interface TranslateToggle {
  isTranslated: boolean;
  toggle: () => void;
}

/** Backend hands back an ISO code; the reader needs the name of the language. */
const LANGUAGE_NAMES: Record<string, string> = Object.fromEntries(
  SUPPORTED_LANGUAGES.map((l) => [l.code, l.name]),
);

const ROW_STYLE = { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 4 };
const STANDALONE_STYLE = { ...ROW_STYLE, paddingVertical: 6 };

const TranslateButtonComponent: React.FC<TranslateButtonProps> = ({
  isTranslated,
  isLoading,
  detectedLanguage,
  onTranslate,
  onShowOriginal,
  inline = false,
  showTranslateLabel = false,
  statusOnly = false,
  offer = false,
  textLang,
}) => {
  const { t } = useI18n();
  // Same grey as the time and view count it sits beside.
  const grey = useMetaGrey();
  const style = inline ? ROW_STYLE : STANDALONE_STYLE;

  // "und" is the backend's way of saying it could not tell.
  const sourceLangName =
    detectedLanguage && !['und', 'auto', 'unknown'].includes(detectedLanguage)
      ? LANGUAGE_NAMES[detectedLanguage]
      : undefined;

  if (isLoading) {
    return (
      <View style={style}>
        <Icon name="Loader" size={12} color={grey} />
        <Text style={{ fontSize: 12, color: grey }}>{t('common.translating')}</Text>
      </View>
    );
  }

  if (isTranslated) {
    return (
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 12 }}>
      <TouchableOpacity
        onPress={onShowOriginal}
        accessibilityRole="button"
        activeOpacity={0.7}
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
        style={style}
      >
        <Icon name="RotateCcw" size={12} color={grey} />
        <Text style={{ fontSize: 12, color: grey }}>{t('common.showOriginal')}</Text>
      </TouchableOpacity>
      <DontTranslateLink lang={textLang ?? detectedLanguage} color={grey} style={inline ? undefined : { paddingVertical: 6 }} />
      </View>
    );
  }

  if (statusOnly && !offer) return null;

  return (
    <TouchableOpacity
      onPress={onTranslate}
      activeOpacity={0.7}
      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
      style={style}
      accessibilityRole="button"
      accessibilityLabel={t('common.translate')}
    >
      <Icon name="Languages" size={offer ? 12 : 16} color={grey} />
      {/* Back on the original after "show original": name the language it is
          in, so the control reads as an offer rather than a mystery. */}
      {showTranslateLabel || offer || sourceLangName ? (
        <Text style={{ fontSize: 12, color: grey }}>{showTranslateLabel || offer ? t('common.translate') : sourceLangName}</Text>
      ) : null}
    </TouchableOpacity>
  );
};

export const TranslateButton = memo(TranslateButtonComponent);
export default TranslateButton;
