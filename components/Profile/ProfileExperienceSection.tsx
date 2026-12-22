/**
 * Edit profile > Experience: where you work or worked. Company, title, dates
 * and a logo from your gallery, optionally tagging the company's Riftn
 * account. Shown as a strip of logos under your bio. Same as web's
 * settings/ProfileExperienceSetting.
 *
 * Saves on its own as you go (5 s after typing, at once for a logo, date,
 * switch or tag) and each time a job is removed.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import CustomSwitch from "../ui/CustomSwitch";
import PrimaryButton from "../ui/PrimaryButton";
import AutoSaveStatus from "../ui/AutoSaveStatus";
import { useAutoSave, AUTO_SAVE_TYPING_MS } from "../../hooks/useAutoSave";
import Avatar from "../common/Avatar";
import { ExperienceLogo, ExperienceRowBody } from "./ProfileExperience";
import { useUser, useAuthActions } from "../../context/AuthContext";
import { openCroppedImagePicker } from "../../libs/assets.util";
import { runWithPermissions } from "../../libs/permissions.util";
import { getAvatarUrl } from "../../libs/misc";
import { toastError, toastSuccess } from "../../libs/toast";
import { usersSearch } from "../../services/user.service";
import { saveExperience, uploadExperienceLogo } from "../../services/profile-experience.service";
import {
  MAX_COMPANY,
  MAX_EXPERIENCE,
  MAX_TITLE,
  formatMonth,
  readExperience,
  sortExperience,
  type ExperienceEntry,
} from "../../libs/profile-experience";

const MUTED = "#A1A1AA";
const pad = (n: number) => String(n).padStart(2, "0");

type Tag = { address: string; username?: string; displayName?: string; avatarImageUrl?: string };
type Draft = {
  company: string;
  title: string;
  start: string | null;
  current: boolean;
  end: string | null;
  logo: string | null;
  /** A picked picture waiting to upload. */
  logoUri: string | null;
  tag: Tag | null;
};

const draftOf = (entry?: ExperienceEntry | null): Draft => ({
  company: entry?.company ?? "",
  title: entry?.title ?? "",
  start: entry?.start ?? null,
  current: entry ? !entry.end : true,
  end: entry?.end ?? null,
  logo: entry?.logo ?? null,
  logoUri: null,
  tag: entry?.account ? { address: entry.account, username: entry.accountUsername ?? undefined } : null,
});

export default function ProfileExperienceSection() {
  const { t } = useTranslation();
  const user = useUser();
  const { patchUser } = useAuthActions();
  const stored = useMemo(() => readExperience((user as any)?.experience), [(user as any)?.experience]);
  const [list, setList] = useState<ExperienceEntry[]>(stored);
  const [editing, setEditing] = useState<{ index: number | null } | null>(null);
  const [saving, setSaving] = useState(false);
  const storedKey = JSON.stringify(stored);

  useEffect(() => {
    setList(stored);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storedKey]);

  const persist = async (next: ExperienceEntry[], done?: string): Promise<ExperienceEntry[] | null> => {
    setSaving(true);
    try {
      const saved = await saveExperience(next);
      setList(saved);
      await patchUser({ experience: saved } as any);
      if (done) toastSuccess(done);
      return saved;
    } catch (error) {
      toastError((error as Error)?.message || t("experience.failed", { defaultValue: "That didn't save. Try again." }));
      return null;
    } finally {
      setSaving(false);
    }
  };

  return (
    <View className="mt-2" testID="edit-profile-experience">
      <Text className="text-neutral-400 text-xs font-medium mb-1.5">{t("experience.title", { defaultValue: "Experience" })}</Text>
      <Text className="text-neutral-500 text-xs mb-3">{t("experience.hint", { defaultValue: "Where you work or worked. The logos show under your bio." })}</Text>
      <ExperienceList
        list={list}
        disabled={saving}
        onOpen={(index) => setEditing({ index })}
        onRemove={(index) => void persist(list.filter((_, i) => i !== index), t("experience.removed", { defaultValue: "Job removed" }))}
      />
      {list.length < MAX_EXPERIENCE && (
        <TouchableOpacity
          onPress={() => setEditing({ index: null })}
          accessibilityRole="button"
          activeOpacity={0.7}
          testID="experience-add"
          className={`self-start flex-row items-center h-10 pl-3 pr-4 rounded-full border border-white/10 ${list.length > 0 ? "mt-3" : ""}`}
          style={{ gap: 6 }}
        >
          <Icon name="Plus" size={16} color="#E4E4E7" />
          <Text className="text-white text-sm font-medium">{t("experience.add", { defaultValue: "Add experience" })}</Text>
        </TouchableOpacity>
      )}
      {editing && (
        <ExperienceFormSheet
          initial={editing.index == null ? null : list[editing.index]}
          saving={saving}
          onClose={() => setEditing(null)}
          onRemove={
            editing.index == null
              ? undefined
              : async () => {
                  const ok = await persist(list.filter((_, i) => i !== editing.index), t("experience.removed", { defaultValue: "Job removed" }));
                  if (ok) setEditing(null);
                }
          }
          onSave={async (entry) => {
            // Saved as you go: a new job becomes a saved one after its first
            // save, so later changes edit it instead of adding it again.
            const next = editing.index == null ? [...list, entry] : list.map((e, i) => (i === editing.index ? entry : e));
            const saved = await persist(sortExperience(next));
            if (!saved) return false;
            const at = saved.findIndex((e) => e.company === entry.company && e.title === entry.title && e.start === entry.start);
            setEditing((cur) => (cur ? { index: at >= 0 ? at : cur.index } : cur));
            return true;
          }}
        />
      )}
    </View>
  );
}

