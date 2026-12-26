import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useTranslation } from "react-i18next";
import GlassModal from "../ui/GlassModal";
import Icon from "../ui/Icon";
import PrimaryButton from "../ui/PrimaryButton";
import { formatCount } from "../../libs/format-count";
import type { BulkFollowAudience } from "../../services/user.service";

export type FollowAllOfferStage = "loading" | "offer" | "confirm" | "working" | "done" | "error";

const AUDIENCES: BulkFollowAudience[] = ["active", "avatar", "badge", "everyone"];

export interface FollowAllOfferSheetProps {
  visible: boolean;
  onClose: () => void;
  stage: FollowAllOfferStage;
  /** How many each group would add; null while counting. */
  options: Record<BulkFollowAudience, number> | null;
  audience: BulkFollowAudience | null;
  total: number;
  done?: number;
  failed?: number;
  onPick: (audience: BulkFollowAudience) => void;
  onConfirm: () => void;
  onBack: () => void;
  onNotNow: () => void;
}

/**
 * "Follow all": four groups with how many each would add, a second tap to
 * confirm, progress while the server works through them, then the result.
 * Same copy and steps as web (FollowAllOfferSheet.tsx).
 */
export function FollowAllOfferSheet({ visible, onClose, stage, options, audience, total, done = 0, failed = 0, onPick, onConfirm, onBack, onNotNow }: FollowAllOfferSheetProps) {
  const { t } = useTranslation();
  const n = formatCount(total);

  const label = (a: BulkFollowAudience) => ({
    active: t("follow.followAll.optActive", "Everyone active this month"),
    avatar: t("follow.followAll.optAvatar", "Everyone with a profile photo"),
    badge: t("follow.followAll.optBadge", "Every badge holder"),
    everyone: t("follow.followAll.optEveryone", "Everyone active this year"),
  })[a];

  const nobody = stage === "offer" && !!options && AUDIENCES.every((a) => options[a] === 0);

  const title = stage === "done"
    ? t("follow.followAll.doneTitle", "Done")
    : stage === "confirm"
      ? t("follow.followAll.confirmTitle", { defaultValue: "Follow {{n}} people?", n })
      : stage === "working" && audience
        ? label(audience)
        : t("follow.followAll.title", "Follow more people?");

  const body = stage === "done"
    ? (failed > 0
      ? t("follow.followAll.doneSome", { defaultValue: "Followed {{done}}. {{failed}} could not be followed.", done: formatCount(done), failed: formatCount(failed) })
      : t("follow.followAll.doneAll", { defaultValue: "You now follow {{done}} more people.", done: formatCount(done) }))
    : stage === "working"
      ? t("follow.followAll.working", { defaultValue: "Following {{done}} of {{total}}...", done: formatCount(done), total: n })
      : stage === "error"
        ? t("follow.followAll.failed", "Could not start. Try again in a minute.")
        : stage === "confirm"
          ? t("follow.followAll.confirmBody", "Private accounts are skipped and nobody gets a notification for each follow. You can unfollow anyone later.")
          : nobody
            ? t("follow.followAll.nobody", "You already follow everyone here.")
            : t("follow.followAll.body", "Pick a group and follow everyone in it at once.");

  const progress = total > 0 ? Math.min(1, (done + failed) / total) : 0;

  const ghost = (text: string, onPress: () => void) => (
    <TouchableOpacity onPress={onPress} accessibilityRole="button" style={s.ghost}>
      <Text style={s.ghostText}>{text}</Text>
    </TouchableOpacity>
  );

  return (
    <GlassModal visible={visible} onClose={onClose} presentation="bottom" dragFromContent>
      <View style={s.body} testID={`follow-all-offer-${stage}`}>
        <Text style={s.title}>{title}</Text>
        <View style={s.tile}>
          <Icon name={stage === "done" ? "Check" : "UserPlus"} size={30} color="#FFFFFF" />
        </View>
        <Text style={s.copy} accessibilityLiveRegion="polite">{body}</Text>
        {stage === "working" && (
          <View style={s.track}>
            <View style={[s.fill, { width: `${Math.round(progress * 100)}%` }]} />
          </View>
        )}
        <View style={s.actions}>
          {(stage === "offer" || stage === "loading") && (
            <>
              {AUDIENCES.map((a) => {
                const count = options?.[a];
                const off = stage === "loading" || !count;
                return (
                  <TouchableOpacity
                    key={a}
                    testID={`follow-all-option-${a}`}
                    accessibilityRole="button"
                    disabled={off}
                    onPress={() => onPick(a)}
                    activeOpacity={0.85}
                    style={[s.option, off && s.optionOff]}
                  >
                    <Text style={s.optionText} numberOfLines={1}>{label(a)}</Text>
                    <Text style={s.optionCount}>{count === undefined ? "..." : formatCount(count)}</Text>
                  </TouchableOpacity>
                );
              })}
              {ghost(t("follow.followAll.notNow", "Not now"), onNotNow)}
            </>
          )}
          {stage === "confirm" && (
            <>
              <PrimaryButton large title={t("follow.followAll.confirm", { defaultValue: "Yes, follow {{n}}", n })} onPress={onConfirm} />
              {ghost(t("follow.followAll.cancel", "Cancel"), onBack)}
            </>
          )}
          {stage === "working" && ghost(t("follow.followAll.background", "Keep going in the background"), onClose)}
          {stage === "error" && (
            <>
              <PrimaryButton large title={t("common.tryAgain", "Try again")} onPress={onConfirm} />
              {ghost(t("follow.followAll.close", "Close"), onClose)}
            </>
          )}
          {stage === "done" && <PrimaryButton large title={t("follow.followAll.close", "Close")} onPress={onClose} />}
        </View>
      </View>
    </GlassModal>
  );
}

export default FollowAllOfferSheet;

const s = StyleSheet.create({
  body: { alignItems: "center", paddingHorizontal: 20, paddingTop: 16, paddingBottom: 12, gap: 14 },
  title: { color: "#FFFFFF", fontSize: 18, fontWeight: "700", textAlign: "center" },
  tile: {
    width: 64, height: 64, borderRadius: 16, alignItems: "center", justifyContent: "center",
    backgroundColor: "rgba(255,255,255,0.08)", borderWidth: 1, borderColor: "rgba(255,255,255,0.15)",
  },
  copy: { color: "#A1A1AA", fontSize: 14, lineHeight: 20, textAlign: "center", maxWidth: 300 },
  track: { alignSelf: "stretch", height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.1)", overflow: "hidden" },
  fill: { height: 6, borderRadius: 3, backgroundColor: "rgba(255,255,255,0.8)" },
  actions: { alignSelf: "stretch", gap: 8 },
  option: {
    height: 48, borderRadius: 10, paddingHorizontal: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12,
    backgroundColor: "rgba(255,255,255,0.06)", borderWidth: 1, borderColor: "rgba(255,255,255,0.12)",
  },
  optionOff: { opacity: 0.45 },
  optionText: { color: "#FFFFFF", fontSize: 15, fontWeight: "600", flexShrink: 1 },
  optionCount: { color: "#A1A1AA", fontSize: 15, fontWeight: "600", fontVariant: ["tabular-nums"] },
  ghost: { height: 46, alignItems: "center", justifyContent: "center" },
  ghostText: { color: "#FFFFFF", fontSize: 15, fontWeight: "500" },
});
