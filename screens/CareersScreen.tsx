/**
 * CareersScreen (riftn.com/jobs): every company with open jobs, Riftn first.
 * Each row opens that company's own "Careers at" screen, as on web.
 */
import React from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import Icon from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import { KitButton, PageSection } from "../components/page/PageKit";
import { CompanyLogo, InterviewNote, RIFTN_SLUG, Rows, VerifiedTick, careersStyles } from "../components/careers/CareersParts";
import { RIFTN_ROLES } from "../components/careers/RiftnRoles";
import { getCompanies, type Company } from "../services/careers.service";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackParamList } from "../navigation/types";

function CompanyRowButton({ company, title, subtitle, onPress }: { company: Company | "riftn"; title: string; subtitle: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${title}, ${subtitle}`} style={({ pressed }) => ({ opacity: pressed ? 0.75 : 1 })}>
      <View style={[careersStyles.row, { paddingHorizontal: 16, paddingVertical: 12 }]}>
        <CompanyLogo company={company} />
        <View style={{ flex: 1, gap: 2 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            <Text numberOfLines={1} style={[careersStyles.title, { flexShrink: 1 }]}>{title}</Text>
            <VerifiedTick />
          </View>
          <Text numberOfLines={1} style={careersStyles.muted}>{subtitle}</Text>
        </View>
        <Icon name="ChevronRight" size={20} color="#A1A1AA" />
      </View>
    </Pressable>
  );
}

export default function CareersScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { data: companies = [], isSuccess } = useQuery({ queryKey: ["careers", "companies"], queryFn: getCompanies, staleTime: 60_000, retry: 1 });
  const roles = (total: number) => t("careers.openRoles", { total });
  const open = (slug: string) => navigation.navigate(ScreenNames.CompanyCareers, { slug });

  return (
    <View className="bg-theme-background" style={careersStyles.root}>
      <ScreenHeader title={t("careers.pageTitle")} subtitle={t("careers.pageSubtitle")} icon="careers" />
      <ScrollView contentContainerStyle={[careersStyles.content, { paddingBottom: insets.bottom + 32 }]} showsVerticalScrollIndicator={false}>
        <PageSection flush>
          <Rows>
            <CompanyRowButton company="riftn" title={t("careers.title")} subtitle={roles(RIFTN_ROLES)} onPress={() => open(RIFTN_SLUG)} />
            {companies.map((company) => (
              <CompanyRowButton
                key={company.id}
                company={company}
                title={t("careers.careersAt", { company: company.name })}
                subtitle={`${company.domain} · ${roles(company.openRoles)}`}
                onPress={() => open(company.slug)}
              />
            ))}
          </Rows>
        </PageSection>
        <InterviewNote />
        {/* Only once the server can take a job. */}
        {isSuccess && (
          <PageSection>
            <Text style={careersStyles.title}>{t("careers.hiringTitle")}</Text>
            <Text style={[careersStyles.muted, { marginTop: 4, marginBottom: 12 }]}>{t("careers.hiringBody")}</Text>
            <KitButton label={t("careers.postJob")} onPress={() => navigation.navigate(ScreenNames.PostJob)} />
          </PageSection>
        )}
      </ScrollView>
    </View>
  );
}
