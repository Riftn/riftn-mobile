/**
 * Message or Share to a Friends list (or the people picked on it), same as
 * web ListBroadcastSheet. Each person gets their own private chat. Before
 * anything is sent it shows who will get it, who is skipped and why, and what
 * is left today; the limits live on the server.
 */
import React, { useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, Text, TextInput, View } from "react-native";
import PageContentSkeleton from "../common/PageContentSkeleton";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useQuery } from "@tanstack/react-query";
import GlassModal from "../ui/GlassModal";
import { useKitColors } from "../page/PageKit";
import { FIELD_TEXT } from "../../theme/inputs";
import { useWebSocketApi } from "../../context/WebSocketContext";
import { getMyPosts } from "../../services/user.service";
import { parseDehubLink, SHARE_ORIGIN } from "../../libs/dehub-links";
import {
  BroadcastRefused,
  broadcastText,
  LIST_MESSAGE_MAX,
  LIST_PER_SEND,
  previewBroadcast,
  sendBroadcast,
  uniqueRecipients,
  type BroadcastKind,
  type BroadcastPlan,
} from "../../libs/list-broadcast";

type Stage = "compose" | "checking" | "preview" | "sending" | "done";
const MUTED = "#A1A1AA";
const WARN = "#FCD34D";

interface Props {
  kind: BroadcastKind | null;
  audience: string;
  recipients: string[];
  me?: string | null;
  onClose: () => void;
}

