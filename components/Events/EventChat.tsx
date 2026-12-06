/**
 * Live chat inside an event, matching dehubweb's events/EventChat: messages
 * with replies and emoji reactions, edit your own, and a composer pinned under
 * the list. Hold a message for its actions.
 */
import React, { memo, useCallback, useEffect, useRef, useState } from "react";
import { MessageMenuHost, useMessageMenu } from "../Chat/MessageMenuHost";
import { measureMessageRow, type MessageLayout } from "../Chat/measureMessageRow";
import MessageActionLayer from "../Chat/MessageActionLayer";
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useTranslation } from "react-i18next";
import Icon from "../ui/Icon";
import Avatar from "../common/Avatar";
import { InlineEmoji } from "../common/EmojiText";
import { markReactionHost, ReactionArrivalScope, ReactionGlyph, RollingCount } from "../ChatReactions/ReactionArrival";
import { getAvatarUrl } from "../../libs/misc";
import { useAuthActions, useAuthState, useUser } from "../../context/AuthContext";
import { useUserProfileSheet } from "../../context/UserProfileSheetContext";
import { useEventChat, type EventChatMessage } from "../../hooks/useEventChat";
import { formatRelativeFromNow } from "../../libs/date.util";
import { MessageReportModal, type MessageReport } from "../common/MessageReportHost";
import { BoldText, stripBold } from "../../libs/bold-markup";

const QUICK_REACTIONS = ["🔥", "❤️", "😂", "👀", "💯", "🙌"];
const MAX_LEN = 500;

type HeldLine = { message: EventChatMessage; layout: MessageLayout };

interface EventChatRowProps {
  onHold: (line: HeldLine) => void;
  m: EventChatMessage;
  me: string | undefined;
  /** "5 mins ago", worked out by the list so it refreshes as it always did. */
  ago: string;
  open: boolean;
  isSignedIn: boolean;
  reportLabel: string;
  onSelect: (id: string | null) => void;
  onReact: (m: EventChatMessage, emoji: string) => void;
  onReply: (m: EventChatMessage) => void;
  onEdit: (m: EventChatMessage) => void;
  onReport: (m: EventChatMessage) => void;
  onProfile: (m: EventChatMessage) => void;
}

/**
 * One message. Memoised: the composer lives in the same component as the list,
 * so without this every typed letter rebuilt up to 80 of these.
 */
