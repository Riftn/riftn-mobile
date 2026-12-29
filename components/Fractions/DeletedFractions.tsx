/**
 * Posts you deleted while holding all 1,000 of their fractions. The fractions
 * outlive the post, so this is where they can be deleted too.
 */
import React, { useEffect, useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useDeleteFractions } from "../../hooks/useDeleteFractions";
import type { PortfolioPosition } from "../../hooks/useFractionPortfolio";
import { cardKey } from "../../libs/hidden-cards";
import { toastError, toastSuccess } from "../../libs/toast";
import { useOptionalIsLight } from "../../context/ThemeContext";
import Icon from "../ui/Icon";
import TickRow from "../ui/TickRow";
import { padGrid } from "./fractionFormat";
import FractionTile from "./FractionTile";
import { FractionSheet } from "./SheetParts";

const DeletedFractions: React.FC<{ positions: PortfolioPosition[] }> = ({ positions }) => {
  const { t } = useTranslation();
  const { remove, explain } = useDeleteFractions();
  // Pale red is unreadable on a light card.
  const red = useOptionalIsLight() ? "#B91C1C" : "#F87171";
  const [open, setOpen] = useState<PortfolioPosition | null>(null);
  // Keeps its words while the sheet slides away.
  const [shown, setShown] = useState<PortfolioPosition | null>(null);
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setShown(open);
    setSure(false);
  }, [open]);
  const nameOf = (p: PortfolioPosition | null) => p?.title?.trim() || t("fractions.postNumber", { id: p?.tokenId ?? "" });

  const confirm = async () => {
    if (!open || !sure || busy) return;
    setBusy(true);
    try {
      await remove(open);
      toastSuccess(t("fractions.delDone", { defaultValue: "Fractions deleted" }));
      setOpen(null);
    } catch (err) {
      const message = explain(err);
      if (message) toastError(message);
    } finally {
      setBusy(false);
    }
  };

  const cells = padGrid(positions);
  const rows: (PortfolioPosition | null)[][] = [];
  for (let i = 0; i < cells.length; i += 2) rows.push(cells.slice(i, i + 2));
  const label = t("fractions.delFractions", { defaultValue: "Delete fractions" });

  return (
    <View style={styles.wrap}>
      <Text style={styles.hint}>{t("fractions.delDeletedHint", { defaultValue: "These posts are gone, but you still hold all their fractions." })}</Text>
      {rows.map((row, r) => (
        <View key={r} style={styles.row}>
          {row.map((p, c) => (p ? (
            <FractionTile
              key={cardKey(p)}
              tokenId={p.tokenId}
              title={p.title}
              imageUrl={p.imageUrl}
              postType={p.postType}
              units={p.balance}
              gone
              onPress={() => setOpen(p)}
              footer={
                <Pressable onPress={() => setOpen(p)} accessibilityRole="button" accessibilityLabel={`${label}, ${nameOf(p)}`} style={styles.deleteSlot} testID="deleted-post-burn">
                  <View style={styles.delete}>
                    <Icon name="Trash2" size={14} color={red} />
                    <Text style={[styles.deleteText, { color: red }]} numberOfLines={2}>{label}</Text>
                  </View>
                </Pressable>
              }
            >
              <Text style={styles.gone}>{t("fractions.delPostGone", { defaultValue: "Post deleted" })}</Text>
            </FractionTile>
          ) : <View key={`spacer-${c}`} style={styles.spacer} />))}
        </View>
      ))}
      <FractionSheet visible={!!open} onClose={() => setOpen(null)} busy={busy} title={label}>
        <Text style={styles.body}>
          {t("fractions.delBody", { name: nameOf(shown), defaultValue: "All 1,000 fractions of “{{name}}” are destroyed. Nobody can bring them back, hold them or sell them." })}
        </Text>
        <TickRow
          checked={sure}
          onChange={setSure}
          disabled={busy}
          label={t("fractions.delSure", { defaultValue: "I understand this can’t be undone" })}
          testID="delete-fractions-sure"
        />
        <Pressable
          onPress={() => void confirm()}
          disabled={!sure || busy}
          accessibilityRole="button"
          accessibilityState={{ disabled: !sure || busy, busy }}
          testID="delete-fractions-confirm"
        >
          {({ pressed }) => (
            <View style={[styles.confirm, (pressed || busy) && styles.confirmDeep, !sure && styles.off]}>
              {busy ? <ActivityIndicator size="small" color="hsla(0,0%,100%,1)" /> : null}
              <Text style={styles.confirmText}>{label}</Text>
            </View>
          )}
        </Pressable>
      </FractionSheet>
    </View>
  );
};

const styles = StyleSheet.create({
  wrap: { gap: 12 },
  hint: { color: "#A1A1AA", fontSize: 13, lineHeight: 18 },
  row: { flexDirection: "row", gap: 12 },
  spacer: { flex: 1 },
  gone: { color: "#A1A1AA", fontSize: 11.5 },
  deleteSlot: { marginHorizontal: 10, marginBottom: 10, marginTop: "auto" },
  delete: {
    minHeight: 40,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(239,68,68,0.30)",
    backgroundColor: "rgba(239,68,68,0.10)",
  },
  deleteText: { fontSize: 12, fontWeight: "600", flexShrink: 1, textAlign: "center" },
  body: { color: "#A1A1AA", fontSize: 14, lineHeight: 20, marginTop: -8 },
  // hsla: the System Light tone pass leaves the white label alone.
  confirm: { minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 12, backgroundColor: "#DC2626" },
  confirmDeep: { backgroundColor: "#991B1B" },
  confirmText: { color: "hsla(0,0%,100%,1)", fontSize: 15, fontWeight: "700" },
  off: { opacity: 0.45 },
});

export default DeletedFractions;
