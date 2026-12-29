/**
 * Who can open a file or folder, what they can do and when the link stops.
 * The app side of the website's My Files share sheet: Only me, Anyone with
 * the link, Chosen people (@usernames) or Public on my profile. Program files
 * (.exe, .apk and the like) stay with their owner. Copy link is the
 * main action; the phone's own share sheet sits beside it.
 */
import React, { useEffect, useMemo, useState } from "react";
import { Pressable, Share, StyleSheet, Text, TextInput, View } from "react-native";
import * as Clipboard from "expo-clipboard";
import { useTranslation } from "react-i18next";
import Icon, { type IconName } from "../ui/Icon";
import CustomSwitch from "../ui/CustomSwitch";
import SwitchLine from "../ui/SwitchLine";
import { KitButton, useKitColors } from "../page/PageKit";
import { toastError, toastSuccess } from "../../libs/toast";
import {
  driveApi,
  isProgramFile,
  shareUrl,
  type DriveShare,
  type DriveShareMode,
  type DriveShareRole,
} from "../../services/drive.service";
import { FILES_INK, FilesSheet, SheetRow, errorText } from "./FilesParts";

export interface ShareTarget {
  kind: "file" | "folder";
  id: string;
  name: string;
}

type ModeChoice = "none" | DriveShareMode;
type Expiry = "never" | "1d" | "7d" | "30d";

const parsePeople = (text: string) => text.split(/[\s,]+/).map((p) => p.replace(/^@/, "")).filter(Boolean);

