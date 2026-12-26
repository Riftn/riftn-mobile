/**
 * PostJobScreen (riftn.com/jobs/post)
 * Three steps the first time: your company and work email, the code we send
 * there, then the job. After that it is where a company runs its jobs.
 */
import React, { useRef, useState } from "react";
import { KeyboardAvoidingView, Pressable, ScrollView, Text, View } from "react-native";
import PageContentSkeleton from "../components/common/PageContentSkeleton";
import * as Clipboard from "expo-clipboard";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import Icon from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import { DeHubLoader } from "../components/DeHubLoader";
import { KitButton, PageEmpty, PageSection, useKitColors } from "../components/page/PageKit";
import { Field, InterviewNote, careersStyles } from "../components/careers/CareersParts";
import { JobForm } from "../components/careers/JobForm";
import { MyJobs } from "../components/careers/MyJobs";
import { useAuthState, useUser } from "../context/AuthContext";
import { useDraftState } from "../hooks/useDraftState";
import { useKeyboardOffset } from "../hooks/useKeyboardLayout";
import { useOpenSignIn } from "../hooks/useOpenSignIn";
import { EMPTY_JOB, careersError } from "../libs/careers";
import { nextJobSlug } from "../libs/careers-links";
import { toastError, toastSuccess } from "../libs/toast";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackParamList } from "../navigation/types";
import { confirmCompany, editJob, getMyCareers, postJob, sendWorkEmailCode, type JobDraft, type MyJob } from "../services/careers.service";
import { TAB_BAR_CONTENT_INSET } from "../navigation/tabBarLayout";

function Steps({ step }: { step: 1 | 2 | 3 }) {
  const { t } = useTranslation();
  const c = useKitColors();
  const names = [t("careers.stepCompany"), t("careers.stepCheck"), t("careers.stepJob")];
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 8, paddingBottom: 12, gap: 8 }}>
      <View style={{ flexDirection: "row", gap: 6 }}>
        {names.map((name, index) => <View key={name} style={{ flex: 1, height: 4, borderRadius: 2, backgroundColor: index < step ? "#FFFFFF" : c.hairline }} />)}
      </View>
      <Text style={careersStyles.muted}>{t("careers.step", { step, name: names[step - 1] })}</Text>
    </View>
  );
}

