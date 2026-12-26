import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import PageContentSkeleton from "../common/PageContentSkeleton";
import Slider from "@react-native-community/slider";
import { useInfiniteQuery } from "@tanstack/react-query";
import * as DocumentPicker from "expo-document-picker";
import { randomUUID } from "expo-crypto";
import { useTranslation } from "react-i18next";
import { useAppTheme } from "../../context/ThemeContext";
import { useDebouncedValue } from "../../hooks/useDebouncedValue";
import { releaseAudioFocus, requestAudioFocus } from "../../libs/audioFocus";
import { probeGeneratedMedia } from "../../libs/editor/generatedMediaProbe";
import { forgetSound, keepSound, loopRing, savedRing, toneUri, type Ring } from "../../libs/ring-player";
import { saveRingtone, shownPick, useRingtone, type OwnRingtone, type RingtonePick } from "../../libs/ringtone-choice";
import { RING_FILE_MAX_MB, RING_SECONDS, RINGTONE_IDS, ringPart, type RingtoneId } from "../../libs/ringtone-tones";
import { RTL_ALIGN, useRtlRows } from "../../libs/rtl-rows";
import { clock, suggestedSoundStart } from "../../libs/soundWindow";
import { localFileSize } from "../../libs/storage-upload";
import { toastError } from "../../libs/toast";
import { systemRingtoneSupported } from "../../modules/call-screen";
import { KitButton, PageTabs } from "../page/PageKit";
import { fetchRiftn, waveFor, type SoundCandidate } from "../Post/SoundPickerSheet";
import CustomSwitch from "../ui/CustomSwitch";
import { SheetScrollView } from "../ui/DraggableSheet";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import PrimaryButton from "../ui/PrimaryButton";
import ChoiceDot from "./ChoiceDot";
import { PAGE_LEAD } from "../../libs/pageLead";

const FILE_TYPES = ["mp3", "wav", "m4a", "aac", "ogg", "flac", "webm"];
const MAX_MINUTES = 10;
const BARS = 48;

/** One sound at a time; closing the sheet or starting another stops it. */
function usePreview() {
  const [playing, setPlaying] = useState<string | null>(null);
  const live = useRef<{ stop?: () => void } | null>(null);
  const stop = useCallback(() => {
    live.current?.stop?.();
    live.current = null;
    releaseAudioFocus(stop);
    setPlaying(null);
  }, []);
  const play = useCallback(async (key: string, find: () => Promise<Ring | null> | Ring | null, onFail: () => void) => {
    stop();
    const mine: { stop?: () => void } = {};
    live.current = mine;
    setPlaying(key);
    const failed = () => { if (live.current === mine) { stop(); onFail(); } };
    try {
      const ring = await find();
      if (live.current !== mine) return;
      if (!ring) { failed(); return; }
      requestAudioFocus(stop);
      mine.stop = loopRing(ring, failed);
    } catch {
      failed();
    }
  }, [stop]);
  useEffect(() => stop, [stop]);
  return { playing, play, stop };
}
type Preview = ReturnType<typeof usePreview>;

function PlayDot({ on, onPress, label }: { on: boolean; onPress: () => void; label: string }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel={label}>
      <View style={styles.play}><Icon name={on ? "Pause" : "Play"} size={16} color="#FFFFFF" /></View>
    </Pressable>
  );
}

/** The name of a pick, for the row in Settings. */
export function useRingtoneName(): string {
  const { t } = useTranslation();
  const saved = useRingtone();
  const pick = shownPick(saved);
  if (pick === "phone") return t("ringtone.phone");
  if (pick === "own") return saved.own?.title ?? t("ringtone.mySound");
  return t(`ringtone.tones.${pick}`);
}