export default function ListBroadcastSheet({ kind, audience, recipients, me, onClose }: Props) {
  const { t } = useTranslation();
  const kit = useKitColors();
  const ws = useWebSocketApi();
  const [stage, setStage] = useState<Stage>("compose");
  const [text, setText] = useState("");
  const [link, setLink] = useState("");
  const [linkTitle, setLinkTitle] = useState("");
  const [plan, setPlan] = useState<BroadcastPlan | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const [sent, setSent] = useState(0);
  const [failed, setFailed] = useState(0);
  const alive = useRef(true);

  const open = !!kind;
  useEffect(() => {
    alive.current = open;
    if (open) { setStage("compose"); setText(""); setLink(""); setLinkTitle(""); setPlan(null); setRefusal(null); setSent(0); setFailed(0); }
    return () => { alive.current = false; };
  }, [open, kind]);

  const people = useMemo(() => uniqueRecipients(recipients, me), [recipients, me]);
  const duplicates = recipients.length - people.length;
  const tooMany = people.length > LIST_PER_SEND;
  const parsed = useMemo(() => (link.trim() ? parseDehubLink(link.trim()) : null), [link]);
  const message = broadcastText(kind || "message", text, parsed ? link.trim() : undefined);
  const ready = !!kind && !!message && (kind === "message" || !!parsed) && people.length > 0 && !tooMany;

  const mine = useQuery({
    queryKey: ["list-share-my-posts"],
    queryFn: () => getMyPosts({ page: 0, unit: 12 }),
    enabled: kind === "share",
    staleTime: 60_000,
  });
  const posts = (mine.data?.result ?? []).filter((p: any) => p?.tokenId);

  const explain = (error: unknown) => {
    if (error instanceof BroadcastRefused) {
      const key = ({
        duplicate: "network.broadcast.refusedDuplicate",
        daily_limit: "network.broadcast.refusedDaily",
        recipient_limit: "network.broadcast.refusedPeople",
        too_many: "network.broadcast.tooMany",
      } as Record<string, string>)[error.code];
      return key ? t(key, { count: LIST_PER_SEND }) : error.message;
    }
    return t("network.broadcast.failed");
  };

  const check = async () => {
    if (!ready || !kind) return;
    setStage("checking"); setRefusal(null);
    try {
      const next = await previewBroadcast(kind, message, people);
      if (!alive.current) return;
      setPlan(next); setStage("preview");
    } catch (error) {
      if (!alive.current) return;
      setRefusal(explain(error)); setStage("compose");
    }
  };

  const send = async () => {
    if (!kind || !plan?.allowed.length) return;
    setStage("sending"); setSent(0); setFailed(0);
    try {
      const out = await sendBroadcast(kind, message, plan.allowed, ws, () => alive.current, (_a, outcome) => {
        if (!alive.current) return;
        if (outcome === "sent") setSent((n) => n + 1); else setFailed((n) => n + 1);
      });
      if (!alive.current) return;
      setPlan(out.plan); setStage("done");
    } catch (error) {
      if (!alive.current) return;
      setRefusal(explain(error)); setStage("preview");
    }
  };

  const skippedBy = (plan?.skipped ?? []).reduce<Record<string, number>>((acc, s) => {
    const group = s.reason === "opted_out" ? "closed" : s.reason === "invalid" || s.reason === "self" ? "other" : s.reason;
    acc[group] = (acc[group] || 0) + 1;
    return acc;
  }, {});

  const title = kind === "share"
    ? t("network.broadcast.shareTitle", { name: audience })
    : t("network.broadcast.messageTitle", { name: audience });

  const field = { backgroundColor: kit.chipBg, borderRadius: 12, paddingHorizontal: 12, color: "#fff" } as const;
  const primary = (label: string, onPress: () => void, disabled: boolean, busy?: boolean) => (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={{ flex: 1, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: kit.activeBg, opacity: disabled ? 0.45 : 1 }}
    >
      {busy ? <ActivityIndicator color={kit.activeInk} /> : <Text style={{ color: kit.activeInk, fontSize: 14, fontWeight: "600" }}>{label}</Text>}
    </Pressable>
  );
  const row = (label: string, value: React.ReactNode, strong?: boolean) => (
    <View key={label} style={{ flexDirection: "row", justifyContent: "space-between", paddingHorizontal: 12, paddingVertical: 8, gap: 12 }}>
      <Text style={{ color: MUTED, fontSize: 13 }}>{label}</Text>
      <Text style={{ color: "#fff", fontSize: 13, fontWeight: strong ? "600" : "400", flexShrink: 1, textAlign: "right" }}>{value}</Text>
    </View>
  );

  return (
    <GlassModal visible={open} onClose={() => { if (stage !== "sending") onClose(); }} presentation="bottom" maxHeight="88%" scrollable>
      <View style={{ paddingHorizontal: 16, paddingBottom: 16, gap: 12 }}>
        <Text style={{ color: "#fff", fontSize: 17, fontWeight: "600", paddingTop: 8 }} numberOfLines={1}>{title}</Text>
        <Text style={{ color: MUTED, fontSize: 13, lineHeight: 19 }}>{t("network.broadcast.privateNote")}</Text>

        {(stage === "compose" || stage === "checking") && (
          <>
            {kind === "share" && (
              parsed ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: kit.chipBg, borderRadius: 12, padding: 10 }}>
                  <Ionicons name="link" size={18} color="#fff" />
                  <Text style={{ flex: 1, color: "#fff", fontSize: 14 }} numberOfLines={2}>{linkTitle || link.trim()}</Text>
                  <Pressable onPress={() => { setLink(""); setLinkTitle(""); }} accessibilityRole="button" hitSlop={8}>
                    <Text style={{ color: "#fff", fontSize: 13, fontWeight: "600" }}>{t("network.broadcast.change")}</Text>
                  </Pressable>
                </View>
              ) : (
                <>
                  <TextInput
                    value={link}
                    onChangeText={setLink}
                    placeholder={t("network.broadcast.pasteLink")}
                    placeholderTextColor={MUTED}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={[FIELD_TEXT, field, { height: 44 }]}
                  />
                  <Text style={{ color: MUTED, fontSize: 12, fontWeight: "500" }}>{t("network.broadcast.yourPosts")}</Text>
                  {mine.isLoading ? (
                    <PageContentSkeleton section shape="grid" count={3} columns={3} style={{ paddingHorizontal: 0, paddingVertical: 8 }} />
                  ) : posts.length === 0 ? (
                    <Text style={{ color: MUTED, fontSize: 13 }}>{t("network.broadcast.noPosts")}</Text>
                  ) : (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                      {posts.map((post: any) => {
                        const name = post.title || post.name || `#${post.tokenId}`;
                        return (
                          <Pressable
                            key={String(post.tokenId)}
                            onPress={() => { setLink(`${SHARE_ORIGIN}/app/post/${post.tokenId}`); setLinkTitle(name); }}
                            accessibilityRole="button"
                            accessibilityLabel={name}
                            style={{ width: "31%", gap: 4 }}
                          >
                            {post.imageUrl ? (
                              <Image source={{ uri: post.imageUrl }} style={{ width: "100%", aspectRatio: 1, borderRadius: 10 }} />
                            ) : (
                              <View style={{ width: "100%", aspectRatio: 1, borderRadius: 10, backgroundColor: kit.chipBg, padding: 6, justifyContent: "center" }}>
                                <Text style={{ color: "#fff", fontSize: 11, textAlign: "center" }} numberOfLines={4}>{name}</Text>
                              </View>
                            )}
                            <Text style={{ color: MUTED, fontSize: 11 }} numberOfLines={1}>{name}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
                </>
              )
            )}
            <TextInput
              value={text}
              onChangeText={(v) => setText(v.slice(0, LIST_MESSAGE_MAX))}
              multiline
              maxLength={LIST_MESSAGE_MAX}
              placeholder={kind === "share" ? t("network.broadcast.addNote") : t("network.broadcast.writeMessage")}
              placeholderTextColor={MUTED}
              style={[FIELD_TEXT, field, { minHeight: kind === "share" ? 56 : 96, paddingVertical: 10, textAlignVertical: "top" }]}
            />
            <Text style={{ color: MUTED, fontSize: 12 }}>
              {t("network.broadcast.peopleSelected", { count: people.length })}
              {duplicates > 0 ? ` · ${t("network.broadcast.duplicates", { count: duplicates })}` : ""}
            </Text>
            {tooMany ? <Text style={{ color: WARN, fontSize: 13 }}>{t("network.broadcast.tooMany", { count: LIST_PER_SEND })}</Text> : null}
            {refusal ? <Text style={{ color: WARN, fontSize: 13 }}>{refusal}</Text> : null}
            <View style={{ flexDirection: "row" }}>
              {primary(t("network.broadcast.review"), () => void check(), !ready || stage === "checking", stage === "checking")}
            </View>
          </>
        )}

        {(stage === "preview" || stage === "sending" || stage === "done") && plan && (
          <>
            {kind === "share" && parsed ? (
              <Text style={{ color: "#fff", fontSize: 14 }} numberOfLines={2}>{linkTitle || link.trim()}</Text>
            ) : null}
            {text.trim() ? (
              <Text style={{ color: "#fff", fontSize: 14, backgroundColor: kit.chipBg, borderRadius: 12, padding: 10 }}>{text.trim()}</Text>
            ) : null}
            <View style={{ borderRadius: 12, borderWidth: 1, borderColor: kit.hairline }}>
              {row(t("network.broadcast.rowSelected"), recipients.length)}
              {duplicates > 0 ? row(t("network.broadcast.rowDuplicates"), duplicates) : null}
              {row(t("network.broadcast.rowWillGet"), plan.allowed.length, true)}
              {skippedBy.blocked ? row(t("network.broadcast.skipBlocked"), skippedBy.blocked) : null}
              {skippedBy.closed ? row(t("network.broadcast.skipClosed"), skippedBy.closed) : null}
              {skippedBy.paid ? row(t("network.broadcast.skipPaid"), skippedBy.paid) : null}
              {skippedBy.other ? row(t("network.broadcast.skipOther"), skippedBy.other) : null}
              {row(t("network.broadcast.rowDelivery"), t("network.broadcast.deliveryPrivate"))}
              {row(t("network.broadcast.rowLeft"), t("network.broadcast.leftValue", { sends: plan.broadcastsLeft, people: plan.recipientsLeft }))}
            </View>
            {stage === "sending" ? (
              <Text style={{ color: MUTED, fontSize: 13 }}>{t("network.broadcast.sendingProgress", { done: sent + failed, total: plan.allowed.length })}</Text>
            ) : null}
            {stage === "done" ? (
              <Text style={{ color: "#fff", fontSize: 13 }}>
                {t("network.broadcast.doneSummary", { count: sent })}
                {failed > 0 ? ` · ${t("network.broadcast.doneFailed", { count: failed })}` : ""}
              </Text>
            ) : null}
            {refusal ? <Text style={{ color: WARN, fontSize: 13 }}>{refusal}</Text> : null}
            <View style={{ flexDirection: "row", gap: 8 }}>
              {stage === "preview" ? (
                <Pressable
                  onPress={() => { setStage("compose"); setRefusal(null); }}
                  accessibilityRole="button"
                  style={{ flex: 1, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: kit.chipBg }}
                >
                  <Text style={{ color: "#fff", fontSize: 14, fontWeight: "600" }}>{t("network.broadcast.edit")}</Text>
                </Pressable>
              ) : null}
              {stage === "done"
                ? primary(t("common.done"), onClose, false)
                : primary(t("network.broadcast.sendTo", { count: plan.allowed.length }), () => void send(), stage === "sending" || !plan.allowed.length, stage === "sending")}
            </View>
          </>
        )}
      </View>
    </GlassModal>
  );
}
