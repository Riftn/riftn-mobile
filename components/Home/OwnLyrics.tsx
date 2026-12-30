import React, { useEffect, useMemo, useRef, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import GlassModal from "../ui/GlassModal";
import { SheetScrollView } from "../ui/DraggableSheet";
import Icon from "../ui/Icon";
import { KitButton } from "../page/PageKit";
import { usePostLyrics } from "../../hooks/usePostLyrics";
import { ownLineAt, type OwnLine } from "../../libs/own-lyrics";
import { readVideoClock, seekVideoClock } from "../../libs/video-clock";

const LOOK_MS = 250;

/** The words the creator wrote for this song: a button on the opened post, the whole text in a drawer. */
export default function OwnLyrics({ tokenId, kind, has }: { tokenId: string | number; kind: "audio" | "video"; has: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const lines = usePostLyrics(tokenId, kind, has);
  if (!lines.length) return null;
  return (
    <View style={styles.root}>
      <KitButton label={t("audioPost.lyrics")} variant="quiet" icon={<Icon name="MicVocal" size={16} color="#FFFFFF" />} onPress={() => setOpen(true)} />
      <GlassModal visible={open} onClose={() => setOpen(false)} presentation="bottom" dragFromContent maxHeight="80%" blurIntensity={50}>
        <Words tokenId={tokenId} lines={lines} title={t("audioPost.lyrics")} />
      </GlassModal>
    </View>
  );
}

function Words({ tokenId, lines, title }: { tokenId: string | number; lines: OwnLine[]; title: string }) {
  const insets = useSafeAreaInsets();
  const timed = useMemo(() => lines.some((line) => line.start !== null), [lines]);
  const [at, setAt] = useState(-1);
  const scroll = useRef<ScrollView>(null);
  const tops = useRef<number[]>([]);
  const height = useRef(0);

  useEffect(() => {
    if (!timed) return;
    const look = () => setAt(ownLineAt(lines, readVideoClock(tokenId)));
    look();
    const id = setInterval(look, LOOK_MS);
    return () => clearInterval(id);
  }, [lines, timed, tokenId]);

  useEffect(() => {
    const top = tops.current[at];
    if (top != null) scroll.current?.scrollTo({ y: Math.max(0, top - height.current / 2 + 20), animated: true });
  }, [at]);

  return (
    <>
      <View style={styles.head}>
        <View style={styles.handle} />
        <Text accessibilityRole="header" className="text-white" style={styles.title}>{title}</Text>
      </View>
      <SheetScrollView
        ref={scroll}
        style={{ flexShrink: 1 }}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24 + insets.bottom }}
        onLayout={(event) => { height.current = event.nativeEvent.layout.height; }}
        showsVerticalScrollIndicator={false}
      >
        {lines.map((line, index) => {
          if (!line.text) return <View key={index} style={styles.gap} />;
          const now = index === at;
          return (
            <Pressable
              key={index}
              disabled={line.start === null}
              accessibilityRole={line.start === null ? "text" : "button"}
              accessibilityState={now ? { selected: true } : undefined}
              onPress={() => seekVideoClock(tokenId, line.start!)}
              onLayout={(event) => { tops.current[index] = event.nativeEvent.layout.y; }}
            >
              <Text className="text-white" style={[styles.line, timed && !now && styles.quiet]}>{line.text}</Text>
            </Pressable>
          );
        })}
      </SheetScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  root: { marginTop: 12, flexDirection: "row" },
  head: { paddingTop: 12, paddingHorizontal: 16, paddingBottom: 8 },
  handle: { alignSelf: "center", width: 40, height: 4, borderRadius: 2, backgroundColor: "rgba(255,255,255,0.2)" },
  title: { marginTop: 14, fontSize: 17, fontWeight: "600" },
  gap: { height: 16 },
  line: { paddingVertical: 6, fontSize: 18, lineHeight: 26, fontWeight: "600" },
  quiet: { opacity: 0.62 },
});
