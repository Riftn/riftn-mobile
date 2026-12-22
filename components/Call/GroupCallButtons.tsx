import React from "react";
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import { useCall } from "../../context/CallContext";
import { useAuth } from "../../context/AuthContext";
import { useGroupCallRoster, groupCallLoad, PUBLIC_CHAT_CALL_ID } from "../../libs/groupCall";
import { formatCount } from "../../libs/format-count";

/**
 * Voice and video call buttons for a group, and a "Join call" pill in their
 * place while one is going. Starting rings the group's members (Riftn's main
 * chat rings nobody: people join from the pill); joining just steps into the
 * room. A room at its limit shows "Full" instead.
 */
/** `joinOnly`: just the "Join call" pill while a call is on, nothing
 *  otherwise (Public Chat starts calls from its + menu). `roomOnly`: the video
 *  room without the two buttons that ring every member (communities). */
const GroupCallButtons: React.FC<{ groupId: string; groupName: string; groupTopic?: string | null; members?: string[]; canStart?: boolean; joinOnly?: boolean; roomOnly?: boolean }> = ({ groupId, groupName, groupTopic, members = [], canStart = true, joinOnly = false, roomOnly = false }) => {
  const { t } = useTranslation();
  const { user } = useAuth();
  const { startGroupCall, joinGroupCall, currentCall } = useCall();
  const roster = useGroupCallRoster(groupId);
  const [starting, setStarting] = React.useState(false);
  const me = (user?.walletAddress || user?.address || "").toLowerCase();
  const others = roster.filter((entry) => entry.wallet !== me);
  const { full } = groupCallLoad(roster, me);
  const busy = !!currentCall || starting;
  const ring = groupId !== PUBLIC_CHAT_CALL_ID;
  const open = async (callType: "audio" | "video", start = false) => {
    if (busy) return;
    setStarting(true);
    const group = { id: groupId, name: groupName };
    try { await (start && ring ? startGroupCall(group, members, callType) : joinGroupCall(group, callType)); } finally { setStarting(false); }
  };

  if (others.length && currentCall?.group_id !== groupId) {
    const callType = others.some((entry) => entry.type === "video") ? "video" : "audio";
    const label = full ? t("calls.callFull", { defaultValue: "Call full" }) : t("calls.joinCall", { defaultValue: "Join call" });
    return (
      <Pressable
        onPress={() => { void open(callType); }}
        disabled={busy || full}
        accessibilityRole="button"
        accessibilityState={{ disabled: busy || full }}
        accessibilityLabel={`${groupName} · ${label} · ${formatCount(others.length)}`}
        accessibilityHint={groupTopic || undefined}
        style={({ pressed }) => [styles.join, full && styles.joinFull, (pressed || busy) && styles.dim]}
      >
        {/* Just the icon and how many are in (or "Full"), so the pill never
            squeezes the chat name or the buttons beside it on a phone header. */}
        <Icon name={full ? "Users" : callType === "video" ? "Video" : "Phone"} size={14} color={full ? "#FFFFFF" : "#0A0A0C"} />
        <Text style={[styles.joinText, full && styles.joinTextFull]} numberOfLines={1}>
          {full ? t("calls.full", { defaultValue: "Full" }) : formatCount(others.length)}
        </Text>
      </Pressable>
    );
  }

  // Who may start a call is a group setting (Permissions > Start group calls).
  if (!canStart || joinOnly) return null;

  return (
    <View style={styles.row}>
      {!roomOnly && (["audio", "video"] as const).map((callType) => (
        <TouchableOpacity
          key={callType}
          onPress={() => { void open(callType, true); }}
          disabled={busy}
          style={[styles.btn, busy && styles.dim]}
          activeOpacity={0.6}
          hitSlop={4}
          accessibilityRole="button"
          accessibilityLabel={callType === "video"
            ? t("calls.startGroupVideo", { defaultValue: "Start a group video call" })
            : t("calls.startGroupVoice", { defaultValue: "Start a group voice call" })}
        >
          <Icon name={callType === "video" ? "Video" : "Phone"} size={18} color="#FFFFFF" />
        </TouchableOpacity>
      ))}
      {ring && (
        <VideoRoomButton
          key={groupId}
          name={groupName}
          topic={groupTopic}
          disabled={busy || full}
          onOpen={() => { void open("video"); }}
        />
      )}
    </View>
  );
};

function VideoRoomButton({ name, topic, disabled, onOpen }: {
  name: string; topic?: string | null; disabled: boolean; onOpen: () => void;
}) {
  const { t } = useTranslation();
  const [visible, setVisible] = React.useState(false);
  const label = t("calls.videoRoom", { defaultValue: "Video room" });
  return (
    <>
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`${label} · ${name}`}
        disabled={disabled}
        style={[styles.btn, disabled && styles.dim]}
        onPress={() => setVisible(true)}
      >
        <Icon name="Users" size={18} color="#FFFFFF" />
      </TouchableOpacity>
      <GlassModal visible={visible} onClose={() => setVisible(false)} presentation="bottom" scrollable>
        <View className="px-5 pb-6 pt-3 gap-3">
          <Text className="text-white text-xl font-semibold">{name}</Text>
          {!!topic?.trim() && <Text className="text-zinc-300 text-sm">{topic}</Text>}
          <Text className="text-zinc-400 text-sm">
            {t("calls.videoRoomHint", { defaultValue: "Open a room with your camera and microphone. Other members can join without their phones ringing." })}
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            disabled={disabled}
            className="bg-white items-center rounded-full py-3"
            style={disabled && styles.dim}
            onPress={() => { setVisible(false); onOpen(); }}
          >
            <Text className="text-black font-semibold">{t("calls.openVideoRoom", { defaultValue: "Open video room" })}</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityRole="button" className="items-center py-2" onPress={() => setVisible(false)}>
            <Text className="text-white">{t("common.cancel", { defaultValue: "Cancel" })}</Text>
          </TouchableOpacity>
        </View>
      </GlassModal>
    </>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 4 },
  btn: { width: 36, height: 36, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  dim: { opacity: 0.4 },
  join: {
    flexDirection: "row", alignItems: "center", gap: 6, height: 32, paddingHorizontal: 11, flexShrink: 0,
    borderRadius: 999, backgroundColor: "#F4F4F5",
  },
  joinText: { color: "#0A0A0C", fontSize: 13, fontWeight: "700" },
  joinFull: { backgroundColor: "rgba(255,255,255,0.14)" },
  joinTextFull: { color: "#FFFFFF" },
});

export default GroupCallButtons;