export default function RingtoneSheet({ visible, onClose, initialSource }: {
  visible: boolean;
  onClose: () => void;
  /** Open straight on this sound (screenshot harness). */
  initialSource?: Source;
}) {
  const { t } = useTranslation();
  const rtl = useRtlRows();
  const saved = useRingtone();
  const [making, setMaking] = useState(!!initialSource);
  const preview = usePreview();
  const { play, playing, stop } = preview;
  const pick = shownPick(saved);
  const phoneReady = systemRingtoneSupported();
  const row = rtl ? styles.rowRtl : styles.row;
  const failed = useCallback(() => toastError(t("ringtone.failed")), [t]);

  const close = () => { stop(); setMaking(!!initialSource); onClose(); };
  const save = async (next: RingtonePick, own: OwnRingtone | undefined = saved.own) => {
    const before = saved.own;
    if (!(await saveRingtone({ pick: next, own }))) { failed(); return false; }
    if (before && before.id !== own?.id) forgetSound(before);
    return true;
  };
  const choice = (key: RingtonePick, name: string, find: () => Promise<Ring | null>) => (
    <View key={key} style={[row, styles.hairline]}>
      <PlayDot on={playing === key} onPress={() => { if (playing === key) stop(); else void play(key, find, failed); }}
        label={playing === key ? t("ringtone.stop", { name }) : t("ringtone.play", { name })} />
      <Pressable style={styles.fill} onPress={() => void save(key)} accessibilityRole="radio" accessibilityState={{ checked: pick === key }} accessibilityLabel={name}>
        <View style={[row, styles.line]}>
          <Text style={[styles.name, styles.fill, rtl && RTL_ALIGN]} numberOfLines={1}>{name}</Text>
          <ChoiceDot on={pick === key} />
        </View>
      </Pressable>
    </View>
  );

  return (
    <GlassModal visible={visible} onClose={close} presentation="bottom" maxHeight="88%" panelHeight="88%">
      <View style={styles.fill}>
        <View style={[row, styles.head]}>
          {making ? (
            <Pressable onPress={() => { stop(); setMaking(false); }} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("profile.back")}>
              <Icon name={rtl ? "ArrowRight" : "ArrowLeft"} size={20} />
            </Pressable>
          ) : null}
          <Text style={[styles.title, rtl && RTL_ALIGN]} accessibilityRole="header">{making ? t("ringtone.make") : t("ringtone.title")}</Text>
          <Pressable onPress={close} hitSlop={12} accessibilityRole="button" accessibilityLabel={t("common.close", "Close")}>
            <Icon name="X" size={20} />
          </Pressable>
        </View>
        {making ? (
          <RingtoneMaker preview={preview} initialSource={initialSource} onSave={async own => {
            stop();
            if (await save("own", own)) setMaking(false);
            else forgetSound(own);
          }} />
        ) : (
          <>
            <SheetScrollView style={styles.fill} contentContainerStyle={styles.pad}>
              <Pressable disabled={!phoneReady} onPress={() => { stop(); void save("phone"); }} accessibilityRole="radio"
                accessibilityState={{ checked: pick === "phone", disabled: !phoneReady }} accessibilityLabel={t("ringtone.phone")}>
                <View style={[row, styles.line, !phoneReady && styles.off]}>
                  <View style={styles.fill}>
                    <Text style={[styles.name, rtl && RTL_ALIGN]}>{t("ringtone.phone")}</Text>
                    {!phoneReady ? <Text style={[styles.help, rtl && RTL_ALIGN]}>{t("ringtone.phoneUpdate")}</Text> : null}
                  </View>
                  <ChoiceDot on={pick === "phone"} />
                </View>
              </Pressable>
              {saved.own ? choice("own", saved.own.title, () => savedRing({ ...saved, pick: "own" })) : null}
              {RINGTONE_IDS.map((id: RingtoneId) => choice(id, t(`ringtone.tones.${id}`), async () => ({ uri: await toneUri(id) })))}
            </SheetScrollView>
            <View style={styles.foot}>
              <Text style={[styles.help, rtl && RTL_ALIGN]}>{t("ringtone.openOnly")}</Text>
              <PrimaryButton neutral title={t("ringtone.upload")} onPress={() => { stop(); setMaking(true); }} />
            </View>
          </>
        )}
      </View>
    </GlassModal>
  );
}

/** A sound being cut. */
export interface Source { key: string; title: string; uri: string; extension: string; duration: number; song?: boolean }

