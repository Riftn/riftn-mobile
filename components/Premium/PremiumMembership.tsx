import React, { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import { usePremium } from "../../hooks/usePremium";
import { PREMIUM_PLANS } from "../../libs/premium-plans";
import { addPremiumSeat, cancelPremium, leavePremiumSeat, removePremiumSeat, subscribePremium, type PremiumMe } from "../../services/premium.service";
import { NameBadgePicker } from "./NameBadgePicker";
import { PersonName } from "../common/PersonName";
import { DhbCoin } from "../common/DhbCoin";
import { KitButton, PageSection } from "../page/PageKit";
import Icon from "../ui/Icon";

/** The plan someone is on: when it renews, how to stop it, and who shares it. */
export function PremiumMembership({ me }: { me: PremiumMe }) {
  const { t, i18n } = useTranslation();
  const { change, onSale } = usePremium();
  const [stopping, setStopping] = useState(false);
  const [who, setWho] = useState("");
  if (!me.plan) return null;
  const { paid, seats } = me;
  const busy = change.isPending;
  const date = paid ? new Date(paid.paidUntil).toLocaleDateString(i18n.language, { day: "numeric", month: "long" }) : "";

  const line = () => {
    if (me.source === "seat") return <>{t("premiumPlan.fromSeat")} <PersonName address={me.owner} /></>;
    if (me.source === "staking") return t("premiumPlan.fromBadge");
    if (paid?.status === "grace") return t("premiumPlan.grace");
    if (paid?.cancelAtEnd) return t("premiumPlan.endsOn", { date });
    if (paid?.nextPlan) return t("premiumPlan.switchesOn", { plan: PREMIUM_PLANS[paid.nextPlan].name, date });
    return t("premiumPlan.renewsOn", { date });
  };
  const add = () => {
    if (who.trim()) change.mutate(() => addPremiumSeat(who.trim()), { onSuccess: () => setWho("") });
  };

  return (
    <PageSection>
      <View style={s.head}>
        <Text style={s.name}>{PREMIUM_PLANS[me.plan].name}</Text>
        <View style={s.balance}>
          <DhbCoin size={16} />
          <Text style={s.balanceText}>{Number(me.balance).toLocaleString(undefined, { maximumFractionDigits: 3 })}</Text>
        </View>
      </View>
      <Text style={s.sub}>{line()}</Text>

      {me.source === "seat" ? (
        <KitButton style={s.action} variant="quiet" disabled={busy} onPress={() => change.mutate(leavePremiumSeat)} label={t("premiumPlan.leave")} />
      ) : null}
      {!paid ? null : paid.cancelAtEnd || paid.nextPlan ? (
        onSale ? <KitButton style={s.action} disabled={busy} onPress={() => change.mutate(() => subscribePremium(paid.plan))} label={t("premiumPlan.keep", { plan: PREMIUM_PLANS[paid.plan].name })} /> : null
      ) : stopping ? (
        <View style={s.stop}>
          <Text style={s.sub}>{paid.status === "grace" ? t("premiumPlan.stopNow") : t("premiumPlan.stopLater", { date })}</Text>
          <View style={s.row}>
            <KitButton style={s.grow} fit variant="quiet" disabled={busy} onPress={() => change.mutate(cancelPremium, { onSettled: () => setStopping(false) })} label={t("premiumPlan.stopConfirm")} />
            <KitButton style={s.grow} fit disabled={busy} onPress={() => setStopping(false)} label={t("premiumPlan.stopBack")} />
          </View>
        </View>
      ) : (
        <KitButton style={s.action} variant="quiet" onPress={() => setStopping(true)} label={t("premiumPlan.cancel")} />
      )}

      <NameBadgePicker style={s.picker} />

      {seats.limit > 0 ? (
        <View style={s.seats}>
          <View style={s.head}>
            <Text style={s.seatsTitle}>{t("premiumPlan.people")}</Text>
            <Text style={s.sub}>{seats.people.length} / {seats.limit}</Text>
          </View>
          {seats.people.map((person) => (
            <View key={person.address} style={s.person}>
              <Text numberOfLines={1} style={s.personName}><PersonName address={person.address} person={person} /></Text>
              <Pressable accessibilityRole="button" accessibilityLabel={t("premiumPlan.removePerson")} disabled={busy} onPress={() => change.mutate(() => removePremiumSeat(person.address))} style={s.remove}>
                <Icon name="X" size={16} color="#A1A1AA" />
              </Pressable>
            </View>
          ))}
          {seats.people.length < seats.limit ? (
            <View style={s.row}>
              <TextInput
                value={who} onChangeText={setWho} onSubmitEditing={add} placeholder="@username" placeholderTextColor="#A1A1AA"
                accessibilityLabel="@username" autoCapitalize="none" autoCorrect={false} style={s.input}
              />
              <KitButton disabled={busy || !who.trim()} onPress={add} label={t("premiumPlan.addPerson")} />
            </View>
          ) : null}
        </View>
      ) : null}
    </PageSection>
  );
}

const s = StyleSheet.create({
  head: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  name: { color: "#FFFFFF", fontSize: 17, fontWeight: "700", flexShrink: 1 },
  balance: { flexDirection: "row", alignItems: "center", gap: 6 },
  balanceText: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  sub: { color: "#A1A1AA", fontSize: 13, lineHeight: 18, marginTop: 2 },
  action: { marginTop: 14, alignSelf: "flex-start" },
  stop: { marginTop: 14, gap: 12 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  grow: { flex: 1 },
  seats: { marginTop: 16, paddingTop: 14, gap: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: "rgba(255,255,255,0.14)" },
  picker: { marginTop: 16 },
  seatsTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  person: { flexDirection: "row", alignItems: "center", gap: 12 },
  personName: { flex: 1, color: "#FFFFFF", fontSize: 14 },
  remove: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  input: { flex: 1, minWidth: 0, height: 42, borderRadius: 10, paddingHorizontal: 12, color: "#FFFFFF", fontSize: 15, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)" },
});
