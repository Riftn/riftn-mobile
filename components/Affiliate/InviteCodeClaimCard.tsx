import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View, type StyleProp, type ViewStyle } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useTranslation } from "react-i18next";

import Icon from "../ui/Icon";
import { useAuth } from "../../context/AuthContext";
import { useAppTheme } from "../../context/ThemeContext";
import { claimInviteCode, hasInviter, type InviteClaimResult } from "../../libs/affiliate-attribution";
import { toastInfo, toastSuccess } from "../../libs/toast";

/** Typed codes are accepted during a member's first 7 days (checked on the server too). */
export const INVITE_CLAIM_WINDOW_MS = 7 * 86400_000;
const HIDDEN_KEY = "dehub-invite-claim-hidden";

export function inviteClaimOpen(createdAt: string | null | undefined, now = Date.now()): boolean {
  const created = Date.parse(createdAt ?? "");
  return Number.isFinite(created) && now - created < INVITE_CLAIM_WINDOW_MS;
}

/**
 * "Got an invite code?" for a new member with no inviter. The automatic link
 * capture misses people who opened the invite in a browser and installed the
 * app without it, or were signed up by a friend on another phone.
 */
export default function InviteCodeClaimCard({ style }: { style?: StyleProp<ViewStyle> }) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const { user, isSignedIn } = useAuth() as unknown as {
    user: { walletAddress?: string | null; address?: string | null; createdAt?: string | null } | null;
    isSignedIn: boolean;
  };
  const wallet = (isSignedIn ? user?.walletAddress || user?.address || null : null)?.toLowerCase() ?? null;
  const createdAt = user?.createdAt ?? null;
  const [eligible, setEligible] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setEligible(false);
    if (!wallet || !inviteClaimOpen(createdAt)) return;
    let live = true;
    void (async () => {
      const hidden = (await AsyncStorage.getItem(HIDDEN_KEY).catch(() => null))?.split(",") ?? [];
      if (hidden.includes(wallet)) return;
      const has = await hasInviter(wallet).catch(() => null);
      if (live) setEligible(has === false);
    })();
    return () => { live = false; };
  }, [wallet, createdAt]);

  if (!eligible || !wallet) return null;

  const messages: Record<Exclude<InviteClaimResult, "ok">, string> = {
    unknown_code: t("inviteClaim.unknown", "That code doesn't exist. Check it and try again."),
    account_too_old: t("inviteClaim.tooOld", "Invite codes can only be added in your first 7 days."),
    already_referred: t("inviteClaim.already", "You already have an inviter."),
    own_code: t("inviteClaim.own", "That's your own code."),
    failed: t("inviteClaim.failed", "Couldn't add the code. Try again."),
  };

  const hide = async () => {
    setEligible(false);
    const list = (await AsyncStorage.getItem(HIDDEN_KEY).catch(() => null))?.split(",") ?? [];
    await AsyncStorage.setItem(HIDDEN_KEY, [...list, wallet].slice(-10).join(",")).catch(() => undefined);
  };

  const submit = async () => {
    if (!code.trim() || busy) return;
    setBusy(true);
    setError(null);
    const result = await claimInviteCode(wallet, code).catch((): InviteClaimResult => "failed");
    setBusy(false);
    if (result === "ok") {
      toastSuccess(t("inviteClaim.done", "Done. Your inviter now gets the credit."));
      setEligible(false);
    } else if (result === "already_referred" || result === "account_too_old") {
      toastInfo(messages[result]);
      setEligible(false);
    } else {
      setError(messages[result]);
    }
  };

  const canSend = !!code.trim() && !busy;

  return (
    <View className="border border-white/10 bg-white/[0.03] p-4" style={[{ borderRadius: 16 }, style]}>
      <View className="flex-row items-start" style={{ gap: 8 }}>
        <View className="flex-1 min-w-0">
          <Text className="text-white text-sm font-semibold">{t("inviteClaim.title", "Got an invite code?")}</Text>
          <Text className="text-theme-neutrals-400 text-xs mt-1 leading-5">
            {t("inviteClaim.body", "If someone invited you, add their code or link so they get the credit. You can do this in your first 7 days.")}
          </Text>
        </View>
        <Pressable
          onPress={() => { void hide(); }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t("inviteClaim.hide", "Hide")}
          style={{ width: 32, height: 32, alignItems: "center", justifyContent: "center", marginTop: -6, marginRight: -6 }}
        >
          <Icon name="X" size={16} color={colors.neutrals[400]} />
        </Pressable>
      </View>
      <View className="flex-row mt-3" style={{ gap: 8 }}>
        <TextInput
          value={code}
          onChangeText={(value) => { setCode(value); setError(null); }}
          placeholder={t("inviteClaim.placeholder", "Code or invite link")}
          placeholderTextColor={colors.neutrals[500]}
          accessibilityLabel={t("inviteClaim.placeholder", "Code or invite link")}
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={200}
          returnKeyType="done"
          onSubmitEditing={() => { void submit(); }}
          className="flex-1 min-w-0 h-11 px-3 bg-white/5 border border-white/10 text-white text-[14px]"
          style={{ paddingVertical: 0, borderRadius: 12 }}
        />
        <Pressable
          onPress={() => { void submit(); }}
          disabled={!canSend}
          accessibilityRole="button"
          className="h-11 px-5 items-center justify-center"
          style={{ backgroundColor: "#FFFFFF", borderRadius: 12, opacity: canSend ? 1 : 0.5 }}
        >
          {busy
            ? <ActivityIndicator size="small" color="#09090B" />
            : <Text className="text-sm font-semibold" style={{ color: "#09090B" }}>{t("inviteClaim.add", "Add")}</Text>}
        </Pressable>
      </View>
      {error ? <Text accessibilityRole="alert" className="text-xs mt-2" style={{ color: "#F87171" }}>{error}</Text> : null}
    </View>
  );
}
