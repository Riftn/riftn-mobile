import { useEffect, useState } from "react";
import { Text, TextInput, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { useUser, useAuthActions } from "../../context/AuthContext";
import { AuthService } from "../../services/auth.service";
import { getAccountProfile } from "../../services/user.service";
import { useAppTheme } from "../../context/ThemeContext";
import { toastError } from "../../libs/toast";
import { AUTO_SAVE_TYPING_MS, useAutoSave } from "../../hooks/useAutoSave";
import AutoSaveStatus from "../ui/AutoSaveStatus";
import { SettingsFieldLabel, SettingsInfoRow } from "../Settings/SettingsPrimitives";
import {
  BUSINESS_CATEGORIES,
  CREATOR_CATEGORIES,
  isValidContactEmail,
  readAccountCategory,
  readAccountType,
  readContactEmail,
  type AccountType,
} from "../../libs/account-type";

const TYPES: { id: AccountType; icon: string }[] = [
  { id: "personal", icon: "User" },
  { id: "creator", icon: "Star" },
  { id: "business", icon: "Briefcase" },
];

/**
 * Edit profile > Account type: Personal, Creator or Business, a category under
 * the name, and (Business) a public contact email (`settingsRow`: headed like the other
 * rows in Settings). Saves on its own, merged
 * into the freshly read `customs` (the API replaces the blob wholesale).
 */
export default function AccountTypeSection({ settingsRow }: { settingsRow?: boolean } = {}) {
  const { t } = useTranslation();
  const user = useUser();
  const { colors } = useAppTheme();
  const { patchUser } = useAuthActions();
  const stored = (user?.customs ?? {}) as Record<string, unknown>;
  const [type, setType] = useState<AccountType>(readAccountType(stored));
  const [category, setCategory] = useState<string | null>(readAccountCategory(stored));
  const [email, setEmail] = useState(readContactEmail(stored) ?? "");

  useEffect(() => {
    setType(readAccountType(stored));
    setCategory(readAccountCategory(stored));
    setEmail(readContactEmail(stored) ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.address]);

  const dirty =
    type !== readAccountType(stored) ||
    category !== readAccountCategory(stored) ||
    (type === "business" && email.trim() !== (readContactEmail(stored) ?? ""));
  const categories: readonly string[] = type === "creator" ? CREATOR_CATEGORIES : type === "business" ? BUSINESS_CATEGORIES : [];
  const emailOk = isValidContactEmail(email);

  const onlyEmail = type === readAccountType(stored) && category === readAccountCategory(stored);

  // Saves on its own like the rest of Edit profile: a pick goes at once, the
  // contact email after typing stops, so going Back never loses it.
  const save = async (): Promise<boolean> => {
    if (!user?.address || !emailOk) return false;
    try {
      const account = await getAccountProfile(user.address);
      const base = ((account?.customs ?? stored) || {}) as Record<string, unknown>;
      const next: Record<string, string | number | boolean> = {};
      for (const [key, value] of Object.entries(base)) {
        if (["accountType", "accountCategory", "contactEmail"].includes(key)) continue;
        if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") next[key] = value;
      }
      if (type !== "personal") next.accountType = type;
      if (type !== "personal" && category) next.accountCategory = category;
      if (type === "business" && email.trim()) next.contactEmail = email.trim();
      await AuthService.updateProfile({ customs: JSON.stringify(next) });
      await patchUser({ customs: next } as any);
      return true;
    } catch {
      toastError(t("accountType.saveFailed"));
      return false;
    }
  };
  const autoSave = useAutoSave({
    pendingKey: dirty && emailOk ? JSON.stringify([type, category, type === "business" ? email.trim() : ""]) : null,
    delay: onlyEmail ? AUTO_SAVE_TYPING_MS : 0,
    save,
  });

  const status = <AutoSaveStatus status={autoSave.status} onRetry={autoSave.retry} align="flex-start" />;
  const body = (
    <View className={settingsRow ? "px-4 pt-1 pb-2" : undefined} style={{ gap: 10 }}>
      <View style={{ flexDirection: "row", gap: 8 }} accessibilityRole="radiogroup">
        {TYPES.map(({ id, icon }) => {
          const on = type === id;
          return (
            <TouchableOpacity
              key={id}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              activeOpacity={0.8}
              onPress={() => { if (id !== type) setCategory(null); setType(id); }}
              style={{ flex: 1 }}
            >
              <View
                style={{
                  minHeight: 44,
                  flexDirection: "row",
                  borderRadius: 10,
                  borderWidth: 1,
                  borderColor: on ? colors.foreground : colors.border,
                  backgroundColor: on ? colors.muted : "transparent",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: 6,
                }}
              >
                <Icon name={icon as any} size={16} color={on ? colors.foreground : colors.mutedForeground} />
                <Text style={{ color: on ? colors.foreground : colors.mutedForeground, fontSize: 13, fontWeight: "500" }}>
                  {t(`accountType.type.${id}`)}
                </Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
      {categories.length > 0 && (
        <View style={{ gap: 6 }}>
          <Text className="text-neutral-400 text-xs font-medium">{t("accountType.category")}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            {categories.map((id) => {
              const on = category === id;
              return (
                <TouchableOpacity
                  key={id}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  activeOpacity={0.8}
                  onPress={() => setCategory(on ? null : id)}
                >
                  <View
                    style={{
                      minHeight: 36,
                      paddingHorizontal: 12,
                      borderRadius: 8,
                      borderWidth: 1,
                      borderColor: on ? colors.foreground : colors.border,
                      backgroundColor: on ? colors.muted : "transparent",
                      justifyContent: "center",
                    }}
                  >
                    <Text style={{ color: on ? colors.foreground : colors.mutedForeground, fontSize: 13 }}>{t(`accountType.cat.${id}`)}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}
      {type === "business" && (
        <View style={{ gap: 6 }}>
          <Text className="text-neutral-400 text-xs font-medium">{t("accountType.contactEmail")}</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            placeholder={t("accountType.contactEmailPlaceholder")}
            placeholderTextColor={colors.mutedForeground}
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
            className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white text-sm"
          />
          {!emailOk && <Text style={{ color: "#F87171", fontSize: 12 }}>{t("accountType.badEmail")}</Text>}
        </View>
      )}
    </View>
  );
  return settingsRow ? (
    <View>
      <SettingsInfoRow icon="Briefcase" label={t("accountType.title")} info={t("accountType.hint")} right={status} />
      {body}
    </View>
  ) : (
    <View className="mt-2">
      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
        <SettingsFieldLabel label={t("accountType.title")} info={t("accountType.hint")} />
        {status}
      </View>
      {body}
    </View>
  );
}
