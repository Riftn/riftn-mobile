/** Pick the file for a post: one already in My Files, or a new upload, which lands in My Files too. */
import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import PageContentSkeleton from "../common/PageContentSkeleton";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system/legacy";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { FilesSheet, SheetRow, errorText } from "../files/FilesParts";
import { KitButton, useKitColors } from "../page/PageKit";
import { FileFace } from "../PostFile/FileParts";
import { queueUploads, subscribeUploads, type UploadJob } from "../../libs/driveUploads";
import { toastError } from "../../libs/toast";
import { driveApi, formatBytes, isProgramFile, type DriveFile } from "../../services/drive.service";
import { shownAs, type PostFileDraft } from "../../services/post-files.service";
import SheetEmpty from "../ui/SheetEmpty";

/** Bigger than this, a picture or video already in My Files stays a file: it would have to come down first. */
const FETCH_LIMIT = 200_000_000;

export interface PickedFile {
  uri: string;
  name: string;
  size: number;
  mimeType: string;
}

interface Props {
  onClose: () => void;
  onPick: (file: PostFileDraft) => void;
  /** Offered every picture and video first. True when the post shows it, false to go on as a file. */
  onMedia?: (file: PickedFile, asFile?: PostFileDraft) => Promise<boolean>;
  /** Start by uploading this one as a file. */
  first?: PickedFile | null;
}