function ShareLink({ link }: { link: string }) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await Clipboard.setStringAsync(`https://${link}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch { toastError(t("careers.errGeneric")); }
  };
  return (
    <PageSection>
      <Text style={careersStyles.muted}>{t("careers.shareLink")}</Text>
      <View style={careersStyles.row}>
        <Text numberOfLines={1} style={[careersStyles.title, { flex: 1, fontSize: 16 }]}>{link}</Text>
        <Pressable onPress={copy} accessibilityRole="button" accessibilityLabel={t("careers.copyLink")} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
          <View style={{ width: 44, height: 44, alignItems: "center", justifyContent: "center" }}><Icon name={copied ? "Check" : "Copy"} size={20} color="#FFFFFF" /></View>
        </Pressable>
      </View>
    </PageSection>
  );
}

export default function PostJobScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const keyboardOffset = useKeyboardOffset();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const queryClient = useQueryClient();
  const scroll = useRef<ScrollView>(null);
  const { isSignedIn } = useAuthState();
  const user = useUser();
  const mineKey = ["careers", "mine", user?.walletAddress ?? user?.address];
  const openSignIn = useOpenSignIn();
  const { data: mine, isLoading, isError, refetch } = useQuery({ queryKey: mineKey, queryFn: getMyCareers, enabled: isSignedIn });

  const [company, setCompany] = useDraftState("careers:company", { name: "", email: "" });
  const [sent, setSent] = useState<{ email: string; domain: string; link: string } | null>(null);
  const [code, setCode] = useState("");
  const [draft, setDraft] = useDraftState<JobDraft>("careers:job", EMPTY_JOB);
  const [editing, setEditing] = useState<MyJob | null>(null);
  const [writing, setWriting] = useState(false);

  const failed = (error: unknown) => toastError(careersError(t, error));
  const send = useMutation({
    mutationFn: () => sendWorkEmailCode(company.email.trim()),
    onSuccess: (answer) => { setSent({ ...answer, email: company.email.trim() }); setCode(""); },
    onError: failed,
  });
  const confirm = useMutation({
    mutationFn: () => confirmCompany({ email: sent!.email, code, name: company.name.trim() }),
    onSuccess: (answer) => { queryClient.setQueryData(mineKey, answer); setWriting(true); setSent(null); setCompany.clear(); },
    onError: failed,
  });
  const save = useMutation({
    mutationFn: () => (editing ? editJob(editing.id, editing) : postJob(draft)),
    onSuccess: () => {
      toastSuccess(editing ? t("careers.jobSaved") : t("careers.jobPosted"));
      if (!editing) setDraft.complete(draft, EMPTY_JOB);
      setEditing(null);
      setWriting(false);
      void queryClient.invalidateQueries({ queryKey: ["careers"] });
    },
    onError: failed,
  });

  const theCompany = isSignedIn ? mine?.company : null;
  const firstJob = !!theCompany && !!mine && mine.jobs.length === 0;
  const showForm = !!theCompany && (writing || firstJob || !!editing);
  // An edited job keeps its link until its title changes.
  const saved = editing && mine?.jobs.find((job) => job.id === editing.id);
  const slug = editing && saved?.slug && saved.title === editing.title.trim()
    ? saved.slug
    : nextJobSlug((editing ?? draft).title, (mine?.jobs ?? []).filter((job) => job.id !== editing?.id));
  const readyToSend = company.name.trim().length >= 2 && /^\S+@\S+\.\S+$/.test(company.email.trim());

  return (
    <View className="bg-theme-background" style={careersStyles.root}>
      <ScreenHeader appearance="plain" title={t("careers.postJob")} subtitle={theCompany?.name} icon="careers" />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding" keyboardVerticalOffset={keyboardOffset}>
        <ScrollView ref={scroll} contentContainerStyle={[careersStyles.content, { paddingBottom: insets.bottom + TAB_BAR_CONTENT_INSET }]} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {!isSignedIn && (
            <PageEmpty icon="careers" title={t("careers.hiringTitle")} body={t("careers.hiringBody")} action={<KitButton label={t("careers.signIn")} onPress={() => openSignIn()} />} />
          )}
          {isSignedIn && isLoading && <PageContentSkeleton shape="controls" count={6} />}
          {isSignedIn && isError && !mine && (
            <PageEmpty icon="careers" title={t("common.somethingWentWrong")} action={<KitButton label={t("common.retry")} onPress={() => { void refetch(); }} />} />
          )}

          {isSignedIn && mine && !theCompany && !sent && (
            <>
              <Steps step={1} />
              <PageSection>
                <View style={careersStyles.form}>
                  <Field label={t("careers.companyName")} value={company.name} maxLength={60} autoComplete="organization" onChangeText={(name) => setCompany({ ...company, name })} />
                  <Field
                    label={t("careers.workEmail")}
                    hint={t("careers.workEmailHint")}
                    value={company.email}
                    maxLength={254}
                    keyboardType="email-address"
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect={false}
                    placeholder={t("careers.workEmailExample")}
                    onChangeText={(email) => setCompany({ ...company, email })}
                  />
                  <KitButton label={send.isPending ? t("careers.sending") : t("careers.sendCode")} disabled={!readyToSend || send.isPending} onPress={() => send.mutate()} />
                </View>
              </PageSection>
              <InterviewNote section />
            </>
          )}

          {isSignedIn && mine && !theCompany && sent && (
            <>
              <Steps step={2} />
              <PageSection>
                <View style={careersStyles.form}>
                  <Field
                    label={t("careers.codeLabel", { email: sent.email })}
                    hint={t("careers.emailMatches", { domain: sent.domain })}
                    value={code}
                    keyboardType="number-pad"
                    autoComplete="one-time-code"
                    textContentType="oneTimeCode"
                    maxLength={6}
                    placeholder="000000"
                    onChangeText={(value) => setCode(value.replace(/\D/g, "").slice(0, 6))}
                  />
                  <View style={careersStyles.actions}>
                    <KitButton style={careersStyles.grow} variant="quiet" label={t("careers.changeEmail")} onPress={() => setSent(null)} />
                    <KitButton style={careersStyles.grow} label={confirm.isPending ? t("careers.checking") : t("careers.next")} disabled={code.length !== 6 || confirm.isPending} onPress={() => confirm.mutate()} />
                  </View>
                </View>
              </PageSection>
              <ShareLink link={sent.link} />
              <InterviewNote section />
            </>
          )}

          {firstJob && <Steps step={3} />}
          {theCompany && mine && showForm && (
            <PageSection>
              <JobForm
                company={theCompany}
                slug={slug}
                job={editing ?? draft}
                onChange={(job) => (editing ? setEditing({ ...editing, ...job }) : setDraft(job))}
                onSubmit={() => save.mutate()}
                onCancel={firstJob ? undefined : () => { setEditing(null); setWriting(false); }}
                saving={save.isPending}
                editing={!!editing}
                canSkipVideo={mine.canSkipVideo}
              />
            </PageSection>
          )}
          {theCompany && mine && !showForm && (
            <>
              <MyJobs company={theCompany.slug} jobs={mine.jobs} onEdit={(job) => { setEditing(job); scroll.current?.scrollTo({ y: 0, animated: false }); }} />
              <View style={[careersStyles.actions, { paddingHorizontal: 16, paddingVertical: 12 }]}>
                <KitButton style={careersStyles.grow} variant="quiet" label={t("careers.seePage")} onPress={() => navigation.navigate(ScreenNames.CompanyCareers, { slug: theCompany.slug })} />
                <KitButton style={careersStyles.grow} label={t("careers.postAnother")} onPress={() => setWriting(true)} />
              </View>
            </>
          )}
          {theCompany && <ShareLink link={`riftn.com/careers/${theCompany.slug}`} />}
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
