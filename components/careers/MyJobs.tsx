/** A company's own jobs: who applied, change, close or open again. */
import { openExternalLink } from "../../libs/links.utils";
import LoadErrorState from "../ui/LoadErrorState";
import React, { useState } from "react";
import { Pressable, Share, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { KitButton, PageSection, useKitColors } from "../page/PageKit";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { careersError, jobFacts } from "../../libs/careers";
import { jobEnd } from "../../libs/careers-links";
import { formatCount } from "../../libs/format-count";
import { toastError } from "../../libs/toast";
import { ShareLinks } from "../../navigation/linking.config";
import { ScreenNames } from "../../navigation/ScreenNames";
import type { AppStackParamList } from "../../navigation/types";
import { getApplicants, setJobOpen, type Applicant, type MyJob } from "../../services/careers.service";
import { CareersSheet, PersonPicture, Rows, careersStyles } from "./CareersParts";
import PageContentSkeleton from "../common/PageContentSkeleton";

function Applicants({ job, onClose }: { job: MyJob; onClose: () => void }) {
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  const { showUserProfile } = useUserProfileSheet();
  const [open, setOpen] = useState(true);
  const { data: people = [], isLoading, isLoadingError, refetch } = useQuery({ queryKey: ["careers", "applicants", job.id], queryFn: () => getApplicants(job.id) });
  const message = (person: Applicant) => {
    setOpen(false);
    navigation.navigate(ScreenNames.Chat, { targetAddress: person.address, title: person.name });
  };
  return (
    <CareersSheet visible={open} onClose={() => setOpen(false)} onDismiss={onClose} title={job.title}>
      {isLoading && <PageContentSkeleton section={false} round count={4} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />}
      {isLoadingError && <LoadErrorState compact onRetry={refetch} />}
      <Rows>
        {people.map((person) => (
          <View key={person.id} style={{ paddingVertical: 14, gap: 10 }}>
            <View style={careersStyles.row}>
              <PersonPicture name={person.name} avatar={person.avatarImageUrl} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={careersStyles.title}>{person.name}</Text>
                {person.username ? (
                  <Text
                    accessibilityRole="link"
                    style={careersStyles.link}
                    onPress={() => { setOpen(false); showUserProfile(person.username!); }}
                  >
                    @{person.username}
                  </Text>
                ) : null}
              </View>
              <KitButton label={t("careers.message")} onPress={() => message(person)} />
            </View>
            <Text style={careersStyles.body}>{person.message}</Text>
            {/^https?:\/\//i.test(person.link) ? (
              <Text accessibilityRole="link" style={careersStyles.link} onPress={() => { void openExternalLink(person.link); }}>
                {person.link}
              </Text>
            ) : null}
          </View>
        ))}
      </Rows>
    </CareersSheet>
  );
}

export function MyJobs({ company, jobs, onEdit }: { company: string; jobs: MyJob[]; onEdit: (job: MyJob) => void }) {
  const { t } = useTranslation();
  const c = useKitColors();
  const queryClient = useQueryClient();
  const [showing, setShowing] = useState<MyJob | null>(null);
  const toggle = useMutation({
    mutationFn: (job: MyJob) => setJobOpen(job.id, !job.live),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["careers"] }),
    onError: (error) => toastError(careersError(t, error)),
  });
  const share = (job: MyJob) => {
    Share.share({ message: `${job.title}\n${ShareLinks.job(company, jobEnd(job))}` }).catch(() => undefined);
  };
  return (
    <>
      <PageSection flush title={t("careers.yourJobs")}>
        <Rows>
          {jobs.map((job) => (
            <View key={job.id} style={{ paddingHorizontal: 16, paddingVertical: 14, gap: 12 }}>
              <View style={careersStyles.row}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text style={careersStyles.title}>{job.title}</Text>
                  <Text style={careersStyles.muted}>{jobFacts(t, job)}</Text>
                  {job.live && (
                    <Pressable onPress={() => share(job)} accessibilityRole="button" accessibilityLabel={`${t("careers.share")} ${job.title}`} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                      <View style={{ minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8 }}>
                        <Text style={[careersStyles.label, { flexShrink: 1 }]}>{ShareLinks.job(company, jobEnd(job)).replace("https://", "")}</Text>
                        <Icon name="Share2" size={16} color="#FFFFFF" />
                      </View>
                    </Pressable>
                  )}
                </View>
                <View style={{ borderRadius: c.isMinimal ? 0 : 8, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: c.chipBg }}>
                  <Text style={[careersStyles.label, { fontSize: 12 }]}>{job.live ? t("careers.open") : t("careers.closed")}</Text>
                </View>
              </View>
              <View style={careersStyles.actions}>
                <KitButton
                  style={careersStyles.grow}
                  variant={job.applicants ? "primary" : "quiet"}
                  disabled={!job.applicants}
                  label={t("careers.applicants", { total: formatCount(job.applicants) })}
                  onPress={() => setShowing(job)}
                />
                <KitButton style={careersStyles.grow} variant="quiet" label={t("careers.edit")} onPress={() => onEdit(job)} />
                <KitButton style={careersStyles.grow} variant="quiet" disabled={toggle.isPending} label={job.live ? t("careers.closeJob") : t("careers.reopenJob")} onPress={() => toggle.mutate(job)} />
              </View>
            </View>
          ))}
        </Rows>
      </PageSection>
      {showing && <Applicants key={showing.id} job={showing} onClose={() => setShowing(null)} />}
    </>
  );
}
