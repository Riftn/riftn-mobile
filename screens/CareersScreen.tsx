import { useTranslation as _useCopy } from 'react-i18next';
import { useDraftState } from '../hooks/useDraftState';
/**
 * CareersScreen
 * =============
 * Native port of the web CareersPage (/app/careers). Static role listings with
 * an inline BDM application form that writes to Supabase `job_applications`
 * (same table as web). Wording mirrors the web app's careers.* i18n strings.
 */
import React, { useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  ScrollView,
  TextInput,
  ActivityIndicator,
  KeyboardAvoidingView,
  LayoutAnimation,
  Platform,
  UIManager,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon, { type IconName } from "../components/ui/Icon";
import ScreenHeader from "../components/ScreenHeader";
import { PageSection, useKitColors } from "../components/page/PageKit";
import { useKeyboardOffset } from "../hooks/useKeyboardLayout";
import { supabase } from "../services/supabase";
import { toastError, toastSuccess } from "../libs";
import { SUPPORT_MAIL } from "../config/links";
import { Linking } from "react-native";
import { useTranslation } from "react-i18next";
import { useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { ScreenNames } from "../navigation/ScreenNames";
import type { AppStackParamList } from "../navigation/types";

if (Platform.OS === "android" && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

// Copy comes from the careers.* i18n strings; these only define the icon per
// responsibility row and how many requirement rows each role renders.
const BDM_RESP_ICONS: IconName[] = ["Handshake", "Target", "Globe", "TrendingUp", "Sparkles"];
const BDM_REQ_COUNT = 5;
const AMB_RESP_ICONS: IconName[] = ["Megaphone", "Heart", "Globe", "Users", "Sparkles"];
const AMB_REQ_COUNT = 5;

const Tag = ({ icon, label }: { icon: IconName; label: string }) => (
  <View style={styles.tag}>
    <Icon name={icon} size={13} color="#D4D4D8" />
    <Text style={styles.tagText}>{label}</Text>
  </View>
);

const SectionBlock = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <View style={{ marginBottom: 16 }}>
    <Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>
    {children}
  </View>
);

const Bullet = ({ icon, text }: { icon: IconName; text: string }) => (
  <View style={styles.bulletRow}>
    <Icon name={icon} size={15} color="#808089" />
    <Text style={styles.bulletText}>{text}</Text>
  </View>
);

interface BDMForm {
  name: string;
  email: string;
  telegram: string;
  twitter: string;
  instagram: string;
  linkedin: string;
  other_socials: string;
  past_experience: string;
  why_hire_you: string;
}
const EMPTY_FORM: BDMForm = {
  name: "", email: "", telegram: "", twitter: "",
  instagram: "", linkedin: "", other_socials: "",
  past_experience: "", why_hire_you: "",
};

const Field = ({
  label,
  required,
  value,
  onChangeText,
  placeholder,
  multiline,
  keyboardType,
}: {
  label: string;
  required?: boolean;
  value: string;
  onChangeText: (t: string) => void;
  placeholder: string;
  multiline?: boolean;
  keyboardType?: "email-address" | "default";
}) => (
  <View style={{ gap: 6 }}>
    <Text style={styles.fieldLabel}>
      {label}
      {required && <Text style={{ color: "#F4F4F5" }}> *</Text>}
    </Text>
    <TextInput
      accessibilityLabel={required ? `${label} *` : label}
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor="#8B8D90"
      style={[styles.input, multiline && styles.inputMultiline]}
      multiline={multiline}
      autoCapitalize={keyboardType === "email-address" ? "none" : "sentences"}
      keyboardType={keyboardType}
    />
  </View>
);

// Let localized application labels grow past two lines on narrow screens.
function ApplyButton({ label, icon, onPress, expanded }: { expanded?: boolean; label: string; icon: IconName; onPress: () => void }) {
  const c = useKitColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ expanded }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.applyBtn,
        { backgroundColor: c.chipBg, borderColor: c.hairline },
        !c.flat && !c.scroller && c.primaryMaterial,
        { borderRadius: c.isMinimal || c.cardMaterial?.borderRadius === 0 ? 0 : 10, opacity: pressed ? 0.85 : 1 },
      ]}
    >
      <Icon name={icon} size={16} color="#FFFFFF" />
      <Text style={[styles.applyLabel, { color: !c.scroller && c.primaryMaterial ? c.primaryInk : "#FFFFFF" }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export default function CareersScreen() {
  const { t: _copy } = _useCopy();
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation<NativeStackNavigationProp<AppStackParamList>>();
  // The KeyboardAvoidingView's frame is measured from its parent, so the
  // ScreenHeader above it is already counted. Only the status-bar inset is added.
  const keyboardOffset = useKeyboardOffset();
  const [role, setRole] = useState<"bdm" | "ambassador">("bdm");
  const roles = [
    { id: "bdm", title: t("careers.bdmTitle"), category: t("careers.bdmCategory"), icon: "Handshake" },
    { id: "ambassador", title: t("careers.ambassadorTitle"), category: t("careers.ambassadorCategory"), icon: "Megaphone" },
  ] as const;
  const [formOpen, setFormOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useDraftState<BDMForm>(`form:screens/CareersScreen.tsx:form:${'application'}`, EMPTY_FORM);
  const bdmResponsibilities = BDM_RESP_ICONS.map((icon, index) => ({
    icon,
    text: t(`careers.bdmResp${index + 1}`),
  }));
  const bdmRequirements = Array.from({ length: BDM_REQ_COUNT }, (_, index) =>
    t(`careers.bdmReq${index + 1}`),
  );
  const ambassadorResponsibilities = AMB_RESP_ICONS.map((icon, index) => ({
    icon,
    text: t(`careers.ambassadorResp${index + 1}`),
  }));
  const ambassadorRequirements = Array.from({ length: AMB_REQ_COUNT }, (_, index) =>
    t(`careers.ambassadorReq${index + 1}`),
  );

  const set = useCallback((key: keyof BDMForm) => (t: string) => setForm((p) => ({ ...p, [key]: t })), [setForm]);

  const toggleForm = useCallback(() => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setFormOpen((v) => !v);
  }, []);

  const submit = useCallback(async () => {
    if (!form.name.trim() || !form.email.trim()) {
      toastError(t("careers.nameEmailRequired"));
      return;
    }
    setSubmitting(true);
    try {
      const { error } = await supabase.from("job_applications").insert({
        role: "Business Development Manager",
        name: form.name.trim(),
        email: form.email.trim(),
        telegram: form.telegram.trim() || null,
        twitter: form.twitter.trim() || null,
        instagram: form.instagram.trim() || null,
        linkedin: form.linkedin.trim() || null,
        other_socials: form.other_socials.trim() || null,
        past_experience: form.past_experience.trim() || null,
        why_hire_you: form.why_hire_you.trim() || null,
      });
      if (error) throw error;
      toastSuccess(t("careers.applicationSuccess"));
      setForm.complete(form, EMPTY_FORM);
      setFormOpen(false);
    } catch {
      toastError(t("careers.applicationFailed"));
    } finally {
      setSubmitting(false);
    }
  }, [form, t, setForm]);

  return (
    <View style={styles.root}>
      <ScreenHeader title={t("careers.title")} subtitle={t("careers.subtitle")} icon="careers" />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior="padding"
        keyboardVerticalOffset={keyboardOffset}
      >
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + 32 }]}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={styles.intro}>{t("careers.intro")}</Text>

        <View style={styles.choices}>
          {roles.map(({ id, title, category, icon }) => {
            const selected = id === role;
            const ink = selected ? "#09090B" : "#FFFFFF";
            return (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityLabel={`${category}, ${title}`}
                accessibilityState={{ selected }}
                onPress={() => setRole(id)}
                style={({ pressed }) => [styles.choice, selected && styles.selectedChoice, pressed && { opacity: 0.85 }]}
              >
                <Icon name={icon} size={24} color={ink} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.roleCategory, { color: ink }]}>{category}</Text>
                  <Text style={[styles.choiceTitle, { color: ink }]}>{title}</Text>
                </View>
                {selected && <Icon name="CircleCheckBig" size={20} color={ink} />}
              </Pressable>
            );
          })}
        </View>

        <PageSection>
          <View style={styles.roleHead}>
            <Text accessibilityRole="header" style={[styles.roleHeading, styles.roleTitle]}>
              {role === "bdm" ? t("careers.bdmTitle") : t("careers.ambassadorTitle")}
            </Text>
            <View style={styles.openBadge}>
              <Text style={styles.openBadgeText}>{t("careers.open")}</Text>
            </View>
          </View>
          <View style={styles.tagsRow}>
            <Tag icon="DollarSign" label={role === "bdm" ? t("careers.negotiableSalaryOTE") : t("careers.negotiableMonthly")} />
            <Tag icon="Clock" label={t("careers.flexibleHoursTag")} />
            <Tag icon="MapPin" label={t("careers.fullyRemoteTag")} />
          </View>
          {role === "bdm" ? (
            <ApplyButton
              expanded={formOpen}
              onPress={toggleForm}
              icon={formOpen ? "ChevronUp" : "Briefcase"}
              label={formOpen ? t("careers.closeApplication") : t("careers.applyBDM")}
            />
          ) : (
            <ApplyButton
              onPress={() => navigation.navigate(ScreenNames.Creators)}
              icon="Users"
              label={t("careers.applyAmbassador")}
            />
          )}

          {role === "bdm" && formOpen && (
            <View style={styles.form}>
              <Text accessibilityRole="header" style={styles.formTitle}>{t("careers.yourApplication")}</Text>
              <Field label={t("careers.fullName")} required value={form.name} onChangeText={set("name")} placeholder={t("careers.namePlaceholder")} />
              <Field label={t("careers.email")} required value={form.email} onChangeText={set("email")} placeholder={_copy("copy.53e6cdc30765", { defaultValue: "you@example.com" })} keyboardType="email-address" />
              <Field label={t("careers.telegram")} value={form.telegram} onChangeText={set("telegram")} placeholder={_copy("copy.93100fc44c0a", { defaultValue: "@username" })} />
              <Field label={t("careers.xTwitter")} value={form.twitter} onChangeText={set("twitter")} placeholder={_copy("copy.93100fc44c0a", { defaultValue: "@username" })} />
              <Field label={t("careers.instagram")} value={form.instagram} onChangeText={set("instagram")} placeholder={_copy("copy.93100fc44c0a", { defaultValue: "@username" })} />
              <Field label={t("careers.linkedin")} value={form.linkedin} onChangeText={set("linkedin")} placeholder="linkedin.com/in/you" />
              <Field label={t("careers.otherSocials")} value={form.other_socials} onChangeText={set("other_socials")} placeholder={t("careers.otherSocialsPlaceholder")} />
              <Field label={t("careers.pastExperience")} value={form.past_experience} onChangeText={set("past_experience")} placeholder={t("careers.pastExperiencePlaceholder")} multiline />
              <Field label={t("careers.whyHireYou")} value={form.why_hire_you} onChangeText={set("why_hire_you")} placeholder={t("careers.whyHireYouPlaceholder")} multiline />
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("careers.submitApplication")}
                accessibilityState={{ disabled: submitting, busy: submitting }}
                style={[styles.submitBtn, submitting && { opacity: 0.6 }]}
                onPress={submit}
                disabled={submitting}
              >
                {submitting ? (
                  <ActivityIndicator size="small" color="#000000" />
                ) : (
                  <>
                    <Icon name="Send" size={15} color="#000000" />
                    <Text style={styles.submitText}>{t("careers.submitApplication")}</Text>
                  </>
                )}
              </Pressable>
            </View>
          )}

          {role === "bdm" ? (
            <>
              <SectionBlock title={t("careers.aboutTheRole")}>
                <Text style={styles.paragraph}>{t("careers.bdmAbout")}</Text>
              </SectionBlock>

              <SectionBlock title={t("careers.keyResponsibilities")}>
                <View style={{ gap: 10 }}>{bdmResponsibilities.map((r, i) => <Bullet key={i} {...r} />)}</View>
              </SectionBlock>

              <SectionBlock title={t("careers.whatWereLooking")}>
                <View style={{ gap: 10 }}>{bdmRequirements.map((text, i) => <Bullet key={i} icon="CircleCheckBig" text={text} />)}</View>
              </SectionBlock>

              <SectionBlock title={t("careers.compensation")}>
                <Text style={styles.paragraph}>{t("careers.bdmComp")}</Text>
              </SectionBlock>
            </>
          ) : (
            <>
              <SectionBlock title={t("careers.aboutTheRole")}>
                <Text style={styles.paragraph}>{t("careers.ambassadorAbout")}</Text>
              </SectionBlock>

              <SectionBlock title={t("careers.keyResponsibilities")}>
                <View style={{ gap: 10 }}>{ambassadorResponsibilities.map((r, i) => <Bullet key={i} {...r} />)}</View>
              </SectionBlock>

              <SectionBlock title={t("careers.whatWereLooking")}>
                <View style={{ gap: 10 }}>{ambassadorRequirements.map((text, i) => <Bullet key={i} icon="CircleCheckBig" text={text} />)}</View>
              </SectionBlock>

              <SectionBlock title={t("careers.compensation")}>
                <Text style={styles.paragraph}>{t("careers.ambassadorComp")}</Text>
              </SectionBlock>
            </>
          )}
        </PageSection>

        {/* Footer */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>
            {t("careers.footerText")}{" "}
            <Text style={styles.footerLink} onPress={() => Linking.openURL(`mailto:${SUPPORT_MAIL}`)}>
              {SUPPORT_MAIL}
            </Text>
          </Text>
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: "#010305" },
  content: { width: "100%", maxWidth: 672, alignSelf: "center", paddingTop: 4 },
  intro: { color: "#D4D4D8", fontSize: 13, lineHeight: 20, marginBottom: 12, paddingHorizontal: 16 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 12, marginHorizontal: 16, marginBottom: 12 },
  choice: {
    flexBasis: 256, flexGrow: 1, flexShrink: 1, flexDirection: "row", alignItems: "center",
    gap: 12, padding: 16, borderRadius: 16, backgroundColor: "#18181B", borderWidth: 1, borderColor: "#52525B",
  },
  selectedChoice: { backgroundColor: "#FFFFFF", borderColor: "#FFFFFF" },
  choiceTitle: { fontSize: 16, fontWeight: "700" },
  roleHeading: { flexGrow: 1, flexBasis: 200, flexShrink: 1 },
  roleHead: { flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", gap: 12, marginBottom: 10 },
  roleTitle: { color: "#FFFFFF", fontSize: 20, fontWeight: "700" },
  roleCategory: { opacity: 0.8, fontSize: 12, marginBottom: 4 },
  openBadge: {
    maxWidth: "100%",
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.20)",
  },
  openBadgeText: { color: "#F4F4F5", fontSize: 12, fontWeight: "600" },
  tagsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 18 },
  tag: {
    maxWidth: "100%",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  tagText: { flexShrink: 1, color: "#D4D4D8", fontSize: 12 },
  sectionTitle: { color: "#FFFFFF", fontSize: 16, fontWeight: "600", marginBottom: 10 },
  paragraph: { color: "#D4D4D8", fontSize: 14, lineHeight: 22 },
  bulletRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
  bulletText: { flex: 1, color: "#D4D4D8", fontSize: 14, lineHeight: 22 },
  applyBtn: {
    marginBottom: 20,
    minHeight: 44,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  applyLabel: { flexShrink: 1, textAlign: "center", fontSize: 14, fontWeight: "600" },
  form: { marginBottom: 24, paddingTop: 18, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)", gap: 14 },
  formTitle: { color: "#FFFFFF", fontSize: 14, fontWeight: "600" },
  fieldLabel: { color: "#D4D4D8", fontSize: 13 },
  input: {
    backgroundColor: "rgba(255,255,255,0.05)",
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.10)",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#FFFFFF",
    fontSize: 14,
  },
  inputMultiline: { minHeight: 100, textAlignVertical: "top" },
  submitBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 48,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    backgroundColor: "#FFFFFF",
    marginTop: 4,
  },
  submitText: { flexShrink: 1, textAlign: "center", color: "#000000", fontSize: 14, fontWeight: "700" },
  footer: { marginTop: 12, alignItems: "center", paddingHorizontal: 16 },
  footerText: { color: "#A1A1AA", fontSize: 12, textAlign: "center" },
  footerLink: { color: "#D4D4D8", textDecorationLine: "underline" },
});
