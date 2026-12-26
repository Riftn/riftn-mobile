import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Icon from "../ui/Icon";
import { PUT_AWAY } from "../../libs/put-away";

/** Leave room for the composer and its action buttons on wide tablets. */
export function livePanelWidth(width: number, picture?: { width: number; height: number }) {
  if (width < 1024) return 0;
  if (picture && picture.width > 0 && picture.height > picture.width) return Math.floor(width / 2);
  return Math.min(416, Math.max(368, Math.round(width * 0.3)));
}

export function showLivePanel(width: number, live: boolean, room: string, choice: { room: string; open: boolean } | null) {
  return width > 0 && (choice?.room === room ? choice.open : !live);
}

// Contained video is centered between equal bands above and below it.
// A cover crop and a picture that already fills the height have no bands.
export function liveChatInset(width: number, height: number, size: { width: number; height: number }, cover: boolean) {
  if (cover || width <= 0 || height <= 0 || size.width <= 0 || size.height <= 0) return 0;
  return Math.max(0, (height - width * size.height / size.width) / 2);
}

/**
 * How tall the chat over the picture may grow for a viewer, who is here for the
 * picture. Under a wide one it stays in the band below (`bandSpace`), 244 at
 * most. An upright one gives it 42% of the screen, the same as the phone web
 * viewer. The streamer's own chat climbs higher (producerChatHeight).
 */
export function liveChatHeight(screen: number, typing: boolean, bandSpace: number | null) {
  if (bandSpace != null) return Math.max(typing ? 48 : 64, Math.min(244, Math.floor(bandSpace)));
  return typing ? 112 : Math.round(screen * 0.42);
}

/** The streamer reads the room, so their chat may take 60% of the screen. */
export const producerChatHeight = (screen: number) => Math.round(Math.max(200, screen * 0.6));

interface Props {
  width: number;
  verticalInset: number;
  open: boolean;
  onToggle: () => void;
  onOptions: () => void;
  children: React.ReactNode;
}

export default function LiveWatchPanel({ width, verticalInset, open, onToggle, onOptions, children }: Props) {
  const { t } = useTranslation();
  const safe = useSafeAreaInsets();
  const right = Math.max(12, safe.right);
  const bottom = Math.max(12, safe.bottom);
  const corner = Math.max(12, safe.top, safe.right);
  return (
    <>
      {!open && (
        <Pressable accessibilityRole="button" accessibilityLabel={t("liveViewer.showChat")} onPress={onToggle}
          style={[styles.button, styles.reopen, { right, bottom: bottom + 40 }]}>
          <Icon name="MessageSquare" size={20} color="#fff" />
        </Pressable>
      )}
      <View style={[styles.room, {
        top: Math.max(12, safe.top, verticalInset),
        bottom: Math.max(bottom, verticalInset),
        right, width: width - right,
      }, !open && PUT_AWAY]}>
        {open && (
          <View style={styles.header}>
            <Text numberOfLines={1} style={styles.title}>{t("live.liveChat")}</Text>
          </View>
        )}
        {children}
      </View>
      {open && (
        <Pressable accessibilityRole="button" accessibilityLabel={t("postOptions.options")} onPress={onOptions}
          style={[styles.button, { position: "absolute", top: corner, right: corner }]}>
          <Icon name="EllipsisVertical" size={20} color="#fff" />
        </Pressable>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  room: { position: "absolute", paddingBottom: 12 },
  header: {
    flexDirection: "row", alignItems: "center", paddingLeft: 16, paddingRight: 60, minHeight: 52,
  },
  title: { flex: 1, fontSize: 17, fontWeight: "700", color: "#fff" },
  button: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
  reopen: { position: "absolute", borderRadius: 22, backgroundColor: "rgba(32,32,32,0.9)" },
});