export default function PostFilePicker({ onClose, onPick, onMedia, first }: Props) {
  const { t } = useTranslation();
  const c = useKitColors();
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [path, setPath] = useState<{ id: string; name: string }[]>([]);
  const [job, setJob] = useState<UploadJob | null>(null);
  const jobKey = useRef<string | null>(null);
  const folder = path[path.length - 1];
  const here = folder?.id ?? null;

  useEffect(() => {
    const id = setTimeout(() => setQuery(q.trim()), 250);
    return () => clearTimeout(id);
  }, [q]);
  const { data, isLoading, isError, refetch } = useQuery({
    queryKey: ["post-file-picker", here, query],
    queryFn: () => driveApi.list({ folderId: query ? null : here, q: query, filter: "all", sort: "recent" }),
    staleTime: 0,
  });

  const draftOf = (f: DriveFile): PostFileDraft => ({ fileId: f.id, name: f.name, size: f.size, mime: f.mime, kind: f.kind, price: "" });
  const pick = (f: DriveFile) => onPick(draftOf(f));
  const [opening, setOpening] = useState<string | null>(null);
  const pickSaved = async (f: DriveFile) => {
    const type = shownAs(f.name, f.mime);
    if (!onMedia || !type || f.size > FETCH_LIMIT) { pick(f); return; }
    setOpening(f.id);
    try {
      const { url } = await driveApi.download(f.id, true);
      const ext = f.name.includes(".") ? f.name.split(".").pop() : type.split("/")[1];
      const got = await FileSystem.downloadAsync(url, `${FileSystem.cacheDirectory}post-${f.id}.${ext}`);
      if (got.status !== 200) throw new Error(String(got.status));
      if (await onMedia({ uri: got.uri, name: f.name, size: f.size, mimeType: type }, draftOf(f))) return;
    } catch {
      // It can't be opened here, so it goes on as a file.
    } finally {
      setOpening(null);
    }
    pick(f);
  };
  const pickRef = useRef(pick);
  pickRef.current = pick;
  useEffect(() => subscribeUploads((jobs) => {
    const mine = jobs.find((j) => j.key === jobKey.current);
    if (!mine) return;
    setJob(mine);
    if (mine.state === "saved" && mine.file) { jobKey.current = null; pickRef.current(mine.file); }
  }), []);

  const send = (file: PickedFile) => {
    [jobKey.current] = queueUploads([file], here);
  };
  const started = useRef(false);
  useEffect(() => {
    if (!first || started.current) return;
    started.current = true;
    send(first);
    // Once, for the file it was opened with.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first]);

  const upload = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({ multiple: false, copyToCacheDirectory: true, type: "*/*" });
      const a = res.canceled ? null : res.assets?.[0];
      if (!a) return;
      const type = shownAs(a.name, a.mimeType);
      if (type && await onMedia?.({ uri: a.uri, name: a.name, size: a.size ?? 0, mimeType: type })) return;
      if (isProgramFile(a.name)) { toastError(t("postFile.noPrograms")); return; }
      send({ uri: a.uri, name: a.name, size: a.size ?? 0, mimeType: a.mimeType ?? "" });
    } catch (err) {
      toastError(errorText(t, err));
    }
  };

  const busy = !!job && (job.state === "uploading" || job.state === "waiting" || job.state === "offline");
  const line = job?.state === "full" ? t("myFiles.errFull")
    : job?.state === "too_big" ? t("postFile.tooBig")
      : job?.state === "failed" ? errorText(t, job.error)
        : busy ? `${job.name} · ${formatBytes(job.size)}` : t("postFile.keeps");
  const folders = data?.folders ?? [];
  const files = (data?.files ?? []).filter((f) => f.status === "ready");

  return (
    <FilesSheet visible onClose={onClose} title={t("postFile.pickTitle")} subtitle={t("postFile.pickBody")}>
      <KitButton
        label={busy ? t("postFile.uploading", { pct: Math.floor(job.progress * 100) }) : t("postFile.upload")}
        disabled={busy}
        icon={busy ? undefined : <Icon name="Upload" size={16} color={c.primaryInk} />}
        onPress={() => void upload()}
      />
      <Text style={styles.line} numberOfLines={1}>{line}</Text>
      <TextInput
        value={q}
        onChangeText={setQ}
        placeholder={t("myFiles.search")}
        placeholderTextColor="rgba(255,255,255,0.6)"
        accessibilityLabel={t("myFiles.search")}
        autoCorrect={false}
        style={[styles.search, { backgroundColor: c.chipBg, borderColor: c.hairline }]}
      />
      <View style={{ marginTop: 8, minHeight: 224 }}>
        {folder && !query ? (
          <SheetRow last icon={<Icon name="ChevronLeft" size={20} color="#FFFFFF" />} label={folder.name} onPress={() => setPath((p) => p.slice(0, -1))} />
        ) : null}
        {folders.map((f) => (
          <SheetRow
            key={f.id}
            last
            icon={<Icon name="Folder" size={20} color="#FFFFFF" />}
            label={f.name}
            right={<Icon name="ChevronRight" size={16} color="#A1A1AA" />}
            onPress={() => { setQ(""); setQuery(""); setPath((p) => [...p, { id: f.id, name: f.name }]); }}
          />
        ))}
        {files.map((f) => {
          const program = isProgramFile(f.name);
          return (
            <Pressable
              key={f.id}
              disabled={program || !!opening}
              onPress={() => void pickSaved(f)}
              accessibilityRole="button"
              accessibilityLabel={f.name}
              style={({ pressed }) => ({ opacity: program || (opening && opening !== f.id) ? 0.45 : pressed ? 0.75 : 1 })}
            >
              <View style={styles.file}><FileFace name={f.name} size={f.size} kind={f.kind} note={program ? t("postFile.noPrograms") : undefined} /></View>
            </Pressable>
          );
        })}
        {isLoading ? <PageContentSkeleton section count={5} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />
          : isError ? <KitButton variant="quiet" label={t("postFile.retry")} style={{ marginTop: 16 }} onPress={() => void refetch()} />
            : !folders.length && !files.length ? <SheetEmpty icon={query ? "search" : "posts"} text={query ? t("postFile.noMatch") : t("postFile.empty")} /> : null}
      </View>
    </FilesSheet>
  );
}

const styles = StyleSheet.create({
  line: { marginTop: 8, color: "rgba(255,255,255,0.7)", fontSize: 12, lineHeight: 16 },
  search: { marginTop: 12, height: 44, borderRadius: 12, borderWidth: 1, paddingHorizontal: 12, color: "#FFFFFF", fontSize: 15 },
  file: { minHeight: 56, flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 },
  empty: { paddingVertical: 40, textAlign: "center", color: "rgba(255,255,255,0.7)", fontSize: 13 },
});
