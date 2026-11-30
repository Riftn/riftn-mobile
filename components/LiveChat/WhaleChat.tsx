/**
 * Riftn Whales beside Public Chat. Members of the whale community (every
 * 10M+ holder is added automatically) get a fluke button in the Public Chat
 * header. It opens the whale chat as a second tab on the same screen: no
 * navigation, both chats stay mounted, flick sideways between them.
 */
import React, { useCallback, useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import { formatCount } from "../../libs/format-count";
import { glowLine } from "../ui/glow";
import { useChatCardAccent } from "../DM/ChatCard";
import { getCommunityBySlug, getCommunityMembership } from "../../services/communities.service";
import { isEffectivelyActive } from "../../libs/community-permissions";
import { WHALES_COMMUNITY_ID, type WhaleTab } from "../../libs/whale-chat";
import type { Community, CommunityMember } from "../../types/community";

// RIFTN-style fluke: each lobe one straight edge + one curved, split stalk,
// over one bar cut like the bar in our mark (two opposite corners round).
const LOBE = "M1.2 3.4 11.6 9V18.9H9.4C9.6 15.6 8.7 13.4 6.2 12.5 3 11.4 1.2 8.2 1.2 3.4Z";
const WATER = "M2.8 18.9H22V20.2A.8.8 0 0 1 21.2 21H2V19.7A.8.8 0 0 1 2.8 18.9Z";

export function FlukeIcon({ size = 20, color = "#A1A1AA" }: { size?: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <Path d={LOBE} />
      <Path d={LOBE} transform="matrix(-1 0 0 1 24 0)" />
      <Path d={WATER} />
    </Svg>
  );
}

// Open/closed lasts for the app session, so the tab is still there when Public Chat is reopened.
let openThisSession = false;

export function useWhaleChat(account: string) {
  const [membership, setMembership] = useState<CommunityMember | null | undefined>(undefined);
  const [community, setCommunity] = useState<Community | null>(null);
  const [open, setOpen] = useState(openThisSession);
  const [tab, setTab] = useState<WhaleTab>("public");

  useEffect(() => {
    let cancelled = false;
    if (!account) { setMembership(null); return; }
    (async () => {
      try {
        const row = await getCommunityMembership(WHALES_COMMUNITY_ID, account);
        if (cancelled) return;
        setMembership(row);
        // Everyone signed in sees the button and the count; only members get the chat.
        const c = await getCommunityBySlug(WHALES_COMMUNITY_ID);
        if (!cancelled) setCommunity(c);
      } catch { /* no button on a failed read */ }
    })();
    return () => { cancelled = true; };
  }, [account]);

  const isMember = isEffectivelyActive(membership);
  const available = !!account && !!community;
  const show = available && open;

  const openWhales = useCallback(() => { openThisSession = true; setOpen(true); setTab("whales"); }, []);
  const close = useCallback(() => { openThisSession = false; setOpen(false); setTab("public"); }, []);
  const toggleFromButton = useCallback(() => {
    if (show && tab === "whales") setTab("public");
    else openWhales();
  }, [show, tab, openWhales]);

  return { available, show, tab: (show ? tab : "public") as WhaleTab, setTab, toggleFromButton, close, community, membership, isMember };
}
export type WhaleChat = ReturnType<typeof useWhaleChat>;

export function WhaleChatButton({ whale }: { whale: WhaleChat }) {
  const { t } = useTranslation();
  if (!whale.available) return null;
  const on = whale.tab === "whales";
  // Everyone in Riftn Whales: every account holding 10M+ is added automatically.
  const count = whale.community?.member_count ?? 0;
  return (
    <TouchableOpacity
      testID="whale-chat-button"
      onPress={whale.toggleFromButton}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${whale.community?.name ?? ""}, ${t("communities.memberCount", { count: formatCount(count) as unknown as number })}`}
      style={{ minWidth: 32, height: 36, paddingHorizontal: 4, flexDirection: "row", gap: 5, alignItems: "center", justifyContent: "center" }}
    >
      <FlukeIcon size={19} color={on ? "#FFFFFF" : "#A1A1AA"} />
      {count > 0 ? <Text style={{ color: on ? "#FFFFFF" : "#A1A1AA", fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"] }}>{formatCount(count)}</Text> : null}
    </TouchableOpacity>
  );
}

/** Public Chat | Whales ×, same look as the Chat list tabs (glowing line under the open one). */
export function WhaleChatTabs({ whale }: { whale: WhaleChat }) {
  const { t } = useTranslation();
  const accent = useChatCardAccent();
  if (!whale.show) return null;
  const tabs: { id: WhaleTab; label: string }[] = [
    { id: "public", label: t("publicChat.title") },
    { id: "whales", label: whale.community?.name ?? "" },
  ];
  return (
    <View testID="whale-chat-tabs" style={{ flexDirection: "row", alignItems: "center", height: 44, paddingHorizontal: 12, gap: 4, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.07)" }}>
      {tabs.map(({ id, label }) => {
        const on = whale.tab === id;
        return (
          <Pressable key={id} testID={`whale-chat-tab-${id}`} accessibilityRole="tab" accessibilityState={{ selected: on }}
            onPress={() => whale.setTab(id)}
            style={{ height: 32, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 6 }}>
            {on && <View pointerEvents="none" style={[{ position: "absolute", left: 12, right: 12, bottom: 0, height: 2, borderRadius: 2 }, glowLine(accent)]} />}
            {id === "whales" && <FlukeIcon size={15} color={on ? "#FFFFFF" : "#A1A1AA"} />}
            <Text style={{ color: on ? "#fff" : "#A1A1AA", fontSize: 13, fontWeight: "600" }} numberOfLines={1}>{label}</Text>
            {id === "whales" && (
              <TouchableOpacity testID="whale-chat-close" onPress={whale.close} hitSlop={10}
                accessibilityRole="button" accessibilityLabel={t("common.close")}
                style={{ marginLeft: 2, opacity: 0.6 }}>
                <Icon name="X" size={14} color="#FFFFFF" />
              </TouchableOpacity>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

/** What someone under 10M sees on the Whales tab: who it is for and how big it is. */
/**
 * Stand-in rows drawn behind the lock. Shapes, not text: no whale message is
 * ever fetched for a non-member (the database refuses it), so there is
 * nothing on the device to un-blur.
 */
const DECOY_ROWS = [
  [76, 72], [44, 54, 30], [92, 64], [60, 80, 42], [52, 48], [80, 70, 56],
  [68, 60], [40, 76], [88, 52, 36], [56, 66], [72, 58], [48, 74, 40],
] as const;

function WhaleDecoyChat() {
  return (
    <View pointerEvents="none" importantForAccessibility="no-hide-descendants" accessibilityElementsHidden
      style={[StyleSheet.absoluteFill, { paddingHorizontal: 16, paddingTop: 12, overflow: "hidden" }]}>
      {DECOY_ROWS.map((row, i) => (
        <View key={i} style={{ flexDirection: "row", gap: 12, marginBottom: 16 }}>
          <View style={{ width: 32, height: 32, borderRadius: 16, backgroundColor: "rgba(255,255,255,0.1)" }} />
          <View style={{ flex: 1, gap: 6 }}>
            <View style={{ height: 14, width: row[0], borderRadius: 7, backgroundColor: "rgba(255,255,255,0.18)" }} />
            {row.slice(1).map((w, j) => (
              <View key={j} style={{ height: 14, width: `${w}%`, borderRadius: 7, backgroundColor: "rgba(255,255,255,0.1)" }} />
            ))}
          </View>
        </View>
      ))}
      {/* Soft dark veil instead of a live blur (app surfaces stay opaque). */}
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "rgba(0,0,0,0.45)" }]} />
    </View>
  );
}

export function WhaleLocked({ whale }: { whale: WhaleChat }) {
  const { t } = useTranslation();
  const count = whale.community?.member_count ?? 0;
  return (
    <View testID="whale-locked" style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingHorizontal: 24, overflow: "hidden" }}>
      <WhaleDecoyChat />
      <View style={{ alignItems: "center", gap: 12, borderRadius: 24, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(0,0,0,0.6)", paddingHorizontal: 32, paddingVertical: 28 }}>
        <FlukeIcon size={56} color="#FFFFFF" />
        <Text style={{ color: "#fff", fontSize: 18, fontWeight: "700" }}>{whale.community?.name}</Text>
        <Text style={{ color: "#A1A1AA", fontSize: 14, fontVariant: ["tabular-nums"] }}>
          {t("communities.memberCount", { count: formatCount(count) as unknown as number })}
        </Text>
        <View style={{ borderRadius: 999, borderWidth: 1, borderColor: "rgba(255,255,255,0.1)", backgroundColor: "rgba(255,255,255,0.05)", paddingHorizontal: 12, paddingVertical: 4 }}>
          <Text style={{ color: "#D4D4D8", fontSize: 12 }}>{t("communities.holderGate.chip", { amount: "10M" })}</Text>
        </View>
      </View>
    </View>
  );
}
