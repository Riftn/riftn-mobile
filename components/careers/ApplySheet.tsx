/** Apply for one job with your Riftn account. */
import React, { useState } from "react";
import { Text, View } from "react-native";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { KitButton } from "../page/PageKit";
import { useDraftState } from "../../hooks/useDraftState";
import { careersError } from "../../libs/careers";
import { toastError, toastSuccess } from "../../libs/toast";
import { applyToJob, type Job } from "../../services/careers.service";
import { CareersSheet, Field, careersStyles } from "./CareersParts";

const EMPTY = { name: "", message: "", link: "" };

export function ApplySheet({ job, companyName, onClose }: { job: Job; companyName: string; onClose: () => void }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(true);
  const [form, setForm] = useDraftState(`careers:apply:${job.id}`, EMPTY);
  const typed = form.link.trim();
  const link = typed && !/^https?:\/\//i.test(typed) ? `https://${typed}` : typed;
  const ready = form.name.trim().length >= 2 && form.message.trim().length >= 10;
  const send = useMutation({
    mutationFn: () => applyToJob(job.id, { name: form.name.trim(), message: form.message.trim(), link }),
    onSuccess: () => {
      setForm.complete(form, EMPTY);
      void queryClient.invalidateQueries({ queryKey: ["careers", "applied"] });
      toastSuccess(t("careers.applySent", { company: companyName }));
      setOpen(false);
    },
    onError: (error) => toastError(careersError(t, error)),
  });
  return (
    <CareersSheet visible={open} onClose={() => setOpen(false)} onDismiss={onClose} title={job.title} subtitle={t("careers.applyIntro", { company: companyName })}>
      <View style={careersStyles.form}>
        <Field label={t("careers.fullName")} value={form.name} maxLength={80} autoComplete="name" onChangeText={(name) => setForm({ ...form, name })} />
        <Field label={t("careers.applyMessage")} value={form.message} maxLength={2000} multiline onChangeText={(message) => setForm({ ...form, message })} />
        <Field label={t("careers.applyLink")} value={form.link} maxLength={300} keyboardType="url" autoCapitalize="none" autoCorrect={false} placeholder="https://" onChangeText={(value) => setForm({ ...form, link: value })} />
        <Text style={careersStyles.muted}>{t("careers.neverPay")}</Text>
        <KitButton label={send.isPending ? t("careers.submitting") : t("careers.sendApplication")} disabled={!ready || send.isPending} onPress={() => send.mutate()} />
      </View>
    </CareersSheet>
  );
}