const EventChatRow = memo(function EventChatRow({ m, me, ago, open, isSignedIn, reportLabel, onSelect, onReact, onReply, onEdit, onReport, onProfile, onHold }: EventChatRowProps) {
  const name = m.display_name || m.username || `${m.wallet_address.slice(0, 6)}…`;
  const row = useRef<View>(null);
  const hold = () => {
    if (Platform.OS !== "android") return onSelect(open ? null : m.id);
    measureMessageRow(row, layout => onHold({ message: m, layout }));
  };
  const reactions = Object.entries(m.reactions || {}).filter(([, a]) => a.length > 0);
  return (
    <View>
      <Pressable
        ref={row}
        collapsable={false}
        onLongPress={hold}
        onPress={() => open && onSelect(null)}
        style={[styles.row, open && styles.rowOpen]}
      >
        <Avatar
          uri={m.avatar_url ? getAvatarUrl(m.avatar_url, 28) : undefined}
          name={name}
          size={28}
          onPress={() => onProfile(m)}
        />
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={styles.nameRow}>
            <Text style={styles.name} numberOfLines={1}>{name}</Text>
            <Text style={styles.faint}>{ago}</Text>
          </View>
          {!!m.reply_to && (
            <View style={styles.quote}>
              <Icon name="CornerDownLeft" size={11} color="rgba(255,255,255,0.4)" />
              <Text style={styles.quoteText} numberOfLines={1}>
                <Text style={{ fontWeight: "600" }}>{m.reply_to.sender_name}: </Text>
                {stripBold(m.reply_to.content)}
              </Text>
            </View>
          )}
          <Text style={styles.body}><BoldText text={m.content} /></Text>
          {reactions.length > 0 && (
            <View style={styles.reactions}>
              {reactions.map(([emoji, addrs]) => {
                const reacted = !!me && addrs.some((a) => a.toLowerCase() === me);
                return (
                  <Pressable
                    key={emoji}
                    onPress={() => onReact(m, emoji)}
                    style={[styles.chip, reacted && styles.chipMine]}
                  >
                    <ReactionGlyph messageId={m.id} emoji={emoji} addresses={addrs} me={me} size={13} still={<InlineEmoji value={emoji} size={13} />} />
                    <RollingCount value={addrs.length} style={[styles.chipText, reacted && { color: "#fff" }]} />
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      </Pressable>

      {open && (
        <EventActions m={m} me={me} isSignedIn={isSignedIn} reportLabel={reportLabel} close={() => onSelect(null)}
          onReact={onReact} onReply={onReply} onEdit={onEdit} onReport={onReport} />
      )}
    </View>
  );
});

function EventActions({ m, me, isSignedIn, reportLabel, close, onReact, onReply, onEdit, onReport }:
  Omit<EventChatRowProps, "onSelect" | "onHold" | "onProfile" | "open" | "ago"> & { close: () => void }) {
  const { t } = useTranslation();
  const mine = !!me && m.wallet_address.toLowerCase() === me;
  return (
    <View style={Platform.OS === "android" ? styles.anchoredActions : styles.actions}>
      {QUICK_REACTIONS.map((emoji) => (
        <Pressable
          key={emoji}
          accessibilityRole="button" accessibilityLabel={emoji}
          hitSlop={4}
          onPress={() => {
            onReact(m, emoji);
            close();
          }}
        >
          <Text style={{ fontSize: 18 }}>{emoji}</Text>
        </Pressable>
      ))}
      <View style={{ flex: 1 }} />
      <Pressable hitSlop={6} accessibilityRole="button" accessibilityLabel={t("events.reply")} onPress={() => { close(); onReply(m); }}>
        <Icon name="Reply" size={16} color="#fff" />
      </Pressable>
      {mine && (
        <Pressable hitSlop={6} accessibilityRole="button" accessibilityLabel={t("events.edit")} onPress={() => { close(); onEdit(m); }}>
          <Icon name="Pencil" size={15} color="#fff" />
        </Pressable>
      )}
      {/* Anyone signed in can report someone else's message (App Review 1.2). */}
      {!mine && isSignedIn && (
        <Pressable
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel={reportLabel}
          onPress={() => { close(); onReport(m); }}
        >
          <Icon name="Flag" size={15} color="#fff" />
        </Pressable>
      )}
    </View>
  );
}

export default function EventChat({ eventId, restricted }: { eventId: string; restricted?: boolean }) {
  const { t } = useTranslation();
  const user = useUser() as any;
  const { isSignedIn } = useAuthState();
  const { requireAuth } = useAuthActions();
  const { showUserProfile } = useUserProfileSheet();
  const wallet: string | null = user?.walletAddress || user?.address || null;
  const me = wallet?.toLowerCase();
  const { messages, isLoading, sendMessage, editMessage, addReaction, removeReaction } = useEventChat(eventId, wallet, restricted);

  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<EventChatMessage | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const menu = useMessageMenu<HeldLine>();
  const [sending, setSending] = useState(false);
  // The sheet mounts here rather than at the app root: this chat sits inside
  // the event's own Modal, and iOS will not present the root's sheet over it.
  const [reportFor, setReportFor] = useState<MessageReport | null>(null);
  const inputRef = useRef<TextInput>(null);

  useEffect(() => {
    setText("");
    setReplyTo(null);
    setEditingId(null);
  }, [eventId]);

  const send = async () => {
    const body = text.trim();
    if (!body || sending) return;
    if (!isSignedIn || !wallet) {
      requireAuth(() => {});
      return;
    }
    setSending(true);
    try {
      if (editingId) {
        if (await editMessage(editingId, body)) {
          setEditingId(null);
          setText("");
        }
      } else {
        await sendMessage(body, replyTo?.id, {
          username: user?.username,
          displayName: user?.displayName,
          avatarUrl: user?.avatarImageUrl,
          badgeBalance: user?.badgeBalance,
        });
        setText("");
        setReplyTo(null);
      }
    } catch {
      // The hook already said what went wrong; the text stays for a retry.
    } finally {
      setSending(false);
    }
  };

  // Stable, so a typed letter in the composer re-renders none of the rows.
  const toggleReaction = useCallback((m: EventChatMessage, emoji: string) => {
    if (!isSignedIn || !me) {
      requireAuth(() => {});
      return;
    }
    const mine = (m.reactions?.[emoji] || []).some((a) => a.toLowerCase() === me);
    void (mine ? removeReaction(m.id, emoji) : addReaction(m.id, emoji));
  }, [isSignedIn, me, requireAuth, removeReaction, addReaction]);
  const startReply = useCallback((m: EventChatMessage) => {
    setEditingId(null);
    setReplyTo(m);
    inputRef.current?.focus();
  }, []);
  const startEdit = useCallback((m: EventChatMessage) => {
    setReplyTo(null);
    setEditingId(m.id);
    setText(m.content);
    inputRef.current?.focus();
  }, []);
  const startReport = useCallback((m: EventChatMessage) => {
    setReportFor({
      userId: m.wallet_address,
      userName: m.display_name || m.username || undefined,
      where: `Event chat ${eventId}`,
      messageId: m.id,
      text: m.content,
    });
  }, [eventId]);
  const openProfile = useCallback(
    (m: EventChatMessage) => showUserProfile(m.username || m.wallet_address, { source: "event-chat" }),
    [showUserProfile],
  );
  const reportLabel = t("dm.reportMessage");

  const visible = messages.slice(-80);

  return (
    <ReactionArrivalScope style={styles.wrap}>
      <View style={styles.head}>
        <Icon name="MessageEnvelope" size={14} color="rgba(255,255,255,0.6)" />
        <Text style={styles.headText}>{t("copy.460b3a7da007", { defaultValue: "Chat" })}</Text>
        {messages.length > 0 && <Text style={styles.faint}>· {messages.length}</Text>}
      </View>

      <View style={styles.list}>
        {isLoading ? (
          <ActivityIndicator size="small" color="rgba(255,255,255,0.6)" style={{ paddingVertical: 16 }} />
        ) : visible.length === 0 ? (
          <Text style={[styles.faint, { textAlign: "center", paddingVertical: 16 }]}>
            {`${t("copy.f42e0f66017d", { defaultValue: "No messages yet" })}. ${t("copy.c26c60eb4a6c", { defaultValue: "Be the first to chat." })}`}
          </Text>
        ) : (
          visible.map((m) => {
            markReactionHost(m.id);
            return (
              <EventChatRow
                key={m.id}
                m={m}
                me={me}
                ago={formatRelativeFromNow(m.created_at)}
                open={selected === m.id}
                isSignedIn={isSignedIn}
                reportLabel={reportLabel}
                onSelect={setSelected}
                onHold={menu.open}
                onReact={toggleReaction}
                onReply={startReply}
                onEdit={startEdit}
                onReport={startReport}
                onProfile={openProfile}
              />
            );
          })
        )}
      </View>

      {(replyTo || editingId) && (
        <View style={styles.banner}>
          <Icon name={editingId ? "Pencil" : "Reply"} size={12} color="rgba(255,255,255,0.6)" />
          <Text style={[styles.faint, { flex: 1 }]} numberOfLines={1}>
            {editingId
              ? t("events.edit")
              : `${t("events.reply")} · ${replyTo?.display_name || replyTo?.username || t("liveChat.user")}`}
          </Text>
          <Pressable
            hitSlop={8}
            onPress={() => {
              if (editingId) setText("");
              setReplyTo(null);
              setEditingId(null);
            }}
          >
            <Icon name="X" size={14} color="rgba(255,255,255,0.6)" />
          </Pressable>
        </View>
      )}

      <View style={styles.composer}>
        <TextInput
          ref={inputRef}
          value={text}
          onChangeText={setText}
          placeholder={
            isSignedIn
              ? t("events.typeMessage")
              : t("events.logInToChat")
          }
          placeholderTextColor="rgba(255,255,255,0.4)"
          style={styles.input}
          multiline
          maxLength={MAX_LEN}
          onFocus={() => !isSignedIn && requireAuth(() => {})}
        />
        <Pressable
          onPress={send}
          disabled={!text.trim() || sending}
          style={[styles.send, (!text.trim() || sending) && { opacity: 0.4 }]}
          accessibilityRole="button"
          accessibilityLabel={t("copy.f6f4688ff23d", { defaultValue: "Send" })}
        >
          {sending ? <ActivityIndicator size="small" color="#000" /> : <Icon name={editingId ? "Check" : "Send"} size={16} color="#000" />}
        </Pressable>
      </View>
      <MessageMenuHost key={eventId} menu={menu}>
        {(held, close) => held && (
          <MessageActionLayer row={held.layout} keyboardInset="auto" onClose={close}>
            <EventActions m={messages.find(m => m.id === held.message.id) ?? held.message} me={me}
              isSignedIn={isSignedIn} reportLabel={reportLabel} close={close} onReact={toggleReaction}
              onReply={startReply} onEdit={startEdit} onReport={startReport} />
          </MessageActionLayer>
        )}
      </MessageMenuHost>
      <MessageReportModal report={reportFor} onClose={() => setReportFor(null)} />
    </ReactionArrivalScope>
  );
}

const styles = StyleSheet.create({
  wrap: { borderWidth: 1, borderColor: "rgba(255,255,255,0.08)", borderRadius: 14, overflow: "hidden" },
  head: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: "rgba(255,255,255,0.06)" },
  headText: { color: "#fff", fontSize: 13, fontWeight: "600" },
  list: { paddingVertical: 4 },
  row: { flexDirection: "row", gap: 10, paddingHorizontal: 12, paddingVertical: 8 },
  rowOpen: { backgroundColor: "rgba(255,255,255,0.05)" },
  nameRow: { flexDirection: "row", alignItems: "baseline", gap: 6 },
  name: { color: "#fff", fontSize: 13, fontWeight: "600", flexShrink: 1 },
  faint: { color: "rgba(255,255,255,0.45)", fontSize: 11 },
  body: { color: "rgba(255,255,255,0.88)", fontSize: 14, lineHeight: 19, marginTop: 2 },
  quote: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  quoteText: { color: "rgba(255,255,255,0.5)", fontSize: 12, flex: 1 },
  reactions: { flexDirection: "row", flexWrap: "wrap", gap: 4, marginTop: 4 },
  chip: { flexDirection: "row", alignItems: "center", gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 8, borderWidth: 1, borderColor: "rgba(255,255,255,0.12)", backgroundColor: "rgba(255,255,255,0.04)" },
  chipMine: { borderColor: "rgba(255,255,255,0.3)", backgroundColor: "rgba(255,255,255,0.1)" },
  chipText: { color: "rgba(255,255,255,0.6)", fontSize: 11 },
  anchoredActions: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 14, padding: 16 },
  actions: { flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 8, backgroundColor: "rgba(255,255,255,0.05)" },
  banner: { flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.06)" },
  composer: { flexDirection: "row", alignItems: "flex-end", gap: 8, padding: 8, borderTopWidth: 1, borderTopColor: "rgba(255,255,255,0.06)" },
  input: { flex: 1, color: "#fff", fontSize: 14, maxHeight: 100, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 12, backgroundColor: "rgba(255,255,255,0.06)" },
  send: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#fff", alignItems: "center", justifyContent: "center" },
});
