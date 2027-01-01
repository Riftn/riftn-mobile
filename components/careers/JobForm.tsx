/** Write or change one job. */
import React from "react";
import { Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import CustomSwitch from "../ui/CustomSwitch";
import SwitchLine from "../ui/SwitchLine";
import { KitButton } from "../page/PageKit";
import { employmentLabel, jobProblem, workplaceLabel } from "../../libs/careers";
import { EMPLOYMENTS, WORKPLACES, type JobDraft } from "../../services/careers.service";
import { Choices, Field, careersStyles } from "./CareersParts";
import { JobPicture } from "./JobPicture";

interface JobFormProps {
  company: { name: string; slug: string };
  /** The end of the job's link. */
  slug: string;
  job: JobDraft;
  onChange: (job: JobDraft) => void;
  onSubmit: () => void;
  onCancel?: () => void;
  saving: boolean;
  /** Changing a job that is already up. */
  editing: boolean;
  /** Shark badge or higher: may interview outside Riftn. */
  canSkipVideo: boolean;
}

export function JobForm({ company, slug, job, onChange, onSubmit, onCancel, saving, editing, canSkipVideo }: JobFormProps) {
  const { t } = useTranslation();
  const set = (change: Partial<JobDraft>) => onChange({ ...job, ...change });
  const problem = jobProblem(job);
  return (
    <View style={careersStyles.form}>
      <Field label={t("careers.jobTitle")} value={job.title} maxLength={80} placeholder={t("careers.jobTitleExample")} hint={job.title.trim() ? `${t("careers.jobLink")}: riftn.com/careers/${company.slug}/${slug}` : undefined} onChangeText={(title) => set({ title })} />
      <Choices label={t("careers.workplace")} value={job.workplace} options={WORKPLACES.map((id) => ({ id, label: workplaceLabel(t, id) }))} onChange={(workplace) => set({ workplace })} />
      <Choices label={t("careers.employment")} value={job.employment} options={EMPLOYMENTS.map((id) => ({ id, label: employmentLabel(t, id) }))} onChange={(employment) => set({ employment })} />
      <Field label={job.workplace === "remote" ? t("careers.locationOptional") : t("careers.location")} value={job.location} maxLength={80} onChangeText={(location) => set({ location })} />
      <Field label={t("careers.pay")} value={job.salary} maxLength={60} placeholder={t("careers.payExample")} onChangeText={(salary) => set({ salary })} />
      <Field
        label={t("careers.description")}
        hint={problem === "description" && job.description ? t("careers.descriptionShort") : undefined}
        value={job.description}
        maxLength={5000}
        multiline
        onChangeText={(description) => set({ description })}
      />
      <JobPicture job={job} company={company} onChange={(imageUrl) => set({ imageUrl })} />
      {canSkipVideo ? (
        <SwitchLine style={careersStyles.row}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={careersStyles.label}>{t("careers.interviewTitle")}</Text>
            <Text style={careersStyles.muted}>{t("careers.skipVideo")}</Text>
          </View>
          <CustomSwitch value={job.riftnInterview} onValueChange={(riftnInterview: boolean) => set({ riftnInterview })} accessibilityLabel={t("careers.interviewTitle")} />
        </SwitchLine>
      ) : (
        <Text style={careersStyles.muted}>{t("careers.mustInterview")}</Text>
      )}
      <Text style={careersStyles.muted}>{t("careers.thirtyDays")}</Text>
      <View style={careersStyles.actions}>
        {onCancel && <KitButton style={careersStyles.grow} variant="quiet" label={t("common.cancel")} onPress={onCancel} />}
        <KitButton
          style={careersStyles.grow}
          label={saving ? t("careers.saving") : editing ? t("careers.saveJob") : t("careers.publishJob")}
          disabled={!!problem || saving}
          onPress={onSubmit}
        />
      </View>
    </View>
  );
}
