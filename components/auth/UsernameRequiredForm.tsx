import { useTranslation as _useCopy } from 'react-i18next';
import { useSurfaceDraft } from '../../hooks/useSurfaceDraft';
import React, { useState, useEffect, useRef } from 'react';
import { View, Text, ActivityIndicator, type ViewStyle } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AuthButton, AuthErrorNotice, AuthField, authColors, authText } from './AuthControls';
import { AuthService } from '../../services/auth.service';
import { getSignInDisplayName } from '../../services/auth/supabaseAuth.service';
import { isReservedUsername } from '../../libs/reserved-usernames';
import { toastSuccess } from '../../libs';
import { setAuthUser } from '../../libs/auth.utils';
import type { User } from '../../context/AuthContext';
import { useTranslation } from 'react-i18next';
import { errorLine } from '../../libs/friendly-error';

const statusRow: ViewStyle = { flexDirection: 'row', alignItems: 'center', gap: 6 };

interface Props {
  visible: boolean;
  provisionalUser: any; // includes authSignature
  onComplete: (finalUser: User) => void;
  // The only way out of this step: without it someone who did not want this
  // account was stuck.
  onSignOut: () => void;
}

export const UsernameRequiredForm: React.FC<Props> = ({ visible, provisionalUser, onComplete, onSignOut }) => {
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  const [username, setUsername] = useSurfaceDraft("components/auth/UsernameRequiredModal.tsx:username", '');
  const [displayName, setDisplayName] = useSurfaceDraft("components/auth/UsernameRequiredModal.tsx:displayName", '');
  const [checking, setChecking] = useState(false);
  const [available, setAvailable] = useState<boolean | null>(null);
  // Why a name is unavailable: too short, bad characters, taken, or the
  // lookup failed. It used to say "taken" for all four.
  const [availabilityMessage, setAvailabilityMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  // Errors render inside the sheet: on Android a toast is drawn under the
  // sheet's Dialog window, so a failed save used to look like nothing.
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!visible) {
      setUsername('');
      setDisplayName('');
      setAvailable(null);
      setChecking(false);
      setSubmitting(false);
      setError(null);
    }
  }, [visible, setDisplayName, setUsername]);

  // Start from the name Apple or Google already gave us. The field below is
  // uncontrolled, so a filled-in name remounts it to show.
  const [nameSeed, setNameSeed] = useState(0);
  const displayNameRef = useRef(displayName);
  displayNameRef.current = displayName;
  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void getSignInDisplayName().then((name) => {
      if (cancelled || !name || displayNameRef.current) return;
      setDisplayName(name);
      setNameSeed((seed) => seed + 1);
    });
    return () => { cancelled = true; };
  }, [visible]);

  useEffect(() => {
    const name = username.trim();
    setAvailable(null);
    setChecking(false);
    setAvailabilityMessage(null);
    if (!visible || !name) return;
    if (isReservedUsername(name)) {
      setAvailable(false);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setChecking(true);
      try {
        const res = await AuthService.checkUsernameAvailability(name);
        if (cancelled) return;
        setAvailable(res.available);
        setAvailabilityMessage(res.available ? null : res.message || null);
      } catch {
        if (cancelled) return;
        setAvailable(false);
        setAvailabilityMessage(`${t("common.somethingWentWrong")} ${t("common.tryAgain")}`);
      } finally {
        if (!cancelled) setChecking(false);
      }
    }, 450);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [username, visible, t]);

  const handleChange = (raw: string) => {
    // Same sanitising as SetProfileScreen: only letters, digits and underscore
    // can ever be valid, so drop the rest before the lookup.
    const text = raw.replace(/[^a-zA-Z0-9_]/g, "").toLowerCase();
    setUsername(text);
  };

  const handleDisplayNameChange = (text: string) => {
    setDisplayName(text);
  };

  // Optional, as on SetProfileScreen: left blank, the username stands in.
  const trimmedDisplayName = displayName.trim();
  const isDisplayNameValid =
    trimmedDisplayName.length === 0 || (trimmedDisplayName.length >= 2 && trimmedDisplayName.length <= 50);
  const disabled = !username.trim() || available !== true || checking || submitting || !isDisplayNameValid;

  const handleSubmit = async () => {
    if (disabled) return;
    setSubmitting(true);
    setError(null);
    const finalDisplayName = trimmedDisplayName || username.trim();
    try {
      await AuthService.updateProfile({ username: username.trim(), displayName: finalDisplayName });
      const finalUser: User = { ...provisionalUser, username: username.trim(), displayName: finalDisplayName };
  // token already stored during initial sign in
      await setAuthUser(finalUser);
      toastSuccess(_copy("copy.c9a2d61de5a7", { defaultValue: "Username set" }));
      onComplete(finalUser);
    } catch (e: any) {
      setError(errorLine(e, _copy("copy.5ee871244ed8", { defaultValue: "Failed to set username" })));
    } finally {
      setSubmitting(false);
    }
  };

  return (
      <View style={{ padding: 24 }}>
        <Text style={authText.modalTitle}>{t("setProfile.title")}</Text>
        <Text style={[authText.body, { marginTop: 8, marginBottom: 20 }]}>
          {t("auth.chooseUsernameBody")}
        </Text>
        {/* Uncontrolled: passing `value` back causes char duplication on Android
            when re-renders (BlurView) lag behind fast typing */}
        <AuthField
          defaultValue={username}
          onChangeText={handleChange}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder={t("settings.username")}
          accessibilityLabel={t("settings.username")}
        />
        <View style={{ marginTop: 8, minHeight: 32 }}>
          {checking && (
            <View style={statusRow}>
              <ActivityIndicator size="small" color={authColors.subtle} />
              <Text style={authText.caption}>{t("auth.checkingAvailability")}</Text>
            </View>
          )}
          {!checking && available === true && username.length > 0 && (
            <View style={statusRow}>
              <Ionicons name="checkmark-circle" size={14} color={authColors.label} />
              <Text style={[authText.caption, { color: authColors.label }]}>
                {t("profile.usernameAvailable")}
              </Text>
            </View>
          )}
          {!checking && available === false && username.length > 0 && (
            <View style={statusRow}>
              <Ionicons name="close-circle" size={14} color={authColors.danger} />
              <Text style={[authText.caption, { color: authColors.danger }]}>
                {availabilityMessage && availabilityMessage !== 'Username taken'
                  ? availabilityMessage
                  : t("auth.usernameTakenHint")}
              </Text>
            </View>
          )}
          {available === null && !checking && username.length === 0 && (
            <Text style={authText.caption}>{t("setProfile.usernameHint")}</Text>
          )}
        </View>

        <AuthField
          key={nameSeed}
          defaultValue={displayName}
          onChangeText={handleDisplayNameChange}
          autoCapitalize="words"
          autoCorrect={false}
          placeholder={t("setProfile.displayNamePlaceholder")}
          accessibilityLabel={t("setProfile.displayNamePlaceholder")}
          containerStyle={{ marginTop: 16 }}
        />
        <View style={{ marginTop: 8, minHeight: 20 }}>
          {!isDisplayNameValid && displayName.length > 0 && (
            <Text style={[authText.caption, { color: authColors.danger }]}>
              {t("auth.displayNameLength")}
            </Text>
          )}
          {displayName.length === 0 && (
            <Text style={authText.caption}>{t("setProfile.displayNameHint")}</Text>
          )}
        </View>

        <AuthErrorNotice message={error} style={{ marginBottom: 12 }} />
        <AuthButton
          variant="primary"
          label={t("loginModal.continue")}
          onPress={handleSubmit}
          disabled={disabled}
          loading={submitting}
          style={{ marginTop: 16 }}
        />
        <AuthButton
          variant="ghost"
          size="compact"
          label={t("setProfile.cancelSignOut")}
          onPress={onSignOut}
          disabled={submitting}
          style={{ marginTop: 8, alignSelf: "center" }}
        />
      </View>
  );
};
