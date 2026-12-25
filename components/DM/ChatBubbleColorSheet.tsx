import React, { useEffect } from "react";
import { Pressable, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import { useAppTheme } from "../../context/ThemeContext";
import {
  ALL_CHATS_BUBBLE,
  CHAT_BUBBLE_BASE,
  CHAT_BUBBLE_LIGHT,
  CHAT_BUBBLE_HEX,
  PUBLIC_CHAT_BUBBLE_ID,
  bubbleInk,
  setChatBubbleColor,
  useOwnChatBubbleColor,
  type ChatBubbleBase,
  type ChatBubbleColor,
} from "../../libs/chat-bubble-color";
import { loadMyChatColour, pickMyChatColour } from "../../libs/chat-colour-account";
import { toastError } from "../../libs/toast";
import ChatColourModeSwitch from "./ChatColourModeSwitch";

interface Props {
  chatId: string;
  visible: boolean;
  onClose: () => void;
}

/**
 * Chat menu > Bubble colour: Default or one of six colours, each strong or light, for your own
 * bubbles in this chat, as on web. With ALL_CHATS_BUBBLE (Messages menu) it
 * sets the colour for every chat; a chat's own colour still wins. For Public
 * Chat it is also where you pick how everyone's colours show.
 */
export default function ChatBubbleColorSheet({ chatId, visible, onClose }: Props) {
  const { t } = useTranslation();
  const { colors } = useAppTheme();
  const all = chatId === ALL_CHATS_BUBBLE;
  const pub = chatId === PUBLIC_CHAT_BUBBLE_ID;
  const current = useOwnChatBubbleColor(chatId);
  // Public Chat's colour is saved on the account: show what another device picked.
  useEffect(() => {
    if (pub && visible) void loadMyChatColour();
  }, [pub, visible]);
  const names: Record<ChatBubbleBase, string> = {
    violet: t("chatBubble.violet"),
    blue: t("chatBubble.blue"),
    teal: t("chatBubble.teal"),
    green: t("chatBubble.green"),
    pink: t("chatBubble.pink"),
    orange: t("chatBubble.orange"),
  };
  const options: Array<{ id: ChatBubbleColor | null; label: string }> = [
    { id: null, label: pub ? t("chatBubble.automatic") : all ? t("chatBubble.resetTheme") : t("chatBubble.default") },
    ...CHAT_BUBBLE_BASE.map((id) => ({ id, label: names[id] })),
  ];
  const light: typeof options = CHAT_BUBBLE_LIGHT.map((id) => ({ id, label: names[id.replace("-light", "") as ChatBubbleBase] }));
  const lightTitle = t("chatBubble.light", { defaultValue: "Light" });
  const choose = (color: ChatBubbleColor | null) => {
    if (pub) {
      // Stays open, so the way colours show can be changed too.
      pickMyChatColour(color).catch(() => toastError(t("chatBubble.saveFailed")));
      return;
    }
    void setChatBubbleColor(chatId, color);
    onClose();
  };
  const swatch = ({ id, label }: (typeof options)[number], shade?: string) => {
    const selected = current === id;
    const hex = id ? CHAT_BUBBLE_HEX[id] : null;
    return (
      <Pressable
        key={id ?? "default"}
        testID={`bubble-swatch-${id ?? "default"}`}
        accessibilityRole="radio"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={shade ? `${label}, ${shade}` : label}
        onPress={() => choose(id)}
        style={{ width: "23%", minHeight: 72, alignItems: "center", justifyContent: "center", gap: 6, borderRadius: 12, paddingVertical: 8 }}
      >
        <View
          className={hex ? "dark-surface" : undefined}
          style={[
            { width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center" },
            hex
              ? { backgroundColor: hex }
              : { backgroundColor: "rgba(244,244,245,0.08)", borderWidth: 1, borderColor: "rgba(244,244,245,0.24)" },
          ]}
        >
          {selected ? <Icon name="Check" size={16} color={hex ? bubbleInk(hex) : colors.foreground} /> : null}
        </View>
        <Text numberOfLines={1} style={{ color: colors.foreground, fontSize: 12 }}>{label}</Text>
      </Pressable>
    );
  };
  const title = pub ? t("chatBubble.publicTitle") : all ? t("chatBubble.allTitle") : t("chatBubble.title");
  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom">
      <View testID="chat-bubble-color" style={{ paddingHorizontal: 16, paddingBottom: 24, paddingTop: 4 }}>
        <Text style={{ color: colors.foreground, fontSize: 18, fontWeight: "600" }}>{title}</Text>
        <Text style={{ color: colors.mutedForeground, fontSize: 14, marginTop: 2, marginBottom: 12 }}>
          {pub ? t("chatBubble.publicHint") : all ? t("chatBubble.allHint") : t("chatBubble.onlyYou")}
        </Text>
        {pub ? (
          <>
            <ChatColourModeSwitch label={title} />
            <Text style={{ color: colors.foreground, fontSize: 15, fontWeight: "600", marginTop: 18 }}>{t("chatBubble.yourColour")}</Text>
            <Text style={{ color: colors.mutedForeground, fontSize: 14, marginTop: 2, marginBottom: 6 }}>{t("chatBubble.yourColourHint")}</Text>
          </>
        ) : null}
        <View accessibilityRole="radiogroup">
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{options.map((o) => swatch(o))}</View>
          <Text style={{ color: colors.mutedForeground, fontSize: 14, marginTop: 12, marginBottom: 4 }}>{lightTitle}</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>{light.map((o) => swatch(o, lightTitle))}</View>
        </View>
      </View>
    </GlassModal>
  );
}