export default function ShareSheet({ target, onClose, onChanged }: {
  target: ShareTarget | null;
  onClose: () => void;
  onChanged?: () => void;
}) {
  const { t } = useTranslation();
  const c = useKitColors();
  const [shares, setShares] = useState<DriveShare[]>([]);
  const [mode, setMode] = useState<ModeChoice>("none");
  const [role, setRole] = useState<DriveShareRole>("download");
  const [expires, setExpires] = useState<Expiry>("never");
  const [usePassword, setUsePassword] = useState(false);
  const [password, setPassword] = useState("");
  const [people, setPeople] = useState("");
  const [busy, setBusy] = useState(false);
  // Keep drawing the last target while the sheet slides away.
  const last = React.useRef<ShareTarget | null>(null);
  if (target) last.current = target;
  const shown = target ?? last.current;
  const program = !!shown && shown.kind === "file" && isProgramFile(shown.name);

  useEffect(() => {
    if (!target) return;
    setMode("none"); setPassword(""); setUsePassword(false); setPeople(""); setExpires("never"); setRole("download");
    setShares([]);
    if (target.kind !== "file") return;
    let live = true;
    driveApi.info(target.id).then((info) => {
      if (!live) return;
      setShares(info.shares);
      const s = info.shares[0];
      if (s) { setMode(s.mode); setRole(s.role); }
    }).catch(() => undefined);
    return () => { live = false; };
  }, [target]);

  const current = useMemo(() => shares.find((s) => s.mode === mode) || null, [shares, mode]);

  if (!shown) return null;

  const modes: { id: ModeChoice; icon: IconName; label: string; hint: string; disabled?: boolean }[] = [
    { id: "none", icon: "Lock", label: t("myFiles.modeOnlyMe"), hint: t("myFiles.modeOnlyMeHint") },
    { id: "link", icon: "Link2", label: t("myFiles.modeLink"), hint: t("myFiles.modeLinkHint"), disabled: program },
    { id: "people", icon: "Users", label: t("myFiles.modePeople"), hint: t("myFiles.modePeopleHint"), disabled: program },
    { id: "public", icon: "Globe", label: t("myFiles.modePublic"), hint: t("myFiles.modePublicHint"), disabled: program },
  ];

  const roles: { id: DriveShareRole; label: string }[] = [
    { id: "view", label: t("myFiles.roleView") },
    { id: "download", label: t("myFiles.roleDownload") },
    ...(shown.kind === "folder" && mode === "people" ? [{ id: "add" as const, label: t("myFiles.roleAdd") }] : []),
  ];

  const expiries: { id: Expiry; label: string }[] = [
    { id: "never", label: t("myFiles.expNever") },
    { id: "1d", label: t("myFiles.exp1d") },
    { id: "7d", label: t("myFiles.exp7d") },
    { id: "30d", label: t("myFiles.exp30d") },
  ];

  /** Saves the choice and hands back the link's slug. */
  const save = async (): Promise<string | null> => {
    if (mode === "none") return null;
    if (current) {
      const updated = await driveApi.updateShare(current.id, {
        role,
        expires,
        people: mode === "people" ? parsePeople(people) : undefined,
      });
      setShares((list) => list.map((s) => (s.id === updated.id ? updated : s)));
      return updated.slug;
    }
    const created = await driveApi.createShare({
      ...(shown.kind === "file" ? { fileId: shown.id } : { folderId: shown.id }),
      mode,
      role,
      expires,
      password: usePassword && password ? password : undefined,
      people: mode === "people" ? parsePeople(people) : undefined,
    });
    setShares((list) => [...list, created]);
    return created.slug;
  };

  const stopSharing = async () => {
    if (busy) return;
    setBusy(true);
    try {
      for (const s of shares) await driveApi.deleteShare(s.id);
      setShares([]);
      if (shares.length) toastSuccess(t("myFiles.sharingStopped"));
      onChanged?.();
      onClose();
    } catch (err) {
      toastError(errorText(t, err));
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const slug = await save();
      if (slug) {
        await Clipboard.setStringAsync(shareUrl(slug));
        toastSuccess(t("myFiles.linkCopied"));
      }
      onChanged?.();
    } catch (err) {
      toastError(errorText(t, err));
    } finally {
      setBusy(false);
    }
  };

  const shareOut = async () => {
    if (busy) return;
    setBusy(true);
    let url: string | null = null;
    try {
      const slug = await save();
      if (slug) url = shareUrl(slug);
      onChanged?.();
    } catch (err) {
      toastError(errorText(t, err));
    } finally {
      setBusy(false);
    }
    if (url) {
      try { await Share.share({ message: url, url }); } catch { /* closed */ }
    }
  };

  const field = [styles.input, { backgroundColor: c.chipBg, borderColor: c.hairline }];

  return (
    <FilesSheet visible={!!target} onClose={onClose} title={t("myFiles.shareTitle", { name: shown.name })} subtitle={t("myFiles.shareBody")}>
      {modes.map((m, i) => {
        const on = mode === m.id;
        return (
          <SheetRow
            key={m.id}
            icon={<Icon name={m.icon} size={18} color="#FFFFFF" />}
            label={m.label}
            hint={m.hint}
            disabled={m.disabled}
            last={i === modes.length - 1}
            onPress={() => setMode(m.id)}
            right={
              <View style={[styles.radio, on ? { backgroundColor: "#FFFFFF", borderColor: "transparent" } : { borderColor: "rgba(255,255,255,0.3)" }]}>
                {on ? <Icon name="Check" size={12} color="#0B0B0C" strokeWidth={3} /> : null}
              </View>
            }
          />
        );
      })}
      {program ? <Text style={styles.note}>{t("myFiles.programNoShare")}</Text> : null}
      {current?.paused && current.pausedReason === "report" ? <Text style={[styles.note, { color: FILES_INK.warn }]}>{t("myFiles.linkPausedReport")}</Text> : null}

      {mode === "people" ? (
        <TextInput
          value={people}
          onChangeText={setPeople}
          placeholder={current?.people.length ? current.people.map((p) => `@${p}`).join(", ") : t("myFiles.peoplePlaceholder")}
          placeholderTextColor="#71717A"
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel={t("myFiles.modePeople")}
          style={[field, { marginTop: 12 }]}
        />
      ) : null}

      {mode !== "none" ? (
        <>
          <Text style={styles.label}>{t("myFiles.linkCan")}</Text>
          <Segments items={roles} value={role} onChange={setRole} />
          <Text style={styles.label}>{t("myFiles.linkStops")}</Text>
          <Segments items={expiries} value={expires} onChange={setExpires} />
          {!current ? (
            <View style={{ marginTop: 16 }}>
              <SwitchLine style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.switchLabel}>{t("myFiles.password")}</Text>
                  <Text style={styles.switchHint}>{t("myFiles.passwordHint")}</Text>
                </View>
                <CustomSwitch value={usePassword} onValueChange={setUsePassword} accessibilityLabel={t("myFiles.password")} />
              </SwitchLine>
              {usePassword ? (
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  placeholder={t("myFiles.passwordPlaceholder")}
                  placeholderTextColor="#71717A"
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                  style={[field, { marginTop: 8 }]}
                />
              ) : null}
            </View>
          ) : null}
          <View style={styles.actions}>
            <KitButton
              label={t("myFiles.copyLink")}
              icon={<Icon name="Copy" size={16} color="#0B0B0C" />}
              onPress={copyLink}
              disabled={busy}
              style={{ flex: 1 }}
            />
            <KitButton
              label={t("myFiles.share")}
              variant="quiet"
              icon={<Icon name="Share2" size={16} color="#FFFFFF" />}
              onPress={shareOut}
              disabled={busy}
            />
          </View>
        </>
      ) : (
        <KitButton
          label={shares.length ? t("myFiles.stopSharing") : t("myFiles.done")}
          onPress={stopSharing}
          disabled={busy}
          style={{ marginTop: 20 }}
        />
      )}
    </FilesSheet>
  );
}

function Segments<T extends string>({ items, value, onChange }: { items: { id: T; label: string }[]; value: T; onChange: (id: T) => void }) {
  const c = useKitColors();
  return (
    <View style={[styles.segments, { backgroundColor: c.chipBg }]} accessibilityRole="radiogroup">
      {items.map((it) => {
        const on = it.id === value;
        return (
          <Pressable
            key={it.id}
            onPress={() => onChange(it.id)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={[styles.segment, on && { backgroundColor: c.activeBg }]}
          >
            <Text style={[styles.segmentText, { color: on ? c.activeInk : "rgba(255,255,255,0.72)" }]} numberOfLines={1}>{it.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  note: { color: "#A1A1AA", fontSize: 12.5, lineHeight: 17, marginTop: 8 },
  input: { height: 44, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, color: "#FFFFFF", fontSize: 16 },
  label: { color: "#D4D4D8", fontSize: 13, fontWeight: "600", marginTop: 16, marginBottom: 8 },
  segments: { flexDirection: "row", borderRadius: 12, padding: 4, gap: 4 },
  segment: { flex: 1, minHeight: 36, borderRadius: 8, alignItems: "center", justifyContent: "center", paddingHorizontal: 6 },
  segmentText: { fontSize: 13, fontWeight: "600" },
  switchRow: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 44 },
  switchLabel: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  switchHint: { color: "#A1A1AA", fontSize: 13 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  actions: { flexDirection: "row", gap: 8, marginTop: 20 },
});
