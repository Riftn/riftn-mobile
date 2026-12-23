/**
 * CareersScreen (riftn.com/jobs): Riftn's own jobs in the large picture, then
 * every company that is hiring. Each opens its own "Careers at" screen, as on web.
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
import { KitButton } from "../components/page/PageKit";
import { SHOW_TILE_WIDE, ShowHero, ShowHeroButton, ShowHeroText, ShowHeroTitle, ShowLine, ShowShelf, ShowTile } from "../components/page/Showroom";
import { CompanyCover, CompanyLogo, InterviewInfo, RIFTN_SLUG, VerifiedTick, careersStyles } from "../components/careers/CareersParts";
import { RIFTN_ROLES } from "../components/careers/RiftnRoles";
import { KeepDarkScope } from "../libs/jsx/tone";
import { getCompanies } from "../services/careers.service";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackParamList } from "../navigation/types";

export default function CareersScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { data: companies = [], isSuccess } = useQuery({ queryKey: ["careers", "companies"], queryFn: getCompanies, staleTime: 60_000, retry: 1 });
  const roles = (total: number) => t("careers.openRoles", { total });
  const open = (slug: string) => navigation.navigate(ScreenNames.CompanyCareers, { slug });

  return (
    <View className="bg-theme-background" style={careersStyles.root}>
      <ScreenHeader appearance="plain" title={t("careers.pageTitle")} icon="careers"
        rightContent={isSuccess ? (
          <Pressable onPress={() => navigation.navigate(ScreenNames.PostJob)} hitSlop={4} accessibilityRole="button" accessibilityLabel={t("careers.postJob")}>
            <Icon name="Plus" size={22} color="#FFFFFF" />
          </Pressable>
        ) : undefined}
      />
      <ScrollView contentContainerStyle={{ gap: 20, paddingBottom: insets.bottom + 32 }} showsVerticalScrollIndicator={false}>
        <ShowHero
          label={t("careers.workAtRiftn")}
          slides={[{
            id: RIFTN_SLUG,
            cover: <CompanyCover slug={RIFTN_SLUG} />,
            content: (
              <>
                <CompanyLogo company="riftn" />
                <ShowHeroTitle>{t("careers.workAtRiftn")}</ShowHeroTitle>
                <ShowHeroText>{`${roles(RIFTN_ROLES)}. ${t("careers.interviewsOnVideo")}`}</ShowHeroText>
                <InterviewInfo>
                  <ShowHeroButton label={t("careers.seeRoles")} onPress={() => open(RIFTN_SLUG)} />
                </InterviewInfo>
              </>
            ),
          }]}
        />
        {companies.length ? (
          <ShowShelf title={t("careers.companiesHiring")}>
            {companies.map((company) => (
              <ShowTile
                key={company.id}
                wide
                width={SHOW_TILE_WIDE}
                label={`${company.name}, ${roles(company.openRoles)}`}
                onPress={() => open(company.slug)}
                art={<KeepDarkScope><CompanyCover slug={company.slug} /><View style={{ position: "absolute", left: 12, bottom: 12 }}><CompanyLogo company={company} /></View></KeepDarkScope>}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                  <Text numberOfLines={1} style={[careersStyles.title, { flexShrink: 1 }]}>{company.name}</Text>
                  <VerifiedTick />
                </View>
                <Text numberOfLines={1} style={careersStyles.muted}>{roles(company.openRoles)}</Text>
              </ShowTile>
            ))}
          </ShowShelf>
        ) : null}
        {/* Only once the server can take a job. */}
        {isSuccess ? (
          <ShowLine action={<KitButton variant="quiet" label={t("careers.postJob")} onPress={() => navigation.navigate(ScreenNames.PostJob)} />}>
            <Text style={careersStyles.title}>{t("careers.hiringLine")}</Text>
          </ShowLine>
        ) : null}
      </ScrollView>
    </View>
  );
}
