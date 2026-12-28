import { useTranslation as _useCopy } from 'react-i18next';
import React, { useState, useRef, useEffect } from "react";
import { View, Text, TextInput, Keyboard } from "react-native";
import { AuthButton, AuthField, AuthTextButton, authText } from "./AuthControls";
import { useTranslation } from "react-i18next";

function loginCodeDigits(value: string, previous = "") {
  const digits = value
    .replace(/[٠-٩]/g, (digit) => String("٠١٢٣٤٥٦٧٨٩".indexOf(digit)))
    .replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))
    .replace(/\D/g, "");
  // Android reports the whole field when a complete code is pasted at the end.
  if (previous && digits.startsWith(previous) && digits.length === previous.length + 6) {
    return digits.slice(previous.length);
  }
  return digits.slice(0, 6);
}

interface EmailCodeEntryProps {
  email: string;
  onSubmit: (code: string) => void;
  onBack: () => void;
  onResend: () => void;
  /** When a new code may be sent (ms). Until then Resend counts down. */
  resendAt?: number;
  /** Changes only when a replacement code was actually sent. */
  codeRevision?: number;
  replaceOnPaste?: boolean;
  /** False while something else on the step still wants an answer: Verify stays the last tap. */
  checksItself?: boolean;
  /** A plain note under the field, e.g. "we already sent a code". */
  notice?: string | null;
  loading?: boolean;
  disabled?: boolean;
  onFieldExpand?: (node: View | null) => void;
}

const EmailCodeEntry: React.FC<EmailCodeEntryProps> = ({
  email,
  onSubmit,
  onBack,
  onResend,
  resendAt = 0,
  codeRevision = 0,
  replaceOnPaste = false,
  checksItself = true,
  notice,
  loading,
  disabled,
  onFieldExpand,
}) => {
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  const [code, setCode] = useState("");
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    setCode("");
    inputRef.current?.focus();
  }, [codeRevision, email]);

  const [now, setNow] = useState(() => Date.now());
  const resendIn = Math.max(0, Math.ceil((resendAt - now) / 1000));
  const counting = resendIn > 0;
  useEffect(() => {
    setNow(Date.now());
  }, [resendAt]);
  useEffect(() => {
    if (!counting) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [counting]);

  const handleSubmit = (entered = code) => {
    if (entered.length < 6 || loading || disabled) return;
    // Whatever comes next (the profile, a wallet sheet, account recovery)
    // covers this field. A keyboard left open for it behind a sheet is
    // fought over by the two windows, and the sheet jumps with every swap.
    Keyboard.dismiss();
    onSubmit(entered);
  };

  // The sixth digit is the answer: typed, pasted or filled in by the phone,
  // it is checked without a second tap. After a wrong code the field keeps it,
  // so only a changed code is sent again.
  const handleChange = (value: string) => {
    const next = loginCodeDigits(value, replaceOnPaste ? code : "");
    setCode(next);
    if (checksItself && next.length === 6 && next !== code) handleSubmit(next);
  };

  return (
    <View style={{ width: "100%", gap: 12 }}>
      <Text style={[authText.body, { textAlign: "center" }]}>{_copy("copy.3892dc9387d3", { defaultValue: "Enter the code sent to" })}{"\n"}
        <Text style={authText.emphasis}>{email}</Text>
      </Text>

      <View ref={onFieldExpand} collapsable={false}>
        <AuthField
          ref={inputRef}
          icon="KeyRound"
          value={code}
          onChangeText={handleChange}
          placeholder={t("auth.sixDigitCode")}
          accessibilityLabel={t("auth.verificationCode")}
          editable={!loading && !disabled}
          keyboardType="number-pad"
          textContentType="oneTimeCode"
          autoComplete="one-time-code"
          autoFocus
          returnKeyType="go"
          onSubmitEditing={() => handleSubmit()}
          style={{ letterSpacing: 4 }}
        />
      </View>

      {notice ? (
        <Text style={[authText.body, { textAlign: "center" }]}>{notice}</Text>
      ) : null}

      <AuthButton
        variant="primary"
        label={t("auth.verify")}
        onPress={() => handleSubmit()}
        disabled={code.length < 6 || disabled}
        loading={loading}
      />

      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <AuthTextButton label={t("profile.back")} onPress={onBack} disabled={loading || disabled} align="start" />
        <AuthTextButton
          label={counting ? t("auth.resendCodeIn", { seconds: resendIn }) : t("auth.resendCode")}
          onPress={onResend}
          disabled={loading || disabled || counting}
          tone="default"
          align="end"
        />
      </View>

      <Text style={[authText.body, { textAlign: "center", opacity: 0.7, fontSize: 13 }]}>
        {t("auth.codeCanTakeAMinute")}
      </Text>
    </View>
  );
};

export default EmailCodeEntry;
