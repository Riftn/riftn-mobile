import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import Avatar from "../common/Avatar";
import CustomSwitch from "../ui/CustomSwitch";
import Dropdown from "../ui/Dropdown";
import { useUser } from "../../context/AuthContext";
import { formatCount } from "../../libs/format-count";
import { getAvatarUrl } from "../../libs/misc";
import { personName, personUsername } from "../../libs/person-name";
import { PERMISSIONS, TOKEN_LIMITS } from "../../services/connector.service";

const LINE = { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.12)" };

/** One switch for each thing an app may do. */
export function PermissionSwitches({ offered, on, onChange, disabled }: { offered: string[]; on: string[]; onChange: (next: string[]) => void; disabled?: boolean }) {
  const { t } = useTranslation();
  return (
    <View>
      {PERMISSIONS.filter(({ scope }) => offered.includes(scope)).map(({ scope, title, about }) => (
        <View key={scope} style={[styles.permission, LINE]}>
          <View style={styles.fill}>
            <Text style={styles.name}>{t(title)}</Text>
            <Text style={styles.small}>{t(about)}</Text>
          </View>
          <CustomSwitch
            value={on.includes(scope)}
            disabled={disabled}
            accessibilityLabel={t(title)}
            onValueChange={(checked) => onChange(checked ? [...on, scope] : on.filter((item) => item !== scope))}
          />
        </View>
      ))}
    </View>
  );
}

/** How much an app may spend in a day before Riftn asks. */
export function TokenLimit({ value, limits = TOKEN_LIMITS, onChange, disabled }: { value: number; limits?: number[]; onChange: (tokens: number) => void; disabled?: boolean }) {
  const { t, i18n } = useTranslation();
  const dollars = (tokens: number) => new Intl.NumberFormat(i18n.language.replace("_", "-"), { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(tokens / 1000);
  return (
    <Dropdown
      compact
      disabled={disabled}
      value={String(value)}
      onChange={(next) => onChange(Number(next))}
      options={limits.map((tokens) => ({
        value: String(tokens),
        label: tokens === 0
          ? t("accountConnect.limitAsk")
          : t("accountConnect.limitUpTo", { tokens: formatCount(tokens), dollars: dollars(tokens) }),
      }))}
    />
  );
}

/** The account an app is about to use. Shows a name, never a wallet address. */
export function SignedInAs() {
  const { t } = useTranslation();
  const user = useUser();
  const name = personName(user, t("accountConnect.yourAccount"));
  const username = personUsername(user);
  return (
    <View style={styles.account}>
      <Avatar uri={getAvatarUrl(user?.avatarImageUrl || user?.avatarUrl)} name={name} size={40} />
      <View style={styles.fill}>
        <Text numberOfLines={1} style={styles.name}>{name}</Text>
        {username ? <Text numberOfLines={1} style={styles.small}>@{username}</Text> : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  permission: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 60, paddingVertical: 10 },
  account: { flexDirection: "row", alignItems: "center", gap: 12 },
  name: { color: "#FFFFFF", fontSize: 14, lineHeight: 19, fontWeight: "600" },
  small: { color: "#A1A1AA", fontSize: 13, lineHeight: 18, marginTop: 1 },
});
