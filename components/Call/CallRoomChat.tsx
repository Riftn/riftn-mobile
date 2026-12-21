import React from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { PUBLIC_CHAT_CALL_ID } from "../../libs/groupCall";
import { useAuthState, useUser } from "../../context/AuthContext";
import { useAppTheme } from "../../context/ThemeContext";
import { MOTION } from "../../theme/motion";
import { CommunityChatPanel } from "../Communities/CommunityChatPanel";
import { getCommunityBySlug, getCommunityMembership } from "../../services/communities.service";
import { isEffectivelyActive } from "../../libs/community-permissions";
import { stagePalette } from "./callStage";
import type { Community, CommunityMember } from "../../types/community";

/**
 * The group's own chat over the lower part of a group call: the same chat as
 * the group's page (CommunityChatPanel), so lines sent here land there too.
 * The call keeps going above it; closing it changes nothing about the call.
 *
 * It sits inside the call stage, which keeps its colours dark, so the chat
 * draws on its dark colours in every theme (the canvas themes keep their
 * own deep tint behind it). Stays mounted while it slides out.
 */
export function CallRoomChat({ open, groupId, groupName, onClose }: { open: boolean; groupId: string; groupName: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { themeChoice, accent } = useAppTheme();
  const palette = stagePalette(themeChoice, accent);
  // Light themes still get the dark sheet: the stage keeps the chat on its dark colours.
  const background = palette.light ? "#0C0C0E" : palette.bg;
  const sheetHeight = Math.min(Math.round(height * 0.64), 620);
  const slide = React.useRef(new Animated.Value(sheetHeight)).current;
  const [shown, setShown] = React.useState(open);

  React.useEffect(() => {
    if (open) setShown(true);
    const run = Animated.timing(slide, {
      toValue: open ? 0 : sheetHeight,
      duration: open ? MOTION.open : MOTION.close,
      easing: open ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
      useNativeDriver: true,
    });
    run.start(({ finished }) => { if (finished && !open) setShown(false); });
    return () => run.stop();
  }, [open, slide, sheetHeight]);

  if (!shown) return null;
  return (
    <Animated.View
        style={[styles.sheet, { height: sheetHeight, paddingBottom: insets.bottom, backgroundColor: background, transform: [{ translateY: slide }] }]}
        accessibilityViewIsModal
      >
        <View style={styles.grip} />
        <View style={styles.head}>
          <View style={styles.titles}>
            <Text style={styles.title}>{t("calls.roomChat", { defaultValue: "Chat" })}</Text>
            <Text style={styles.group} numberOfLines={1}>{groupName}</Text>
          </View>
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={t("common.close", { defaultValue: "Close" })}
            hitSlop={8}
            style={({ pressed }) => [styles.close, pressed && styles.pressed]}
          >
            <View style={styles.closeFill} />
            <View><Icon name="X" size={16} color="#FFFFFF" /></View>
          </Pressable>
        </View>
        <View style={styles.body}>
          {groupId === PUBLIC_CHAT_CALL_ID ? <PublicVideoChat /> : <GroupChat groupId={groupId} />}
        </View>
    </Animated.View>
  );
}

// Load the full chat only when the public room sheet opens.
function PublicVideoChat() {
  const { isSignedIn } = useAuthState();
  const user = useUser();
  const account = (user?.walletAddress || user?.address || "").toLowerCase();
  if (!isSignedIn || !account) return null;
  const { PublicCallChat } = require("../../screens/LiveChatScreen") as typeof import("../../screens/LiveChatScreen");
  return <PublicCallChat key={account} />;
}

function GroupChat({ groupId }: { groupId: string }) {
  // The same reading of "me" as the chat panel itself.
  const user = useUser() as { walletAddress?: string; address?: string } | null;
  const wallet = String(user?.walletAddress || user?.address || "").toLowerCase();
  const [community, setCommunity] = React.useState<Community | null>(null);
  const [membership, setMembership] = React.useState<CommunityMember | null | undefined>(undefined);
  React.useEffect(() => {
    let cancelled = false;
    void getCommunityBySlug(groupId).then(row => { if (!cancelled) setCommunity(row); }).catch(() => {});
    if (wallet) void getCommunityMembership(groupId, wallet).then(row => { if (!cancelled) setMembership(row); }).catch(() => { if (!cancelled) setMembership(null); });
    else setMembership(null);
    return () => { cancelled = true; };
  }, [groupId, wallet]);
  if (!community) return null;
  return <CommunityChatPanel community={community} membership={membership} isMember={isEffectivelyActive(membership)} />;
}

const styles = StyleSheet.create({
  sheet: {
    position: "absolute", left: 0, right: 0, bottom: 0, zIndex: 20,
    borderTopLeftRadius: 16, borderTopRightRadius: 16, overflow: "hidden",
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.14)",
  },
  grip: { alignSelf: "center", marginTop: 6, width: 36, height: 4, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.18)" },
  head: {
    flexDirection: "row", alignItems: "center", gap: 8, paddingLeft: 16, paddingRight: 12, paddingTop: 8, paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth, borderColor: "rgba(255,255,255,0.14)",
  },
  titles: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: "#FFFFFF", fontSize: 15, fontWeight: "700" },
  group: { color: "rgba(255,255,255,0.62)", fontSize: 12 },
  close: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", overflow: "hidden" },
  closeFill: { ...StyleSheet.absoluteFillObject, borderRadius: 10, borderWidth: 1, borderColor: "rgba(255,255,255,0.14)", backgroundColor: "rgba(255,255,255,0.08)" },
  pressed: { opacity: 0.85 },
  body: { flex: 1, minHeight: 0 },
});
