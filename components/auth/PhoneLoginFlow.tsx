import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import React, { useState, useRef, useEffect, useCallback } from "react";
import { View, Text, TextInput, StyleSheet } from "react-native";
import { AuthButton, AuthField, authColors, authText } from "./AuthControls";
import { useTranslation } from "react-i18next";
import {
  isValidNationalDigits,
  phoneEntryHint,
  toE164,
  toNationalDigits,
} from "../../libs/phone-number";

interface PhoneLoginFlowProps {
  onSubmit: (phone: string) => void;
  loading?: boolean;
  disabled?: boolean;
  /**
   * Called with this row's view once it has expanded, so the host screen can
   * scroll it clear of the keyboard. The field is the fourth row of the
   * provider stack with three more sections under it, so on most handsets it
   * opens underneath the keyboard that its own autoFocus just raised.
   */
  onExpand?: (node: View | null) => void;
  /** Render the field already open (opened from the round Phone button). */
  startOpen?: boolean;
}

const PhoneLoginFlow: React.FC<PhoneLoginFlowProps> = ({
  onSubmit,
  loading,
  disabled,
  onExpand,
  startOpen,
}) => {
  const { t } = useTranslation();
  const [showInput, setShowInput] = useState(!!startOpen);
  // Digits only — the "+" is painted by the field, never typed. The raw text is
  // kept alongside them because the hint needs it: a pasted national number
  // reduces to digits that are perfectly valid for some other country, and only
  // the separators-without-a-"+" shape in the raw text gives that away.
  const [digits, setDigits] = useSurfaceDraft("components/auth/PhoneLoginFlow.tsx:digits", "");
  const [raw, setRaw] = useSurfaceDraft("components/auth/PhoneLoginFlow.tsx:raw", "");
  const inputRef = useRef<TextInput>(null);
  const containerRef = useRef<View>(null);

  useEffect(() => {
    if (showInput && inputRef.current) {
      inputRef.current.focus();
    }
  }, [showInput]);

  const isValid = isValidNationalDigits(digits);
  const hint = phoneEntryHint(raw, digits);

  const handleChange = useCallback((text: string) => {
    setRaw(text);
    setDigits(toNationalDigits(text));
  }, [setDigits, setRaw]);

  const handleSubmit = useCallback(() => {
    if (isValid && !loading && !disabled) onSubmit(toE164(digits));
  }, [isValid, loading, disabled, digits, onSubmit]);

  // Registered on FOCUS, not on layout. onLayout fires on every layout pass an
  // open row sees — including every keyboard show/hide, since the host's
  // KeyboardAvoidingView resizes the ScrollView — so registering there let an
  // already-open phone row keep stealing the scroll target back from whichever
  // field the caret was actually in.
  const handleFocus = useCallback(() => {
    onExpand?.(containerRef.current);
  }, [onExpand]);

  // Unregister so a keyboard raised by something else (an unrelated modal over
  // the sign-in list) doesn't re-measure and scroll this row underneath it.
  useEffect(() => () => onExpand?.(null), [onExpand]);

  if (!showInput) {
    return (
      <AuthButton
        icon="Phone"
        label={t("auth.continueWithPhone")}
        onPress={() => setShowInput(true)}
        disabled={disabled}
        loading={loading}
      />
    );
  }

  return (
    <View ref={containerRef} style={{ gap: 12 }}>
      <AuthField
        ref={inputRef}
        icon="Phone"
        onFocus={handleFocus}
        value={digits}
        onChangeText={handleChange}
        placeholder="1 415 555 2671"
        accessibilityLabel={t("auth.phoneNumberA11y")}
        accessibilityHint={t("auth.phoneNumberHint")}
        editable={!loading && !disabled}
        // `inputMode` is the prop the New Architecture actually reads;
        // `keyboardType` is kept for the old renderer and for iOS, where
        // "phone-pad" is the only one of the two that suppresses the letter
        // keys. Between them the field raises a dial pad on every target.
        inputMode="tel"
        keyboardType="phone-pad"
        textContentType="telephoneNumber"
        autoComplete="tel"
        // Deliberately NO maxLength. It is enforced natively against the RAW
        // text before onChangeText ever runs, so a 15-cap would clip an
        // autofilled "+1 (415) 555-2671" down to "+1 (415) 555-26" and hand us
        // a shorter number that still passes validation. The digit ceiling is
        // enforced by isValidNationalDigits instead, where over-length FAILS
        // rather than being trimmed into somebody else's number.
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        returnKeyType="go"
        onSubmitEditing={handleSubmit}
        // The "+" reads as part of the value rather than as decoration: same
        // colour and size as the digits, immediately ahead of the caret. It is
        // unselectable, so it cannot be backspaced away and cannot be doubled
        // by a paste that already carries one.
        prefix={<Text style={styles.prefix}>+</Text>}
        style={styles.input}
      />
      {!!hint && (
        <Text style={styles.hint} accessibilityLiveRegion="polite">
          {t(hint.key, hint.values)}
        </Text>
      )}
      <AuthButton
        variant="primary"
        label={t("loginModal.sendCode")}
        onPress={handleSubmit}
        disabled={!isValid || disabled}
        loading={loading}
        accessibilityLabel={t("auth.sendCodeA11y")}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  input: {
    // Matches AuthField's own 16pt input text, so the "+" prefix and the
    // digits sit on one baseline.
    fontSize: 16,
  },
  prefix: {
    fontSize: 16,
    color: authColors.label,
    marginRight: 2,
  },
  hint: {
    color: authColors.muted,
    fontSize: 12,
    lineHeight: 17,
    marginTop: -4,
  },
});

export default PhoneLoginFlow;