function RingtoneMaker({ preview, onSave, initialSource }: { preview: Preview; onSave: (own: OwnRingtone) => Promise<void>; initialSource?: Source }) {
  const { t } = useTranslation();
  const rtl = useRtlRows();
  const { play, playing, stop } = preview;
  // The slider's colours are set natively, past the light themes' colour pass.
  const { isLight } = useAppTheme();
  const ink = isLight ? "#111114" : "#FFFFFF";
  const [tab, setTab] = useState<"file" | "riftn">("file");
  const [source, setSource] = useState<Source | null>(initialSource ?? null);
  const [start, setStart] = useState(initialSource ? 52 : 0);
  const [fadeIn, setFadeIn] = useState(true);
  const [vibrate, setVibrate] = useState(true);
  const [busy, setBusy] = useState(false);
  const job = useRef<AbortController | null>(null);
  useEffect(() => () => { job.current?.abort(); }, []);
  const row = rtl ? styles.rowRtl : styles.row;
  const failed = useCallback(() => toastError(t("ringtone.failed")), [t]);

  const open = async (read: (signal: AbortSignal) => Promise<Source | null>) => {
    if (job.current) return;
    stop();
    const mine = new AbortController();
    job.current = mine;
    setBusy(true);
    try {
      const next = await read(mine.signal);
      if (!next || mine.signal.aborted) return;
      setStart(ringPart(suggestedSoundStart(next.duration, RING_SECONDS), next.duration).start);
      setSource(next);
    } catch {
      if (!mine.signal.aborted) failed();
    } finally {
      if (job.current === mine) job.current = null;
      if (!mine.signal.aborted) setBusy(false);
    }
  };
  const lengthOf = async (uri: string, signal: AbortSignal) => {
    const { duration } = await probeGeneratedMedia(uri, "audio", signal);
    if (!duration) throw new Error("No length");
    return duration;
  };
  const pickFile = () => open(async signal => {
    const result = await DocumentPicker.getDocumentAsync({ type: "audio/*", copyToCacheDirectory: true });
    const asset = result.canceled ? undefined : result.assets[0];
    if (!asset || signal.aborted) return null;
    const extension = asset.name.split(".").pop()?.toLowerCase() ?? "";
    if (!FILE_TYPES.includes(extension)) throw new Error("Not a sound");
    const size = asset.size ?? await localFileSize(asset.uri);
    const duration = size && size > RING_FILE_MAX_MB * 1024 * 1024 ? Infinity : await lengthOf(asset.uri, signal);
    if (duration > MAX_MINUTES * 60) {
      toastError(t("ringtone.tooBig", { max: RING_FILE_MAX_MB, minutes: MAX_MINUTES }));
      return null;
    }
    return { key: asset.uri, title: asset.name.replace(/\.[^.]+$/, "").trim() || asset.name, uri: asset.uri, extension, duration };
  });
  const pickSong = (song: SoundCandidate) => open(async signal => {
    const extension = song.url.split("?")[0].split(".").pop()?.toLowerCase() ?? "";
    return {
      key: song.key, title: song.title, uri: song.url, song: true,
      // A song posted as a video keeps its own ending, or the phone can't open the copy.
      extension: extension === "mp4" || FILE_TYPES.includes(extension) ? extension : "mp3",
      duration: song.duration || await lengthOf(song.url, signal),
    };
  });
  const drop = () => { stop(); job.current?.abort(); job.current = null; setBusy(false); setSource(null); };

  const part = source ? ringPart(start, source.duration) : null;
  const latest = source && part ? Math.max(0, source.duration - part.length) : 0;
  const listening = playing === "part";
  const ring = (): Ring | null => (source && part ? { uri: source.uri, ...part, fadeIn } : null);
  // Moving the part while it plays starts it again from the new place.
  const latestRing = useRef(ring);
  latestRing.current = ring;
  const from = part?.start;
  useEffect(() => {
    if (!listening) return;
    const timer = setTimeout(() => void play("part", () => latestRing.current(), failed), 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from, fadeIn]);
  const bars = useMemo(() => (source ? waveFor(source.key, BARS) : []), [source]);

  const confirm = async () => {
    if (!source || !part || busy) return;
    stop();
    setBusy(true);
    const id = randomUUID();
    const file = await keepSound(id, source.uri, source.extension).catch(() => undefined);
    // A song still rings from its link when it could not be kept.
    if (file || source.song) {
      await onSave({ id, title: source.title, ...part, fadeIn, vibrate, file, url: source.song ? source.uri : undefined });
    } else failed();
    setBusy(false);
  };

  return (
    <View style={styles.fill}>
      <View style={styles.tabs}>
        <PageTabs value={tab} onChange={next => { drop(); setTab(next); }}
          tabs={[{ id: "file", label: t("ringtone.mySound") }, { id: "riftn", label: t("ringtone.riftnMusic") }]} />
      </View>
      {source && part ? (
        <SheetScrollView style={styles.fill} contentContainerStyle={[styles.pad, styles.maker]}>
          <View style={row}>
            <PlayDot on={listening} onPress={() => { if (listening) stop(); else void play("part", ring, failed); }}
              label={listening ? t("ringtone.stop", { name: source.title }) : t("ringtone.play", { name: source.title })} />
            <View style={styles.fill}>
              <Text style={[styles.name, rtl && RTL_ALIGN]} numberOfLines={1}>{source.title}</Text>
              <Text style={[styles.help, rtl && RTL_ALIGN]}>{clock(source.duration)}</Text>
            </View>
            <PrimaryButton neutral size="sm" title={t("ringtone.change")} onPress={drop} />
          </View>
          <View>
            <View style={styles.wave}>
              {bars.map((height, i) => {
                const at = ((i + 0.5) / BARS) * source.duration;
                const lit = at >= part.start && at <= part.start + part.length;
                return <View key={i} style={[styles.bar, { height: `${Math.round(height * 100)}%`, opacity: lit ? 1 : 0.25 }]} />;
              })}
            </View>
            {latest > 0 ? (
              <Slider style={styles.slider} minimumValue={0} maximumValue={latest} step={0.5} value={part.start} onValueChange={setStart}
                minimumTrackTintColor={ink} maximumTrackTintColor={isLight ? "rgba(17,17,20,0.25)" : "rgba(255,255,255,0.25)"} thumbTintColor={ink}
                accessibilityLabel={t("ringtone.where")} />
            ) : null}
            <View style={styles.times}>
              <Text style={styles.time}>{clock(part.start)}</Text>
              <Text style={styles.time}>{t("ringtone.seconds", { total: Math.round(part.length) })}</Text>
              <Text style={styles.time}>{clock(part.start + part.length)}</Text>
            </View>
          </View>
          <View>
            <View style={[row, styles.toggle]}>
              <Text style={[styles.name, styles.fill, rtl && RTL_ALIGN]}>{t("ringtone.fadeIn")}</Text>
              <CustomSwitch value={fadeIn} onValueChange={setFadeIn} accessibilityLabel={t("ringtone.fadeIn")} />
            </View>
            <View style={[row, styles.toggle, styles.hairline]}>
              <Text style={[styles.name, styles.fill, rtl && RTL_ALIGN]}>{t("ringtone.vibrate")}</Text>
              <CustomSwitch value={vibrate} onValueChange={setVibrate} accessibilityLabel={t("ringtone.vibrate")} />
            </View>
          </View>
          <KitButton label={t("ringtone.use")} onPress={() => void confirm()} disabled={busy} />
        </SheetScrollView>
      ) : tab === "file" ? (
        <View style={[styles.pad, styles.maker]}>
          <PrimaryButton neutral large icon="Upload" title={t("ringtone.choose")} onPress={() => void pickFile()} loading={busy} />
          <Text style={[styles.help, rtl && RTL_ALIGN]}>{t("ringtone.private")}</Text>
        </View>
      ) : (
        <SongList preview={preview} busy={busy} onPick={song => void pickSong(song)} onFail={failed} />
      )}
    </View>
  );
}

function SongList({ preview, busy, onPick, onFail }: { preview: Preview; busy: boolean; onPick: (song: SoundCandidate) => void; onFail: () => void }) {
  const { t } = useTranslation();
  const rtl = useRtlRows();
  const { play, playing, stop } = preview;
  const [search, setSearch] = useState("");
  const term = useDebouncedValue(search.trim(), 350);
  const songs = useInfiniteQuery({
    queryKey: ["ringtone-songs", term],
    queryFn: ({ pageParam }) => fetchRiftn(term, pageParam, true),
    initialPageParam: 1,
    getNextPageParam: page => page.next,
    staleTime: 5 * 60_000,
  });
  const rows = useMemo(() => {
    const seen = new Set<string>();
    return (songs.data?.pages ?? []).flatMap(page => page.items).filter(song => !seen.has(song.key) && !!seen.add(song.key));
  }, [songs.data]);
  const row = rtl ? styles.rowRtl : styles.row;

  return (
    <View style={styles.fill}>
      <View style={[row, styles.search]}>
        <Icon name="Search" size={18} color="#8B8D90" />
        <TextInput style={[styles.input, rtl && RTL_ALIGN]} value={search} onChangeText={setSearch} placeholder={t("ringtone.searchMusic")}
          placeholderTextColor="#8B8D90" accessibilityLabel={t("ringtone.searchMusic")} autoCapitalize="none" autoCorrect={false} returnKeyType="search" />
        {busy ? <ActivityIndicator size="small" color="#A1A1AA" /> : null}
      </View>
      <FlatList
        data={rows}
        keyExtractor={song => song.key}
        renderScrollComponent={props => <SheetScrollView {...props} />}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.pad}
        onEndReachedThreshold={PAGE_LEAD}
        onEndReached={() => { if (songs.hasNextPage && !songs.isFetchingNextPage) void songs.fetchNextPage(); }}
        ListEmptyComponent={songs.isLoading ? <PageContentSkeleton section round count={7} style={{ paddingHorizontal: 0, paddingVertical: 12 }} /> : (
          <View style={styles.note}>
            {songs.isError ? (
              <>
                <Text style={styles.help}>{t("common.failedToLoad", "Couldn't load")}</Text>
                <PrimaryButton neutral title={t("common.retry", "Retry")} onPress={() => void songs.refetch()} />
              </>
            ) : <Text style={styles.help}>{t("ringtone.noMusic")}</Text>}
          </View>
        )}
        ListFooterComponent={songs.isFetchingNextPage ? <PageContentSkeleton section round count={1} style={{ paddingHorizontal: 0, paddingVertical: 12 }} /> : null}
        renderItem={({ item: song, index }) => (
          <View style={[row, index > 0 && styles.hairline]}>
            <PlayDot on={playing === song.key} onPress={() => { if (playing === song.key) stop(); else void play(song.key, () => ({ uri: song.url }), onFail); }}
              label={playing === song.key ? t("ringtone.stop", { name: song.title }) : t("ringtone.play", { name: song.title })} />
            <Pressable style={styles.fill} disabled={busy} onPress={() => onPick(song)} accessibilityRole="button" accessibilityLabel={song.title}>
              <View style={[styles.line, styles.song]}>
                <Text style={[styles.name, rtl && RTL_ALIGN]} numberOfLines={1}>{song.title}</Text>
                <Text style={[styles.help, rtl && RTL_ALIGN]} numberOfLines={1}>{[song.creator, song.duration ? clock(song.duration) : ""].filter(Boolean).join(" · ")}</Text>
              </View>
            </Pressable>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, minWidth: 0 },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  rowRtl: { flexDirection: "row-reverse", alignItems: "center", gap: 12 },
  head: { paddingHorizontal: 16, paddingTop: 16, paddingBottom: 8 },
  title: { flex: 1, color: "#FFFFFF", fontSize: 17, fontWeight: "700" },
  pad: { paddingHorizontal: 16, paddingBottom: 16 },
  line: { minHeight: 56 },
  song: { justifyContent: "center" },
  hairline: { borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.08)" },
  off: { opacity: 0.55 },
  name: { color: "#FFFFFF", fontSize: 15, fontWeight: "500" },
  help: { color: "#A1A1AA", fontSize: 13, lineHeight: 18 },
  play: { width: 36, height: 36, borderRadius: 18, borderWidth: 1, borderColor: "rgba(255,255,255,0.25)", alignItems: "center", justifyContent: "center" },
  foot: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 16, gap: 12 },
  tabs: { flexShrink: 0, marginBottom: 8 },
  maker: { paddingTop: 8, gap: 16 },
  wave: { height: 64, flexDirection: "row", alignItems: "center", gap: 3 },
  bar: { flex: 1, borderRadius: 2, backgroundColor: "#FFFFFF" },
  slider: { width: "100%", height: 40 },
  times: { flexDirection: "row", justifyContent: "space-between", marginTop: 4 },
  time: { color: "#A1A1AA", fontSize: 13, fontVariant: ["tabular-nums"] },
  toggle: { minHeight: 48 },
  search: { marginHorizontal: 16, marginBottom: 4, minHeight: 44, paddingHorizontal: 12, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.07)", gap: 8 },
  input: { flex: 1, minHeight: 44, color: "#FFFFFF", fontSize: 15 },
  note: { alignItems: "center", gap: 12, paddingVertical: 24 },
});