/** The saved jobs, each opening its form. */
export function ExperienceList({
  list,
  disabled,
  onOpen,
  onRemove,
}: {
  list: ExperienceEntry[];
  disabled?: boolean;
  onOpen: (index: number) => void;
  onRemove: (index: number) => void;
}) {
  const { t } = useTranslation();
  if (!list.length) return null;
  return (
    <View style={{ gap: 8 }}>
      {list.map((entry, index) => (
        <View key={`${entry.company}-${entry.start}-${index}`} className="flex-row items-center" style={{ gap: 8 }}>
          <TouchableOpacity
            disabled={disabled}
            activeOpacity={0.8}
            onPress={() => onOpen(index)}
            accessibilityRole="button"
            className="flex-1 flex-row items-center rounded-xl border border-white/10 bg-white/5 px-3 py-2.5"
            style={{ gap: 12, minWidth: 0 }}
          >
            <ExperienceRowBody entry={entry} logoSize={40} />
            <Icon name="ChevronRight" size={16} color={MUTED} />
          </TouchableOpacity>
          <TouchableOpacity
            disabled={disabled}
            onPress={() => onRemove(index)}
            accessibilityRole="button"
            accessibilityLabel={`${t("experience.remove", { defaultValue: "Remove job" })} ${entry.company}`}
            activeOpacity={0.6}
            className="w-11 h-12 items-center justify-center rounded-xl"
            style={{ flexShrink: 0 }}
          >
            <Icon name="Trash" size={18} color={MUTED} />
          </TouchableOpacity>
        </View>
      ))}
    </View>
  );
}

const inputClass = "h-11 rounded-xl border border-white/10 bg-white/5 px-3 text-white text-base";

