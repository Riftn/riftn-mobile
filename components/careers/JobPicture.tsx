/** The picture on a job, shown the way its shared link will look. */
import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useMutation } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { KitButton, useKitColors } from "../page/PageKit";
import { openImagePicker } from "../../libs/assets.util";
import { careersError, jobFacts, jobPictureUrl } from "../../libs/careers";
import { KeepDarkScope } from "../../libs/jsx/tone";
import { runWithPermissions } from "../../libs/permissions.util";
import { toastError } from "../../libs/toast";
import { uploadJobPicture, type JobDraft } from "../../services/careers.service";
import { CompanyCover, careersStyles } from "./CareersParts";

interface JobPictureProps {
  job: JobDraft;
  company: { name: string; slug: string };
  onChange: (imageUrl: string) => void;
}

export function JobPicture({ job, company, onChange }: JobPictureProps) {
  const { t } = useTranslation();
  const c = useKitColors();
  const upload = useMutation({
    mutationFn: (uri: string) => uploadJobPicture(uri),
    onSuccess: onChange,
    onError: (error) => toastError(careersError(t, error)),
  });
  const pick = async () => {
    try {
      await runWithPermissions(["photos"], async () => {
        const uri = await openImagePicker();
        if (uri) upload.mutate(uri);
      });
    } catch (error) { toastError(error, t("profile.couldNotPickImage")); }
  };
  const picture = jobPictureUrl(job.imageUrl, 420);
  return (
    <View style={{ gap: 6 }}>
      <Text style={careersStyles.label}>{t("careers.picture")}</Text>
      <KeepDarkScope>
        <View style={[styles.card, c.isMinimal && { borderRadius: 0 }]}>
          <CompanyCover slug={company.slug} />
          {picture ? <Image source={{ uri: picture }} style={styles.picture} contentFit="cover" transition={200} /> : null}
          <LinearGradient
            pointerEvents="none"
            colors={picture ? ["rgba(5,5,6,1)", "rgba(5,5,6,0.98)", "rgba(5,5,6,0)"] : ["rgba(5,5,6,0.9)", "rgba(5,5,6,0.6)", "rgba(5,5,6,0.15)"]}
            locations={[0, 0.42, 0.75]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.words}>
            <Text numberOfLines={1} style={styles.company}>{company.name}</Text>
            <View style={{ gap: 3 }}>
              <Text numberOfLines={3} style={styles.title}>{job.title.trim() || t("careers.jobTitle")}</Text>
              <Text numberOfLines={2} style={styles.facts}>{jobFacts(t, { ...job, salary: "" })}</Text>
              {job.salary.trim() ? <Text numberOfLines={1} style={[styles.facts, { fontWeight: "700" }]}>{job.salary}</Text> : null}
            </View>
          </View>
        </View>
      </KeepDarkScope>
      <View style={careersStyles.actions}>
        <KitButton
          style={careersStyles.grow}
          variant="quiet"
          disabled={upload.isPending}
          label={upload.isPending ? t("careers.pictureUploading") : job.imageUrl ? t("careers.changePicture") : t("careers.addPicture")}
          onPress={() => { void pick(); }}
        />
        {job.imageUrl && !upload.isPending ? <KitButton style={careersStyles.grow} variant="quiet" label={t("careers.removePicture")} onPress={() => onChange("")} /> : null}
      </View>
      <Text style={careersStyles.muted}>{t("careers.pictureHint")}</Text>
    </View>
  );
}

const WHITE = "hsla(0, 0%, 100%, 1)";
const styles = StyleSheet.create({
  card: { width: "100%", maxWidth: 420, aspectRatio: 1200 / 630, borderRadius: 12, overflow: "hidden", backgroundColor: "#050506" },
  picture: { position: "absolute", top: 0, bottom: 0, right: 0, width: "60%" },
  words: { flex: 1, width: "62%", padding: 16, justifyContent: "space-between" },
  company: { color: WHITE, fontSize: 12, fontWeight: "600" },
  title: { color: WHITE, fontSize: 20, lineHeight: 23, fontWeight: "700", letterSpacing: -0.5 },
  facts: { color: WHITE, fontSize: 12, lineHeight: 16 },
});
