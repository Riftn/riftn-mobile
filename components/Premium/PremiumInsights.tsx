import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { useUser } from "../../context/AuthContext";
import { formatCount } from "../../libs/format-count";
import { getAvatarUrl } from "../../libs/misc";
import { personName } from "../../libs/person-name";
import { getPremiumInsights, type PremiumPerson } from "../../services/premium.service";
import PersonAvatar from "../common/PersonAvatar";
import { PageSection } from "../page/PageKit";

function PersonRow({ person, detail }: { person: PremiumPerson; detail: string }) {
  const name = personName(person);
  return (
    <View style={s.person}>
      <PersonAvatar person={person} uri={person.avatarImageUrl ? getAvatarUrl(person.avatarImageUrl) : undefined} size={36} radius={8} name={name} />
      <View style={s.who}>
        <Text numberOfLines={1} style={s.name}>{name}</Text>
        <Text numberOfLines={1} style={s.sub}>{detail}</Text>
      </View>
    </View>
  );
}

/** Who opened your profile, and the followers who do the most with your posts. */
export function PremiumInsights() {
  const { t, i18n } = useTranslation();
  const user = useUser();
  const address = (user?.walletAddress || user?.address)?.toLowerCase();
  const { data } = useQuery({
    queryKey: ["premium-insights", address ?? null], queryFn: getPremiumInsights, enabled: !!address, staleTime: 5 * 60_000, retry: 1,
  });
  if (!data) return null;
  const { visitors, engagers } = data;
  const period = <Text style={s.sub}>{t("premiumPlan.lastDays", { days: data.period })}</Text>;
  const most = Math.max(1, ...visitors.days.map((d) => d.visitors));

  return (
    <>
      <PageSection title={t("premiumPlan.visitors")} action={period}>
        <Text style={s.total}>{formatCount(visitors.total)}</Text>
        <View style={s.bars} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {visitors.days.map((d) => (
            <View key={d.date} style={[s.bar, { height: `${Math.max(3, (d.visitors / most) * 100)}%`, opacity: d.visitors ? 0.9 : 0.15 }]} />
          ))}
        </View>
        {visitors.people.map((p) => (
          <PersonRow key={p.address} person={p} detail={new Date(p.lastAt).toLocaleDateString(i18n.language, { day: "numeric", month: "short" })} />
        ))}
        <Text style={[s.sub, { marginTop: 10 }]}>{t("premiumPlan.visitorsNote")}</Text>
      </PageSection>
      <PageSection title={t("premiumPlan.engagers")} action={period}>
        {engagers.length ? engagers.map((p) => {
          const parts: [string, number][] = [
            [t("earningsInsights.tips"), p.tips],
            [t("earningsInsights.unlocks"), p.unlocks],
            [t("earningsInsights.reposts"), p.reposts],
            [t("earningsInsights.comments"), p.comments],
            [t("earningsInsights.likes"), p.likes],
          ];
          return <PersonRow key={p.address} person={p} detail={parts.filter(([, n]) => n > 0).map(([label, n]) => `${label}: ${formatCount(n)}`).join(" · ")} />;
        }) : <Text style={s.sub}>{t("premiumPlan.engagersEmpty")}</Text>}
      </PageSection>
    </>
  );
}

const s = StyleSheet.create({
  total: { color: "#FFFFFF", fontSize: 28, fontWeight: "800" },
  bars: { flexDirection: "row", alignItems: "flex-end", gap: 3, height: 72, marginTop: 10, marginBottom: 10 },
  bar: { flex: 1, borderRadius: 2, backgroundColor: "#FFFFFF" },
  person: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 8 },
  who: { flex: 1, minWidth: 0 },
  name: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  sub: { color: "#A1A1AA", fontSize: 13, lineHeight: 18 },
});
