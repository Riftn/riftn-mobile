/** "Careers at [Company]" (riftn.com/careers/<company>): only that company's jobs. */
import React, { useState } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, Share, Text, View } from "react-native";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import Icon from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import { DeHubLoader } from "../components/DeHubLoader";
import { KitButton, PageEmpty } from "../components/page/PageKit";
import { ShowEmpty, ShowHero, ShowHeroText, ShowHeroTitle } from "../components/page/Showroom";
import { PagePanel } from "../components/page/TileCard";
import { ApplySheet } from "../components/careers/ApplySheet";
import { CompanyCover, CompanyLogo, InterviewNote, RIFTN_SLUG, Rows, careersStyles } from "../components/careers/CareersParts";
import { RiftnRoles } from "../components/careers/RiftnRoles";
import { useAuthState, useUser } from "../context/AuthContext";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import { useKeyboardOffset } from "../hooks/useKeyboardLayout";
import { useOpenSignIn } from "../hooks/useOpenSignIn";
import { jobFacts } from "../libs/careers";
import { jobEnd } from "../libs/careers-links";
import { ShareLinks } from "../navigation/linking.config";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackParamList } from "../navigation/types";
import { getAppliedJobs, getCompany, type Job } from "../services/careers.service";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

/** Long posts open on a tap, so a screen of jobs stays a list. */
const PREVIEW = 220;

function JobItem({ job, applied, onOpen, onApply }: { job: Job; onOpen: () => void; applied: boolean; onApply: () => void }) {
  const { t } = useTranslation();
  const long = PREVIEW < job.description.length;
  const [open, setOpen] = useState(false);
  return (
    <View style={{ paddingHorizontal: 14, paddingVertical: 14, gap: 10 }}>
      <View style={careersStyles.row}>
        <Pressable onPress={onOpen} accessibilityRole="link" accessibilityLabel={job.title} hitSlop={8} style={({ pressed }) => ({ flex: 1, gap: 2, opacity: pressed ? 0.7 : 1 })}>
          <Text style={careersStyles.title}>{job.title}</Text>
          <Text style={careersStyles.muted}>{jobFacts(t, job)}</Text>
        </Pressable>
        <KitButton variant={applied ? "quiet" : "primary"} disabled={applied} label={applied ? t("careers.appliedLabel") : t("careers.apply")} onPress={onApply} />
      </View>
      <Text style={careersStyles.body}>{open || !long ? job.description : `${job.description.slice(0, PREVIEW).trimEnd()}…`}</Text>
      {long && (
        <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} hitSlop={12} style={{ alignSelf: "flex-start" }}>
          <Text style={careersStyles.label}>{open ? t("careers.showLess") : t("careers.readMore")}</Text>
        </Pressable>
      )}
    </View>
  );
}

export default function CompanyCareersScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const keyboardOffset = useKeyboardOffset();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { params } = useRoute<RouteProp<AppStackParamList, ScreenNames.CompanyCareers>>();
  const slug = params.slug.toLowerCase();
  const ours = slug === RIFTN_SLUG;
  const { isSignedIn } = useAuthState();
  const user = useUser();
  const { showUserProfile } = useUserProfileSheet();
  const openSignIn = useOpenSignIn();
  const [applyTo, setApplyTo] = useState<Job | null>(null);
  const { data: company, error, isLoading, refetch } = useQuery({
    queryKey: ["careers", "company", slug],
    queryFn: () => getCompany(slug),
    enabled: !ours,
    retry: (tries, failure) => (failure as { code?: string }).code !== "NOT_FOUND" && tries < 2,
  });
  const { data: applied = [] } = useQuery({ queryKey: ["careers", "applied", user?.walletAddress ?? user?.address], queryFn: getAppliedJobs, enabled: !ours && isSignedIn, staleTime: 60_000 });

  const name = ours ? "Riftn" : company?.name;
  const title = name ? t("careers.careersAt", { company: name }) : t("careers.pageTitle");
  const missing = (error as { code?: string } | null)?.code === "NOT_FOUND";
  const share = () => {
    const url = ShareLinks.careers(slug);
    Share.share({ message: `${title}\n${url}` }).catch(() => undefined);
  };

  return (
    <View className="bg-theme-background" style={careersStyles.root}>
      <ScreenHeader
        appearance="plain"
        title={title}
        icon="careers"
        rightContent={name ? (
          <Pressable onPress={share} accessibilityRole="button" accessibilityLabel={t("careers.share")} hitSlop={8} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
            <Icon name="Share2" size={21} color="#FFFFFF" />
          </Pressable>
        ) : undefined}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={keyboardOffset}>
        <ScrollView contentContainerStyle={[careersStyles.content, !ours && { paddingTop: 0 }, { paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {ours && <RiftnRoles />}
          {!ours && isLoading && <PageContentSkeleton count={5} />}
          {!ours && error && !company ? (missing ? (
            <PageEmpty icon="careers" title={t("careers.noCompany")} body={t("careers.noCompanyBody")} action={<KitButton variant="quiet" label={t("careers.allCompanies")} onPress={() => navigation.navigate(ScreenNames.Careers)} />} />
          ) : (
            <PageEmpty icon="careers" title={t("common.somethingWentWrong")} action={<KitButton label={t("common.retry")} onPress={() => { void refetch(); }} />} />
          )) : null}
          {company && (
            <>
              <View style={{ marginBottom: 12 }}>
                <ShowHero
                  label={company.name}
                  slides={[{
                    id: company.id,
                    cover: <CompanyCover slug={company.slug} />,
                    content: (
                      <>
                        <CompanyLogo company={company} />
                        <ShowHeroTitle>{company.name}</ShowHeroTitle>
                        <ShowHeroText>{t("careers.confirmedDomain", { domain: company.domain })}</ShowHeroText>
                        {company.username ? (
                          <Text accessibilityRole="link" style={[careersStyles.link, { color: "#FFFFFF" }]} onPress={() => showUserProfile(company.username!)}>@{company.username}</Text>
                        ) : null}
                      </>
                    ),
                  }]}
                />
              </View>
              {company.jobs.length ? (
                <PagePanel flush>
                  <Rows>
                    {company.jobs.map((job) => (
                      <JobItem key={job.id} job={job} applied={applied.includes(job.id)} onOpen={() => navigation.navigate(ScreenNames.Job, { slug, job: jobEnd(job) })} onApply={() => (isSignedIn ? setApplyTo(job) : openSignIn(() => setApplyTo(job)))} />
                    ))}
                  </Rows>
                </PagePanel>
              ) : (
                <ShowEmpty small object="suitcase" title={t("careers.noJobs")} body={t("careers.noJobsBody")} />
              )}
            </>
          )}
          {(ours || company) && <InterviewNote anywhere={!!company?.jobs.length && company.jobs.every((job) => !job.riftnInterview)} />}
        </ScrollView>
      </KeyboardAvoidingView>
      {applyTo && company && <ApplySheet key={applyTo.id} job={applyTo} companyName={company.name} onClose={() => setApplyTo(null)} />}
    </View>
  );
}