/** The add / edit form for one job, in a bottom sheet. */
export function ExperienceFormSheet({
  initial,
  saving,
  onClose,
  onSave,
  onRemove,
}: {
  initial: ExperienceEntry | null;
  saving: boolean;
  onClose: () => void;
  /** Resolves false when the save failed. */
  onSave: (entry: ExperienceEntry) => Promise<boolean | void> | boolean | void;
  onRemove?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const locale = i18n.language || "en";
  const [draft, setDraft] = useState<Draft>(() => draftOf(initial));
  const [uploading, setUploading] = useState(false);
  const [picking, setPicking] = useState<"start" | "end" | null>(null);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  const pickLogo = async () => {
    try {
      await runWithPermissions(["photos"], async () => {
        const picked = await openCroppedImagePicker({ width: 512, height: 512, circle: false, quality: 0.9, forceJpg: true });
        if (picked) set({ logoUri: picked });
      });
    } catch {
      // Cancelled.
    }
  };

  // What is missing before this job can save, or null when it is complete.
  const problem = (d: Draft): string | null => {
    if (!d.company.trim()) return t("experience.needCompany", { defaultValue: "Add the company name" });
    if (!d.title.trim()) return t("experience.needTitle", { defaultValue: "Add your title" });
    if (!d.start) return t("experience.needStart", { defaultValue: "Pick when you started" });
    if (!d.current && !d.end) return t("experience.needEnd", { defaultValue: 'Pick when you finished, or switch on "I work here now"' });
    if (!d.current && d.end && d.end < d.start) return t("experience.endBeforeStart", { defaultValue: "The end date is before the start date" });
    return null;
  };
  const logoKey = (d: Draft) => (d.logoUri ? `file:${d.logoUri}` : d.logo);
  const keyOfDraft = (d: Draft) =>
    JSON.stringify([d.company.trim(), d.title.trim(), d.start, d.current, d.current ? null : d.end, logoKey(d), d.tag?.username || d.tag?.address || null]);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const [savedKey, setSavedKey] = useState(() => keyOfDraft(draftOf(initial)));
  const draftKey = keyOfDraft(draft);
  const changed = draftKey !== savedKey;
  const missing = changed ? problem(draft) : null;

  const submit = async (): Promise<boolean> => {
    const d = draftRef.current;
    if (problem(d)) return false;
    let logo = d.logo;
    if (d.logoUri) {
      setUploading(true);
      try {
        logo = await uploadExperienceLogo(d.logoUri);
        // Uploaded once: later saves reuse the address.
        setDraft((cur) => (cur.logoUri === d.logoUri ? { ...cur, logo, logoUri: null } : cur));
      } catch (error) {
        toastError((error as Error)?.message || t("experience.logoFailed", { defaultValue: "That logo didn't upload. Try another picture." }));
        return false;
      } finally {
        setUploading(false);
      }
    }
    const ok = await onSave({
      company: d.company.trim(),
      title: d.title.trim(),
      start: d.start!,
      end: d.current ? null : d.end,
      logo,
      account: d.tag?.username || d.tag?.address || null,
      accountUsername: d.tag?.username ?? null,
    });
    if (ok === false) return false;
    setSavedKey(keyOfDraft({ ...d, logo, logoUri: null }));
    return true;
  };

  // Typing saves 5 s after the last key; a logo, date, switch or tag at once.
  const pickKey = JSON.stringify([draft.start, draft.current, draft.end, logoKey(draft), draft.tag?.address ?? null]);
  const lastPickRef = useRef(pickKey);
  const pickChanged = lastPickRef.current !== pickKey;
  useEffect(() => { lastPickRef.current = pickKey; });
  const autoSave = useAutoSave({
    pendingKey: changed && !missing ? draftKey : null,
    delay: pickChanged ? 0 : AUTO_SAVE_TYPING_MS,
    save: submit,
  });

  const close = () => {
    // Anything still waiting goes now. A job that can't save yet says why.
    if (changed && missing) toastError(missing);
    else autoSave.flush();
    onClose();
  };

  const busy = saving || uploading;
  const logoShown = draft.logoUri ?? draft.logo;

  return (
    <GlassModal visible onClose={close} presentation="bottom" scrollable>
      <View className="px-5 pt-5 pb-3 flex-row items-center justify-between" style={{ gap: 12 }}>
        <Text className="flex-1 text-white text-base font-semibold">
          {picking === "start"
            ? t("experience.start", { defaultValue: "Started" })
            : picking === "end"
              ? t("experience.end", { defaultValue: "Finished" })
              : initial
                ? t("experience.edit", { defaultValue: "Edit experience" })
                : t("experience.add", { defaultValue: "Add experience" })}
        </Text>
        <AutoSaveStatus status={autoSave.status} onRetry={autoSave.retry} style={{ height: 24 }} />
      </View>
      {picking ? (
        <MonthPicker
          value={picking === "start" ? draft.start : draft.end}
          locale={locale}
          onPick={(ym) => {
            set(picking === "start" ? { start: ym } : { end: ym });
            setPicking(null);
          }}
        />
      ) : (
      <View className="px-5 pb-6" style={{ gap: 16 }} testID="experience-form">
        <View className="flex-row items-center" style={{ gap: 12 }}>
          <ExperienceLogo logo={logoShown} company={draft.company} size={56} radius={10} />
          <TouchableOpacity activeOpacity={0.8} onPress={() => void pickLogo()} accessibilityRole="button">
            <View className="h-10 px-4 rounded-[10px] border border-white/10 bg-white/5 items-center justify-center">
              <Text className="text-white text-sm font-medium">
                {logoShown ? t("experience.changeLogo", { defaultValue: "Change logo" }) : t("experience.addLogo", { defaultValue: "Add logo" })}
              </Text>
            </View>
          </TouchableOpacity>
          {logoShown ? (
            <TouchableOpacity activeOpacity={0.7} onPress={() => set({ logo: null, logoUri: null })} accessibilityRole="button" className="h-10 px-2 justify-center">
              <Text className="text-zinc-300 text-sm">{t("experience.removeLogo", { defaultValue: "Remove" })}</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        <View>
          <Text className="text-white text-sm font-medium mb-1.5">{t("experience.company", { defaultValue: "Company" })}</Text>
          <TextInput
            className={inputClass}
            placeholderTextColor="#6b7280"
            placeholder={t("experience.companyPlaceholder", { defaultValue: "Company name" })}
            value={draft.company}
            maxLength={MAX_COMPANY}
            onChangeText={(company) => set({ company })}
          />
        </View>
        <View>
          <Text className="text-white text-sm font-medium mb-1.5">{t("experience.jobTitle", { defaultValue: "Title" })}</Text>
          <TextInput
            className={inputClass}
            placeholderTextColor="#6b7280"
            placeholder={t("experience.titlePlaceholder", { defaultValue: "Founder, designer, CEO…" })}
            value={draft.title}
            maxLength={MAX_TITLE}
            onChangeText={(title) => set({ title })}
          />
        </View>

        <MonthRow label={t("experience.start", { defaultValue: "Started" })} value={draft.start} locale={locale} onPress={() => setPicking("start")} />
        <View className="flex-row items-center" style={{ gap: 16 }}>
          <Text className="flex-1 text-white text-sm">{t("experience.current", { defaultValue: "I work here now" })}</Text>
          <CustomSwitch
            accessibilityLabel={t("experience.current", { defaultValue: "I work here now" })}
            value={draft.current}
            onValueChange={(current) => set({ current })}
          />
        </View>
        {!draft.current && (
          <MonthRow label={t("experience.end", { defaultValue: "Finished" })} value={draft.end} locale={locale} onPress={() => setPicking("end")} />
        )}

        <AccountTagField tag={draft.tag} onChange={(tag) => set({ tag })} />

        {/* One line, always there, so the buttons never move under a thumb. */}
        <Text accessibilityLiveRegion="polite" style={{ minHeight: 18, fontSize: 12, color: missing ? MUTED : "transparent" }}>
          {missing ?? " "}
        </Text>
        <View className="flex-row" style={{ gap: 8 }}>
          {onRemove ? (
            <TouchableOpacity activeOpacity={0.8} disabled={busy} onPress={onRemove} accessibilityRole="button" style={{ flex: 1 }}>
              <View className="h-[42px] rounded-[10px] border border-white/10 bg-white/5 items-center justify-center">
                <Text className="text-red-500 text-sm font-semibold">{t("experience.remove", { defaultValue: "Remove job" })}</Text>
              </View>
            </TouchableOpacity>
          ) : null}
          <PrimaryButton
            title={t("autoSave.done", { defaultValue: "Done" })}
            onPress={close}
            loading={uploading}
            style={{ flex: 1 }}
          />
        </View>
      </View>
      )}
    </GlassModal>
  );
}

function MonthRow({ label, value, locale, onPress }: { label: string; value: string | null; locale: string; onPress: () => void }) {
  const { t } = useTranslation();
  return (
    <View>
      <Text className="text-white text-sm font-medium mb-1.5">{label}</Text>
      <TouchableOpacity activeOpacity={0.8} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
        <View className="h-11 rounded-xl border border-white/10 bg-white/5 px-3 flex-row items-center justify-between">
          <Text className={value ? "text-white text-base" : "text-zinc-500 text-base"}>
            {value ? formatMonth(value, locale) : t("experience.pickMonth", { defaultValue: "Pick a month" })}
          </Text>
          <Icon name="ChevronDown" size={16} color={MUTED} />
        </View>
      </TouchableOpacity>
    </View>
  );
}

/** A year row and a grid of twelve months, shown in place of the form. */
function MonthPicker({
  value,
  locale,
  onPick,
}: {
  value: string | null;
  locale: string;
  onPick: (ym: string) => void;
}) {
  const thisYear = new Date().getFullYear();
  const [year, setYear] = useState(() => (value ? Number(value.slice(0, 4)) : thisYear));
  const years = useMemo(() => Array.from({ length: thisYear + 2 - 1950 }, (_, i) => thisYear + 1 - i), [thisYear]);
  const months = useMemo(
    () => Array.from({ length: 12 }, (_, i) => ({ value: pad(i + 1), label: formatMonth(`2024-${pad(i + 1)}`, locale).replace(/\s*2024\s*/, "").trim() })),
    [locale],
  );
  return (
    <View testID="experience-month-picker">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 20, gap: 8 }} keyboardShouldPersistTaps="handled">
        {years.map((y) => {
          const on = y === year;
          return (
            <TouchableOpacity key={y} activeOpacity={0.8} onPress={() => setYear(y)} accessibilityRole="button" accessibilityState={{ selected: on }}>
              <View className={`h-9 px-3 rounded-lg items-center justify-center ${on ? "bg-white" : "border border-white/10 bg-white/5"}`}>
                <Text className={on ? "text-black text-sm font-semibold" : "text-white text-sm"}>{y}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </ScrollView>
      <View className="px-5 pt-4 pb-6 flex-row flex-wrap" style={{ gap: 8 }}>
        {months.map((m) => {
          const ym = `${year}-${m.value}`;
          const on = ym === value;
          return (
            <TouchableOpacity key={m.value} activeOpacity={0.8} onPress={() => onPick(ym)} accessibilityRole="button" style={{ width: "31.5%" }}>
              <View className={`h-11 rounded-[10px] items-center justify-center ${on ? "bg-white" : "border border-white/10 bg-white/5"}`}>
                <Text className={on ? "text-black text-sm font-semibold" : "text-white text-sm"}>{m.label}</Text>
              </View>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
}

/** Optional: the company's own Riftn account, found by name. */
function AccountTagField({ tag, onChange }: { tag: Tag | null; onChange: (tag: Tag | null) => void }) {
  const { t } = useTranslation();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Tag[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const q = query.trim().replace(/^@/, "");
    if (q.length < 2) {
      setResults([]);
      return;
    }
    let live = true;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res: any = await usersSearch(q);
        const arr = (res?.data?.result || res?.result || []) as any[];
        if (!live) return;
        setResults(
          arr
            .map((u) => ({
              address: String(u.address || "").toLowerCase(),
              username: u.username || undefined,
              displayName: u.displayName || undefined,
              avatarImageUrl: u.avatarImageUrl || undefined,
            }))
            .filter((u) => u.address)
            .slice(0, 6),
        );
      } catch {
        if (live) setResults([]);
      } finally {
        if (live) setLoading(false);
      }
    }, 300);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query]);

  return (
    <View>
      <Text className="text-white text-sm font-medium mb-1.5">{t("experience.tag", { defaultValue: "Company's Riftn account" })}</Text>
      {tag ? (
        <View className="h-11 rounded-xl border border-white/10 bg-white/5 pl-2 pr-1 flex-row items-center" style={{ gap: 8 }}>
          <Avatar uri={getAvatarUrl(tag.avatarImageUrl)} size={28} name={tag.username || tag.address} />
          <Text className="flex-1 text-white text-sm" numberOfLines={1}>@{tag.username || tag.address}</Text>
          <TouchableOpacity
            onPress={() => onChange(null)}
            accessibilityRole="button"
            accessibilityLabel={t("experience.untag", { defaultValue: "Remove tag" })}
            className="w-9 h-9 items-center justify-center"
          >
            <Icon name="X" size={16} color={MUTED} />
          </TouchableOpacity>
        </View>
      ) : (
        <>
          <View className="flex-row items-center">
            <TextInput
              className={`${inputClass} flex-1`}
              placeholderTextColor="#6b7280"
              placeholder={t("experience.tagPlaceholder", { defaultValue: "Optional: search @username" })}
              value={query}
              autoCapitalize="none"
              autoCorrect={false}
              onChangeText={setQuery}
            />
            {loading ? <ActivityIndicator size="small" color={MUTED} style={{ position: "absolute", right: 12 }} /> : null}
          </View>
          {results.length > 0 && (
            <View className="mt-2 rounded-xl border border-white/10 overflow-hidden">
              {results.map((u, i) => (
                <TouchableOpacity
                  key={u.address}
                  activeOpacity={0.7}
                  onPress={() => {
                    onChange(u);
                    setQuery("");
                    setResults([]);
                  }}
                  accessibilityRole="button"
                  className={`flex-row items-center px-3 py-2${i > 0 ? " border-t border-white/10" : ""}`}
                  style={{ gap: 12 }}
                >
                  <Avatar uri={getAvatarUrl(u.avatarImageUrl)} size={32} name={u.displayName || u.username || u.address} />
                  <View className="flex-1" style={{ minWidth: 0 }}>
                    <Text className="text-white text-sm font-semibold" numberOfLines={1}>{u.displayName || u.username || u.address}</Text>
                    {u.username ? <Text className="text-zinc-400 text-xs" numberOfLines={1}>@{u.username}</Text> : null}
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}
          <Text className="text-neutral-500 text-xs mt-1.5">{t("experience.tagHint", { defaultValue: "People can tap the logo to open it." })}</Text>
        </>
      )}
    </View>
  );
}
