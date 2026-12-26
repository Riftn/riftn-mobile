/** One job on its own screen (riftn.com/careers/<company>/<job>), under a link anyone can read. */
import React, { useState } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, Share, Text, View } from "react-native";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import { Image } from "expo-image";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation, useRoute, type RouteProp } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import Icon from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import { DeHubLoader } from "../components/DeHubLoader";
import { KitButton, PageEmpty, useKitColors } from "../components/page/PageKit";
import { PagePanel } from "../components/page/TileCard";
import { ApplySheet } from "../components/careers/ApplySheet";
import { CompanyCover, CompanyLogo, InterviewNote, VerifiedTick, careersStyles } from "../components/careers/CareersParts";
import { useAuthState, useUser } from "../context/AuthContext";
import { useKeyboardOffset } from "../hooks/useKeyboardLayout";
import { useOpenSignIn } from "../hooks/useOpenSignIn";
import { jobFacts, jobPictureUrl } from "../libs/careers";
import { findJob, jobEnd } from "../libs/careers-links";
import { ShareLinks } from "../navigation/linking.config";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackParamList } from "../navigation/types";
import { getAppliedJobs, getCompany } from "../services/careers.service";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

const PICTURE = 112;

export default function JobScreen() {
  const c = useKitColors();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const keyboardOffset = useKeyboardOffset();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { params } = useRoute<RouteProp<AppStackParamList, ScreenNames.Job>>();
  const slug = params.slug.toLowerCase();
  const { isSignedIn } = useAuthState();
  const user = useUser();
  const openSignIn = useOpenSignIn();
  const [applying, setApplying] = useState(false);
  const { data: company, error, isLoading, refetch } = useQuery({
    queryKey: ["careers", "company", slug],
    queryFn: () => getCompany(slug),
    retry: (tries, failure) => (failure as { code?: string }).code !== "NOT_FOUND" && tries < 2,
  });
  const { data: applied = [] } = useQuery({ queryKey: ["careers", "applied", user?.walletAddress ?? user?.address], queryFn: getAppliedJobs, enabled: isSignedIn, staleTime: 60_000 });

  const job = company && findJob(company.jobs, params.job);
  const done = !!job && applied.includes(job.id);
  const picture = job && jobPictureUrl(job.imageUrl, PICTURE);
  const missing = (error as { code?: string } | null)?.code === "NOT_FOUND";
  const openCompany = () => navigation.navigate(ScreenNames.CompanyCareers, { slug });
  const share = () => {
    if (!job || !company) return;
    Share.share({ message: `${t("careers.jobAt", { title: job.title, company: company.name })}\n${ShareLinks.job(slug, jobEnd(job))}` }).catch(() => undefined);
  };

  return (
    <View className="bg-theme-background" style={careersStyles.root}>
      <ScreenHeader
        appearance="plain"
        title={job?.title ?? company?.name ?? t("careers.pageTitle")}
        icon="careers"
        rightContent={job ? (
          <Pressable onPress={share} accessibilityRole="button" accessibilityLabel={t("careers.share")} hitSlop={8} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
            <Icon name="Share2" size={21} color="#FFFFFF" />
          </Pressable>
        ) : undefined}
      />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={keyboardOffset}>
        <ScrollView contentContainerStyle={[careersStyles.content, { paddingTop: 0, paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {isLoading && <PageContentSkeleton shape="article" count={4} />}
          {error && !company ? (missing ? (
            <PageEmpty icon="careers" title={t("careers.noCompany")} body={t("careers.noCompanyBody")} action={<KitButton variant="quiet" label={t("careers.allCompanies")} onPress={() => navigation.navigate(ScreenNames.Careers)} />} />
          ) : (
            <PageEmpty icon="careers" title={t("common.somethingWentWrong")} action={<KitButton label={t("common.retry")} onPress={() => { void refetch(); }} />} />
          )) : null}
          {company && !job && (
            <PageEmpty icon="careers" title={t("careers.jobGone")} body={t("careers.jobGoneBody", { company: company.name })} action={<KitButton variant="quiet" label={t("careers.allJobs")} onPress={openCompany} />} />
          )}
          {company && job && (
            <>
              <View style={{ paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 16 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
                  <View style={{ width: PICTURE, height: PICTURE, borderRadius: c.isMinimal ? 0 : 12, overflow: "hidden" }}>
                    <CompanyCover slug={slug} />
                    {picture ? <Image source={{ uri: picture }} style={{ width: PICTURE, height: PICTURE }} contentFit="cover" transition={200} /> : null}
                  </View>
                  <View style={{ flex: 1, gap: 4 }}>
                    <Text style={[careersStyles.title, { fontSize: 20, lineHeight: 25, fontWeight: "700" }]}>{job.title}</Text>
                    <Text style={[careersStyles.muted, { fontSize: 14, lineHeight: 20 }]}>{jobFacts(t, job)}</Text>
                  </View>
                </View>
                <KitButton
                  variant={done ? "quiet" : "primary"}
                  disabled={done}
                  label={done ? t("careers.appliedLabel") : t("careers.apply")}
                  onPress={() => (isSignedIn ? setApplying(true) : openSignIn(() => setApplying(true)))}
                />
              </View>
              <PagePanel>
                <View style={{ gap: 8 }}>
                  <Text accessibilityRole="header" style={[careersStyles.title, { fontSize: 17 }]}>{t("careers.description")}</Text>
                  <Text selectable style={careersStyles.body}>{job.description}</Text>
                </View>
              </PagePanel>
              <PagePanel>
                <Pressable onPress={openCompany} accessibilityRole="link" accessibilityLabel={`${company.name}, ${t("careers.allJobs")}`} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                  <View style={careersStyles.row}>
                    <CompanyLogo company={company} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                        <Text numberOfLines={1} style={[careersStyles.title, { flexShrink: 1 }]}>{company.name}</Text>
                        <VerifiedTick />
                      </View>
                      <Text style={careersStyles.muted}>{t("careers.allJobs")}</Text>
                    </View>
                  </View>
                </Pressable>
              </PagePanel>
              <InterviewNote anywhere={!job.riftnInterview} />
            </>
          )}
        </ScrollView>
      </KeyboardAvoidingView>
      {applying && company && job && <ApplySheet job={job} companyName={company.name} onClose={() => setApplying(false)} />}
    </View>
  );
}
