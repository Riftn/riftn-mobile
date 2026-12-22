/** "Careers at [Company]" (riftn.com/careers/<company>): only that company's jobs. */
import React, { useState } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, Share, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import Icon from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import { DeHubLoader } from "../components/DeHubLoader";
import { KitButton, PageEmpty, PageSection } from "../components/page/PageKit";
import { ApplySheet } from "../components/careers/ApplySheet";
import { CompanyLogo, InterviewNote, RIFTN_SLUG, Rows, VerifiedTick, careersStyles } from "../components/careers/CareersParts";
import { RiftnRoles } from "../components/careers/RiftnRoles";
import { useAuthState, useUser } from "../context/AuthContext";
import { useUserProfileSheet } from "../context/UserProfileSheetContext";
import { useKeyboardOffset } from "../hooks/useKeyboardLayout";
import { useOpenSignIn } from "../hooks/useOpenSignIn";
import { jobFacts } from "../libs/careers";
import { ShareLinks } from "../navigation/linking.config";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackParamList } from "../navigation/types";
import { getAppliedJobs, getCompany, type Job } from "../services/careers.service";

/** Long posts open on a tap, so a screen of jobs stays a list. */
const PREVIEW = 220;

function JobItem({ job, applied, onApply }: { job: Job; applied: boolean; onApply: () => void }) {
  const { t } = useTranslation();
  const long = PREVIEW < job.description.length;
  const [open, setOpen] = useState(false);
  return (
    <View style={{ paddingHorizontal: 16, paddingVertical: 14, gap: 10 }}>
      <View style={careersStyles.row}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text accessibilityRole="header" style={careersStyles.title}>{job.title}</Text>
          <Text style={careersStyles.muted}>{jobFacts(t, job)}</Text>
        </View>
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
        title={title}
        subtitle={ours ? t("careers.subtitle") : company?.domain}
        icon="careers"
        rightContent={name ? (
          <Pressable onPress={share} accessibilityRole="button" accessibilityLabel={t("careers.share")} hitSlop={8} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
            <View style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}><Icon name="Share2" size={18} color="#FFFFFF" /></View>
          </Pressable>
        ) : undefined}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={keyboardOffset}>
        <ScrollView contentContainerStyle={[careersStyles.content, { paddingBottom: insets.bottom + 32 }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {ours && <RiftnRoles />}
          {!ours && isLoading && <View style={{ paddingVertical: 64, alignItems: "center" }}><DeHubLoader size={48} /></View>}
          {!ours && error && !company ? (missing ? (
            <PageEmpty icon="careers" title={t("careers.noCompany")} body={t("careers.noCompanyBody")} action={<KitButton variant="quiet" label={t("careers.allCompanies")} onPress={() => navigation.navigate(ScreenNames.Careers)} />} />
          ) : (
            <PageEmpty icon="careers" title={t("common.somethingWentWrong")} action={<KitButton label={t("common.retry")} onPress={() => { void refetch(); }} />} />
          )) : null}
          {company && (
            <>
              <PageSection>
                <View style={careersStyles.row}>
                  <CompanyLogo company={company} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                      <Text style={[careersStyles.title, { flexShrink: 1 }]}>{company.name}</Text>
                      <VerifiedTick />
                    </View>
                    <Text style={careersStyles.muted}>{t("careers.confirmedDomain", { domain: company.domain })}</Text>
                    {company.username ? (
                      <Text accessibilityRole="link" style={[careersStyles.link, { alignSelf: "flex-start" }]} onPress={() => showUserProfile(company.username!)}>@{company.username}</Text>
                    ) : null}
                  </View>
                </View>
              </PageSection>
              {company.jobs.length ? (
                <PageSection flush>
                  <Rows>
                    {company.jobs.map((job) => (
                      <JobItem key={job.id} job={job} applied={applied.includes(job.id)} onApply={() => (isSignedIn ? setApplyTo(job) : openSignIn(() => setApplyTo(job)))} />
                    ))}
                  </Rows>
                </PageSection>
              ) : (
                <PageEmpty icon="careers" title={t("careers.noJobs")} body={t("careers.noJobsBody")} />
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
